import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { PrismaPg } from '@prisma/adapter-pg'
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api'
import { pgTable, text } from 'drizzle-orm/pg-core'
import { drizzle } from 'drizzle-orm/pglite'
import { drizzleAdapter } from '../src/adapters/drizzle.js'
import { prismaAdapter } from '../src/adapters/prisma.js'
import type { Context, DatabaseAdapter, Filler, Renames } from '../src/index.js'
import { contract, createBilling, definePlugin, field } from '../src/index.js'
import { amount, text as string } from './fixtures.js'
import { PrismaClient } from './prisma/generated/client.js'
import * as generated from './schemas/billing.js'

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
  schema?: Renames | undefined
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
export const suiteOptions = { plugins: [ledger(() => Promise.resolve()), payments({})] }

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

const openPglite = async (createTables: string) => {
  const client = new PGlite()
  await client.exec(createTables)
  return {
    client,
    rows: async (table: 'billing_payments' | 'transactions') => {
      const result = await client.query(`select * from ${table}`)
      return result.rows
    },
  }
}

const openDrizzle = async () => {
  const schema = { ...generated, transactions }
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))
  const { client, rows } = await openPglite(statements.join('\n'))
  return {
    adapter: drizzleAdapter(drizzle(client), { provider: 'pg', schema }),
    client,
    close: async () => {
      await client.close()
    },
    /** Le nom de la table existante dans le schéma de l'ORM. */
    existing: 'transactions',
    knowsRequired: true,
    rows,
  }
}

/** Prisma parle à PGlite par une connexion PostgreSQL ordinaire. */
const openPrisma = async () => {
  const { client, rows } = await openPglite(
    prismaDiff('--from-empty', '--to-schema', 'tests/prisma'),
  )
  const server = new PGLiteSocketServer({ db: client, host: '127.0.0.1', port: 0 })
  await server.start()
  const prisma = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: `postgresql://postgres:postgres@${server.getServerConn()}/postgres`,
      max: 1,
    }),
  })
  return {
    adapter: prismaAdapter(prisma, { provider: 'postgresql' }),
    client,
    close: async () => {
      await prisma.$disconnect()
      await server.stop()
      await client.close()
    },
    existing: 'Transaction',
    /** Le client Prisma ne dit pas quelles colonnes sont obligatoires. */
    knowsRequired: false,
    rows,
  }
}

export const databases = [
  { name: 'Drizzle', open: openDrizzle },
  { name: 'Prisma', open: openPrisma },
]

export type TestDatabase = Awaited<ReturnType<(typeof databases)[number]['open']>>
