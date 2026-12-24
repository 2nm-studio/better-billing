import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  generateDrizzleJson,
  generateMigration,
  generateMySQLDrizzleJson,
  generateMySQLMigration,
  generateSQLiteDrizzleJson,
  generateSQLiteMigration,
} from 'drizzle-kit/api'
import { afterAll, describe, expect, it } from 'vitest'
import { drizzleSchema } from '../src/adapters/drizzle.js'
import { prismaSchema } from '../src/adapters/prisma.js'
import type { CompositionCode, Plugin, SchemaOptions } from '../src/core/index.js'
import { contract, definePlugin, field } from '../src/core/index.js'
import { orders } from './additions-fixtures.js'
import { payments, prismaDiff, suiteOptions } from './database-fixtures.js'
import { suiteOptions as settlementOptions } from './payments-db/options.js'

const workspace = mkdtempSync(fileURLToPath(new URL('.generated-', import.meta.url)))
afterAll(() => {
  rmSync(workspace, { force: true, recursive: true })
})

const written = (name: string, content: string): string => {
  const path = join(workspace, name)
  writeFileSync(path, content)
  return path
}

const expected = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

const refusal = (code: CompositionCode) => expect.objectContaining({ code })

/** Un plugin d'une seule table, pour faire varier sa description. */
const notes = (
  name: string,
  extra: readonly string[] = [],
  schema?: SchemaOptions,
  disableMigration?: boolean,
): Plugin => {
  const api = contract('notes', 1)
  const fields = Object.fromEntries(extra.map((column) => [column, field.string().optional()]))
  return definePlugin(api.define([]), {
    schema,
    tables: [api.table(name, { ...fields, id: field.id() }, { disableMigration })],
  })
}

const CONSTRAINT_NAME = /CONSTRAINT [`"](?<name>[^`"]+)[`"] FOREIGN KEY/gu
const INDEX_NAME = /index\('(?<name>[^']+)'\)/u

const pg = { provider: 'pg' } as const
const postgres = { provider: 'postgresql' } as const
const hostSchema = expected('./host.prisma')
const only = (plugin: Plugin, generateId?: 'serial' | 'uuid') => ({
  advanced: { database: generateId ? { generateId } : {} },
  plugins: [plugin],
})

const RENAMED = /model Attempts \{[^}]*orderRef +String +@map\("order_ref"\)/u
const ADDED = /model Transaction \{[^}]*orderId +String +@map\("order_id"\)/u
const KEPT = /amountMinor +String +@map\("amount"\)/u
const BLOCK_MAP = /@@map/gu
const SERIAL = /id +Int +@id @default\(autoincrement\(\)\)/u
const PG_UUID =
  /id +String +@id @default\(dbgenerated\("pg_catalog\.gen_random_uuid\(\)"\)\) @db\.Uuid/u
const PLAIN_ID = /id +String +@id\n/u
const LONG_TEXT = /data +String +@db\.Text/u
const KEYED_TEXT = /type +String +@db\.VarChar\(255\)/u
const LAYOUT = /--.*\n|\n/gu
const SPACES = / +/gu
const SPACED = /\s+/gu

const TRAILING = /,(?=[)\]}])/gu
/** Le code sans sa mise en forme, qui est à la charge du formateur du projet. */
const bare = (code: string) => code.replace(SPACED, '').replace(TRAILING, '')

describe('the generated schema', () => {
  it('is the file the Drizzle suite runs on', () => {
    expect(bare(drizzleSchema(suiteOptions, pg))).toBe(bare(expected('./schemas/billing.ts')))
  })

  it('completes the schema the Prisma suite runs on', () => {
    expect(prismaSchema(suiteOptions, { ...postgres, schema: hostSchema })).toBe(
      expected('./prisma/schema.prisma'),
    )
  })

  it('returns a Prisma schema untouched when nothing is missing', () => {
    const complete = expected('./prisma/schema.prisma')

    expect(prismaSchema(suiteOptions, { ...postgres, schema: complete })).toBe(complete)
  })

  it('adds only the missing fields to a model the application already has', () => {
    const schema = prismaSchema(
      { plugins: [payments({ schema: { billing_payments: { modelName: 'transaction' } } })] },
      { ...postgres, schema: hostSchema },
    )

    expect(schema).toMatch(ADDED)
    expect(schema).toMatch(KEPT)
    expect(schema).not.toContain('billing_payments')
    // Celui du modèle de l'application, et celui de la table du tour.
    expect(schema.match(BLOCK_MAP)).toHaveLength(2)
  })

  it('completes a MySQL schema with the columns Drizzle would use', () => {
    const host = hostSchema.replace('"postgresql"', '"mysql"')
    const complete = expected('./mysql/prisma/schema.prisma')

    expect(prismaSchema(suiteOptions, { provider: 'mysql', schema: host })).toBe(complete)
    // Un texte libre n'a pas de limite courte ; une colonne indexée en garde une.
    expect(complete).toMatch(LONG_TEXT)
    expect(complete).toMatch(KEYED_TEXT)
  })

  it('keeps the documentation of the application attached to its model', () => {
    const schema = prismaSchema(only(notes('notes')), { ...postgres, schema: hostSchema })

    expect(schema).toContain('propres noms.\nmodel Transaction {')
  })

  it('writes a whole Prisma file when there is none', () => {
    const schema = prismaSchema(only(notes('notes')), postgres)

    expect(schema).toContain('generator client {')
    expect(schema).toContain('provider = "postgresql"')
    expect(schema).toContain('model Notes {')
    expect(schema).toContain('@@map("notes")')
  })

  it('carries renames to the database', () => {
    const renamed = {
      plugins: [
        payments({
          schema: {
            billing_payments: { fields: { orderId: 'orderRef' }, modelName: 'attempts' },
          },
        }),
      ],
    }

    expect(drizzleSchema(renamed, pg)).toContain("export const attempts = pgTable('attempts', {")
    expect(drizzleSchema(renamed, pg)).toContain("orderRef: text('order_ref').notNull(),")
    expect(prismaSchema(renamed, postgres)).toMatch(RENAMED)
    expect(prismaSchema(renamed, postgres)).toContain('@@map("attempts")')
  })

  it('writes table and column names in snake_case', () => {
    const options = only(notes('auditTrail', ['vatIDNumber']))

    expect(drizzleSchema(options, pg)).toContain("pgTable('audit_trail', {")
    expect(drizzleSchema(options, pg)).toContain("vatIDNumber: text('vat_id_number'),")
    expect(prismaSchema(options, postgres)).toContain('@@map("audit_trail")')
  })

  it('keeps names as they are for Drizzle when asked', () => {
    const schema = drizzleSchema(only(notes('auditTrail', ['vatIDNumber'])), {
      ...pg,
      camelCase: true,
    })

    expect(schema).toContain("pgTable('auditTrail', {")
    expect(schema).toContain("vatIDNumber: text('vatIDNumber'),")
  })

  it('leaves out a table its plugin keeps out of migrations', () => {
    const options = only(notes('notes', [], undefined, true))

    // Il reste la table du tour : le plugin écrit toujours dans ses transactions.
    for (const schema of [
      drizzleSchema(options, pg),
      prismaSchema(options, { ...postgres, schema: hostSchema }),
    ]) {
      expect(schema).toContain('billing_turns')
      expect(schema).not.toContain('notes')
    }
  })

  it.each([
    ['pg', 'uuid', "uuid('id').default(sql`pg_catalog.gen_random_uuid()`).primaryKey()"],
    ['pg', 'serial', "integer('id').generatedByDefaultAsIdentity().primaryKey()"],
    ['mysql', undefined, "varchar('id', { length: 36 }).primaryKey()"],
    ['mysql', 'serial', "int('id').autoincrement().primaryKey()"],
    ['sqlite', 'serial', "integer('id', { mode: 'number' }).primaryKey({ autoIncrement: true })"],
    ['sqlite', 'uuid', "text('id').primaryKey()"],
  ] as const)('writes the %s identifier for %s', (provider, generateId, column) => {
    expect(drizzleSchema(only(notes('notes'), generateId), { provider })).toContain(column)
  })

  it('writes the Prisma identifier each database expects', () => {
    expect(prismaSchema(only(notes('notes'), 'serial'), postgres)).toMatch(SERIAL)
    expect(prismaSchema(only(notes('notes'), 'uuid'), postgres)).toMatch(PG_UUID)
    expect(prismaSchema(only(notes('notes'), 'uuid'), { provider: 'mysql' })).toMatch(PLAIN_ID)
  })

  it.each([
    ['IDENTIFIER_TOO_LONG', notes('n'.repeat(64))],
    ['IDENTIFIER_TOO_LONG', notes('notes', ['c'.repeat(64)])],
    ['IDENTIFIER_INVALID', notes('notes', [], { notes: { modelName: 'my-notes' } })],
    ['IDENTIFIER_INVALID', notes("notes'); drop")],
    ['COLUMN_DUPLICATE', notes('notes', ['orderId', 'order_id'])],
  ] as const)('refuses what would write a broken file: %s', (code, plugin) => {
    expect(() => drizzleSchema(only(plugin), pg)).toThrow(refusal(code))
    expect(() => prismaSchema(only(plugin), postgres)).toThrow(refusal(code))
  })
})

const load = async (name: string, content: string) =>
  await import(pathToFileURL(written(name, content)).href)

describe('the other databases', () => {
  const options = { plugins: suiteOptions.plugins }

  it('gets a SQLite file Drizzle can migrate', async () => {
    const schema = await load('lite.ts', drizzleSchema(options, { provider: 'sqlite' }))
    const statements = await generateSQLiteMigration(
      await generateSQLiteDrizzleJson({}),
      await generateSQLiteDrizzleJson(schema),
    )

    expect(statements.join('\n')).toContain('CREATE TABLE `billing_payments`')
  })

  it('gets a MySQL file Drizzle can migrate', async () => {
    const schema = await load('my.ts', drizzleSchema(options, { provider: 'mysql' }))
    const statements = await generateMySQLMigration(
      await generateMySQLDrizzleJson({}),
      await generateMySQLDrizzleJson(schema),
    )

    expect(statements.join('\n')).toContain('CREATE TABLE `billing_payments`')
  })

  it('gives MySQL a text column it accepts a default on', () => {
    expect(drizzleSchema(suiteOptions, { provider: 'mysql' })).toContain(
      "channel: varchar('channel', { length: 255 }).notNull().default('web')",
    )
  })
})

describe('constraints', () => {
  const withIds = (generateId: 'serial' | 'uuid') => ({
    ...suiteOptions,
    advanced: { database: { generateId } },
  })

  it.each([
    ['serial', "orderId: integer('order_id')"],
    ['uuid', "orderId: uuid('order_id')"],
  ] as const)('gives a link the type of a %s identifier', (generateId, column) => {
    expect(drizzleSchema(withIds(generateId), pg)).toContain(column)
  })

  it('gives MySQL columns it can constrain', () => {
    const file = drizzleSchema(suiteOptions, { provider: 'mysql' })

    expect(file).toContain("number: varchar('number', { length: 255 }).notNull().unique()")
    expect(file).toContain("varchar('order_id', { length: 36 })")
  })

  it('constrains the fields the application adds', () => {
    const asked = {
      shop_orders: {
        additionalFields: { externalRef: { required: false, type: 'string', unique: true } },
      },
    } as const

    expect(drizzleSchema({ plugins: [orders(asked)] }, pg)).toContain(
      "externalRef: text('external_ref').unique()",
    )
  })

  it('shortens a long index name', () => {
    const long = 'a'.repeat(40)
    const api = contract('notes', 1)
    const table = api.table(`billing_${long}`, {
      id: field.id(),
      reference_of_the_provider: field.string({ index: true }),
    })
    const file = drizzleSchema({ plugins: [definePlugin(api.define([]), { tables: [table] })] }, pg)
    const name = INDEX_NAME.exec(file)?.groups?.name ?? ''

    expect(name).toHaveLength(63)
    expect(name.endsWith('_index')).toBe(true)
  })

  it.each([
    ['pg', 63, generateDrizzleJson, generateMigration],
    ['mysql', 64, generateMySQLDrizzleJson, generateMySQLMigration],
  ] as const)(
    'names a long foreign key within what %s accepts',
    async (provider, limit, toJson, migrate) => {
      const file = drizzleSchema(settlementOptions, { provider })
      const schema = await load(`fk-${provider}.ts`, file)
      const statements = await migrate(await toJson({}), await toJson(schema))
      const names = [...statements.join('\n').matchAll(CONSTRAINT_NAME)].map(
        (found) => found.groups?.name ?? '',
      )

      expect(names).toHaveLength(2)
      expect(names.filter((name) => name.length > limit)).toEqual([])
      // Un nom qui tient reste celui que Drizzle donne : rien ne bouge en base.
      expect(names).toContain('billing_payment_attempts_payment_id_billing_payments_id_fk')
    },
  )

  it('migrates an index added later to a column that exists', () => {
    const api = contract('notes', 1)
    const version = (index: boolean) => ({
      plugins: [
        definePlugin(api.define([]), {
          tables: [api.table('notes', { author: field.string({ index }), id: field.id() })],
        }),
      ],
    })
    const first = prismaSchema(version(false), postgres)

    const sql = prismaDiff(
      '--from-schema',
      written('plain.prisma', first),
      '--to-schema',
      written('indexed.prisma', prismaSchema(version(true), { ...postgres, schema: first })),
    )

    expect(sql).toContain('CREATE INDEX "notes_author_index" ON "notes"("author");')
  }, 30_000)
})

describe('a field added later', () => {
  const before = only(notes('notes'))
  const after = only(notes('notes', ['author']))

  it('is the only change of the Drizzle migration', async () => {
    const snapshot = async (name: string, options: typeof before) =>
      generateDrizzleJson(await load(name, drizzleSchema(options, pg)))

    await expect(
      generateMigration(await snapshot('before.ts', before), await snapshot('after.ts', after)),
    ).resolves.toEqual(['ALTER TABLE "notes" ADD COLUMN "author" text;'])
  })

  it('is the only change of the Prisma migration', () => {
    const first = prismaSchema(before, postgres)

    const sql = prismaDiff(
      '--from-schema',
      written('before.prisma', first),
      '--to-schema',
      written('after.prisma', prismaSchema(after, { ...postgres, schema: first })),
    )

    expect(sql.replaceAll(LAYOUT, '').replaceAll(SPACES, ' ')).toBe(
      'ALTER TABLE "notes" ADD COLUMN "author" TEXT;',
    )
  })
})
