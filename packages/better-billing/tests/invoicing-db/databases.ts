/** Les factures sur les deux ORM : PostgreSQL, ou MySQL avec `MYSQL_URL`. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PrismaPg } from '@prisma/adapter-pg'
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api'
import type { PgTable } from 'drizzle-orm/pg-core'
import { drizzleAdapter, drizzleSchema } from '../../src/adapters/drizzle.js'
import { prismaAdapter } from '../../src/adapters/prisma.js'
import { openServer, prismaDiff } from '../database-fixtures.js'
import { openMysql, openPrismaMysql } from '../mysql-fixtures.js'
import { PrismaClient as MysqlClient } from './mysql/prisma/generated/client.js'
import { suiteOptions } from './options.js'
import { PrismaClient } from './postgres/prisma/generated/client.js'

const drizzleTables = async (): Promise<Record<string, PgTable>> => {
  const folder = mkdtempSync(fileURLToPath(new URL('.generated-', import.meta.url)))
  try {
    const path = join(folder, 'schema.ts')
    writeFileSync(path, drizzleSchema(suiteOptions, { provider: 'pg' }))
    return await import(/* @vite-ignore */ pathToFileURL(path).href)
  } finally {
    rmSync(folder, { force: true, recursive: true })
  }
}

const openDrizzle = async () => {
  const schema = await drizzleTables()
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))
  const { close, orm } = await openServer(statements.join('\n'))
  return { adapter: drizzleAdapter(orm(), { provider: 'pg', schema }), close }
}

const openPrisma = async () => {
  const { close, wire } = await openServer(
    prismaDiff('--from-empty', '--to-schema', 'tests/invoicing-db/postgres/prisma'),
  )
  // PGlite n'a qu'une connexion : les transactions font la queue, plus de 2 s sur une machine chargée.
  const prisma = new PrismaClient({
    adapter: new PrismaPg(await wire()),
    transactionOptions: { maxWait: 30_000 },
  })
  return {
    adapter: prismaAdapter(prisma, { provider: 'postgresql' }),
    close: async () => {
      await prisma.$disconnect()
      await close()
    },
  }
}

export const databases = process.env.MYSQL_URL
  ? [
      { name: 'Drizzle on MySQL', open: () => openMysql(suiteOptions, false) },
      {
        name: 'Prisma on MySQL',
        open: () =>
          openPrismaMysql(
            prismaDiff('--from-empty', '--to-schema', 'tests/invoicing-db/mysql/prisma'),
            (adapter) => new MysqlClient({ adapter }),
          ),
      },
    ]
  : [
      { name: 'Drizzle', open: openDrizzle },
      { name: 'Prisma', open: openPrisma },
    ]
