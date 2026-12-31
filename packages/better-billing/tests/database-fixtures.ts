import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { PrismaPg } from '@prisma/adapter-pg'
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api'
import { drizzle as drizzleNode } from 'drizzle-orm/node-postgres'
import { pgTable, text } from 'drizzle-orm/pg-core'
import { drizzle } from 'drizzle-orm/pglite'
import { Client, Pool } from 'pg'
import { drizzleAdapter } from '../src/adapters/drizzle.js'
import { prismaAdapter } from '../src/adapters/prisma.js'
import type { Context, DatabaseAdapter, Filler, SchemaOptions } from '../src/core/index.js'
import { contract, createBilling, definePlugin, field } from '../src/core/index.js'
import { hostFields, orders, pos } from './additions-fixtures.js'
import { invoicing } from './authorization-fixtures.js'
import { receipts } from './constraints-fixtures.js'
import { journal, sales } from './events-fixtures.js'
import { amount, text as string } from './fixtures.js'
import { openMysql, openPrismaMysql, openSharedMysql } from './mysql-fixtures.js'
import { PrismaClient } from './prisma/generated/client.js'
import * as generated from './schemas/billing.js'
import { renewalsPlugin } from './types-fixtures.js'

export const paymentsApi = contract('payments', 1)

export const paymentsTable = paymentsApi.table('billing_payments', {
  amountMinor: field.string(),
  id: field.id(),
  note: field.string().optional(),
  orderId: field.string(),
  status: field.enum(['pending', 'confirmed', 'failed']),
})

export const createPayment = paymentsApi.command('create', { input: amount, output: string })
export const readStatus = paymentsApi.query('status', { input: string, output: string })
export const provider = paymentsApi.slot('provider', { collect: { input: amount, output: string } })

const paymentsContract = paymentsApi.define([createPayment, readStatus, provider])

export const payments = (options: {
  providers?: Filler<'payments', 'provider'>[]
  schema?: SchemaOptions | undefined
}) =>
  definePlugin(paymentsContract, {
    commands: {
      create: {
        handler: async (ctx, value) => {
          const attempt = await ctx.transaction((tx) =>
            tx.create(paymentsTable, {
              amountMinor: String(value),
              orderId: 'order-1',
              status: 'pending',
            }),
          )
          const collect = ctx.slot(provider).get('manual')?.collect
          const answer = await collect?.(value)
          await ctx.transaction((tx) =>
            tx.updateMany(paymentsTable, {
              set: { status: answer === 'ok' ? 'confirmed' : 'failed' },
              where: { id: attempt.id, status: 'pending' },
            }),
          )
          return attempt.id
        },
      },
    },
    queries: {
      status: {
        handler: async (ctx, id) => {
          const payment = await ctx.db.find(paymentsTable, { id })
          return payment?.status ?? 'unknown'
        },
      },
    },
    schema: options.schema,
    slots: { provider: options.providers ?? [] },
    tables: [paymentsTable],
  })

const ledgerApi = contract('ledger', 1)
const run = ledgerApi.command('run', { input: string, output: string })

export const lines = ledgerApi.table('ledger_lines', {
  id: field.id(),
  note: field.string().optional(),
  orderId: field.string(),
  quantity: field.integer().optional(),
  urgent: field.boolean().optional(),
})

/** Un plugin qui possède `lines` et appelle `payments` ; `scenario` reçoit son contexte. */
export const ledger = (scenario: (ctx: Context<typeof createPayment>) => Promise<void>) =>
  definePlugin(ledgerApi.define([run]), {
    commands: {
      run: {
        handler: async (ctx, value) => {
          await scenario(ctx)
          return value
        },
      },
    },
    requires: [createPayment],
    tables: [lines],
  })

export const inLedger = async (
  database: DatabaseAdapter,
  scenario: (ctx: Context<typeof createPayment>) => Promise<void>,
) => {
  await createBilling({ database, plugins: [ledger(scenario), payments({})] }).ledger.run('go')
}

/** Les options dont tests/schemas/billing.ts et tests/prisma/schema.prisma sont générés. */
export const suiteOptions = {
  plugins: [
    ledger(() => Promise.resolve()),
    payments({}),
    orders(hostFields),
    pos(),
    receipts(),
    sales(),
    journal(),
    invoicing(),
    renewalsPlugin(() => Promise.resolve()),
  ],
}

/** Une table qui existait avant Better Billing, avec ses propres noms. */
export const transactions = pgTable('transactions', {
  amountMinor: text('amount').notNull(),
  id: text('id').primaryKey(),
  internalNote: text('internal_note'),
  note: text('note'),
  orderRef: text('order_ref').notNull(),
  status: text('status').notNull(),
})

/** Le SQL que Prisma tire d'un schéma, ou de la différence entre deux. */
export const prismaDiff = (...sources: string[]): string => {
  const sql = execFileSync(
    fileURLToPath(new URL('../node_modules/.bin/prisma', import.meta.url)),
    ['migrate', 'diff', ...sources, '--script', '--config', 'tests/prisma.config.ts'],
    { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' },
  )
  // En cas d'échec de son moteur, Prisma sort en succès sans rien écrire.
  if (sql.trim() === '') {
    throw new Error(`prisma migrate diff wrote nothing: ${sources.join(' ')}`)
  }
  return sql
}

type Tables =
  | 'billing_turns'
  | 'billing_event_cursors'
  | 'billing_event_failures'
  | 'shop_journal'
  | 'shop_invoices'
  | 'billing_event_counters'
  | 'billing_events'
  | 'shop_sales'
  | 'billing_payments'
  | 'shop_orders'
  | 'shop_renewals'
  | 'shop_receipt_lines'
  | 'shop_receipts'
  | 'transactions'

/** Une base de test : PGlite, ou un vrai serveur si `POSTGRES_URL` est donné. */
interface Server {
  readonly close: () => Promise<void>
  readonly exec: (sql: string) => Promise<unknown>
  readonly orm: () => Parameters<typeof drizzleAdapter>[0]
  readonly rows: (table: Tables, where?: string) => Promise<Record<string, unknown>[]>
  /** De quoi ouvrir une connexion PostgreSQL ordinaire, pour Prisma. */
  readonly wire: () => Promise<{ connectionString: string; max: number }>
}

const openPglite = (): Server => {
  const client = new PGlite()
  let socket: PGLiteSocketServer | undefined
  return {
    close: async () => {
      await socket?.stop()
      await client.close()
    },
    exec: async (sql) => await client.exec(sql),
    orm: () => drizzle(client),
    rows: async (table, where = 'true') => {
      const result = await client.query<Record<string, unknown>>(
        `select * from ${table} where ${where}`,
      )
      return result.rows
    },
    // PGlite n'a qu'une connexion : la concurrence ne s'y prouve pas.
    wire: async () => {
      socket = new PGLiteSocketServer({ db: client, host: '127.0.0.1', port: 0 })
      await socket.start()
      return {
        connectionString: `postgresql://postgres@${socket.getServerConn()}/postgres`,
        max: 1,
      }
    },
  }
}

/** Une base neuve par fichier de test, supprimée ensuite : rien d'autre n'est touché. */
const openPostgres = async (url: string): Promise<Server> => {
  const name = `bb_test_${randomUUID().replaceAll('-', '')}`
  const admin = new Client({ connectionString: url })
  await admin.connect()
  await admin.query(`create database ${name}`)
  const target = new URL(url)
  target.pathname = `/${name}`
  const pool = new Pool({ connectionString: target.href, max: 10 })
  return {
    close: async () => {
      await pool.end()
      // PostgreSQL attend lui-même que les connexions fermées aient disparu.
      await admin.query(`drop database ${name}`)
      await admin.end()
    },
    exec: async (sql) => await pool.query(sql),
    orm: () => drizzleNode(pool),
    rows: async (table, where = 'true') => {
      const result = await pool.query(`select * from ${table} where ${where}`)
      return result.rows
    },
    wire: () => Promise.resolve({ connectionString: target.href, max: 10 }),
  }
}

export const openServer = async (createTables: string): Promise<Server> => {
  const url = process.env.POSTGRES_URL
  const server = url ? await openPostgres(url) : openPglite()
  await server.exec(createTables)
  return server
}

const openDrizzle = async () => {
  const schema = { ...generated, transactions }
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))
  const { close, exec, orm, rows } = await openServer(statements.join('\n'))
  return {
    adapter: drizzleAdapter(orm(), { provider: 'pg', schema }),
    close,
    exec,
    /** Le nom de la table existante dans le schéma de l'ORM. */
    existing: 'transactions',
    knowsRequired: true,
    rows,
  }
}

const openPrisma = async () => {
  const { close, exec, rows, wire } = await openServer(
    prismaDiff('--from-empty', '--to-schema', 'tests/prisma'),
  )
  const prisma = new PrismaClient({ adapter: new PrismaPg(await wire()) })
  return {
    adapter: prismaAdapter(prisma, { provider: 'postgresql' }),
    close: async () => {
      await prisma.$disconnect()
      await close()
    },
    exec,
    existing: 'Transaction',
    /** Le client Prisma ne dit pas quelles colonnes sont obligatoires. */
    knowsRequired: false,
    rows,
  }
}

/** Les tables de l'application Prisma sur MySQL. */
const mysqlTables = () => prismaDiff('--from-empty', '--to-schema', 'tests/mysql/prisma')

/** Les deux ORM sur la même base PostgreSQL, ou MySQL avec `MYSQL_URL`. */
export const openShared = async () => {
  if (process.env.MYSQL_URL) {
    return await openSharedMysql(suiteOptions, mysqlTables())
  }
  const { close, orm, wire } = await openServer(
    prismaDiff('--from-empty', '--to-schema', 'tests/prisma'),
  )
  const prisma = new PrismaClient({ adapter: new PrismaPg(await wire()) })
  return {
    close: async () => {
      await prisma.$disconnect()
      await close()
    },
    drizzle: drizzleAdapter(orm(), { provider: 'pg', schema: generated }),
    prisma: prismaAdapter(prisma, { provider: 'postgresql' }),
  }
}

const openDrizzleOnMysql: typeof openDrizzle = async () => ({
  ...(await openMysql(suiteOptions, true)),
  existing: 'transactions',
  knowsRequired: true,
})

const openPrismaOnMysql: typeof openDrizzle = async () => ({
  ...(await openPrismaMysql(mysqlTables())),
  existing: 'Transaction',
  knowsRequired: false,
})

/** `MYSQL_URL` fait passer les mêmes suites sur MySQL. */
export const databases = process.env.MYSQL_URL
  ? [
      { name: 'Drizzle on MySQL', open: openDrizzleOnMysql },
      { name: 'Prisma on MySQL', open: openPrismaOnMysql },
    ]
  : [
      { name: 'Drizzle', open: openDrizzle },
      { name: 'Prisma', open: openPrisma },
    ]

export type TestDatabase = Awaited<ReturnType<typeof openDrizzle>>
