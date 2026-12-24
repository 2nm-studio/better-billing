/** Une base MySQL neuve par fichier de test : `pnpm db:mysql` démarre le serveur. */
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PrismaMariaDb } from '@prisma/adapter-mariadb'
import { generateMySQLDrizzleJson, generateMySQLMigration } from 'drizzle-kit/api'
import { mysqlTable, text, varchar } from 'drizzle-orm/mysql-core'
import { drizzle } from 'drizzle-orm/mysql2'
import { createConnection, createPool } from 'mysql2/promise'
import { drizzleAdapter, drizzleSchema } from '../src/adapters/drizzle.js'
import { prismaAdapter } from '../src/adapters/prisma.js'
import type { BillingOptions } from '../src/core/database/options.js'
import { PrismaClient } from './mysql/prisma/generated/client.js'

/** La table existante de `database-fixtures.ts`, en MySQL. */
const transactions = mysqlTable('transactions', {
  amountMinor: text('amount').notNull(),
  id: varchar('id', { length: 36 }).primaryKey(),
  internalNote: text('internal_note'),
  note: text('note'),
  orderRef: varchar('order_ref', { length: 255 }).notNull(),
  status: varchar('status', { length: 255 }).notNull(),
})

/** Le fichier généré pour ces options, chargé comme le ferait une application. */
const generated = async (options: BillingOptions): Promise<Record<string, never>> => {
  const workspace = mkdtempSync(fileURLToPath(new URL('.generated-', import.meta.url)))
  try {
    const file = join(workspace, 'schema.ts')
    writeFileSync(file, drizzleSchema(options, { provider: 'mysql' }))
    return await import(pathToFileURL(file).href)
  } finally {
    rmSync(workspace, { force: true, recursive: true })
  }
}

/** Une base vide, supprimée à la fermeture : rien d'autre n'est touché. */
const openDatabase = async () => {
  const url = process.env.MYSQL_URL ?? ''
  const name = `bb_test_${randomUUID().replaceAll('-', '')}`
  const admin = await createConnection({ uri: url })
  await admin.query(`create database ${name}`)
  const target = new URL(url)
  target.pathname = `/${name}`
  const pool = createPool({ multipleStatements: true, uri: target.href })
  return {
    close: async () => {
      await pool.end()
      await admin.query(`drop database ${name}`)
      await admin.end()
    },
    exec: async (sql: string) => await pool.query(sql),
    pool,
    rows: async (table: string, where = 'true'): Promise<Record<string, unknown>[]> => {
      const [rows] = await pool.query(`select * from ${table} where ${where}`)
      return Array.isArray(rows) ? rows.map((row) => ({ ...row })) : []
    },
    url: target.href,
  }
}

export const openMysql = async (options: BillingOptions, extra: boolean) => {
  const { close, exec, pool, rows } = await openDatabase()
  const schema = { ...(await generated(options)), ...(extra ? { transactions } : {}) }
  const statements = await generateMySQLMigration(
    await generateMySQLDrizzleJson({}),
    await generateMySQLDrizzleJson(schema),
  )
  await exec(statements.join('\n'))
  return {
    adapter: drizzleAdapter(drizzle({ client: pool }), { provider: 'mysql', schema }),
    close,
    exec,
    rows,
  }
}

/** Le client Prisma d'une base. MySQL 8 sans TLS demande à livrer sa clé publique. */
const connectionOf = (url: string) => {
  const target = new URL(url)
  target.searchParams.set('allowPublicKeyRetrieval', 'true')
  return new PrismaMariaDb(target.href)
}

const prismaOn = (url: string) => new PrismaClient({ adapter: connectionOf(url) })

/** Prisma sur MySQL : les tables sont celles de `mysql/prisma`, créées par `create`. */
export const openPrismaMysql = async (
  create: string,
  /** Le client d'un autre schéma : ses tables ne sont pas celles de `mysql/prisma`. */
  client: (
    adapter: PrismaMariaDb,
  ) => Parameters<typeof prismaAdapter>[0] & { readonly $disconnect: () => Promise<void> } = (
    adapter,
  ) => new PrismaClient({ adapter }),
) => {
  const { close, exec, rows, url } = await openDatabase()
  await exec(create)
  const prisma = client(connectionOf(url))
  return {
    adapter: prismaAdapter(prisma, { provider: 'mysql' }),
    close: async () => {
      await prisma.$disconnect()
      await close()
    },
    exec,
    rows,
  }
}

/** Les deux ORM sur la même base MySQL. */
export const openSharedMysql = async (options: BillingOptions, create: string) => {
  const { close, exec, pool, url } = await openDatabase()
  await exec(create)
  const prisma = prismaOn(url)
  const schema = await generated(options)
  return {
    close: async () => {
      await prisma.$disconnect()
      await close()
    },
    drizzle: drizzleAdapter(drizzle({ client: pool }), { provider: 'mysql', schema }),
    prisma: prismaAdapter(prisma, { provider: 'mysql' }),
  }
}
