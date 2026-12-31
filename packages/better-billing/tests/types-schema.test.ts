/** Les schémas des cinq types sur les trois bases, et ceux refusés au démarrage. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
import { datetime, mysqlTable, timestamp as mysqlTimestamp, text } from 'drizzle-orm/mysql-core'
import { date, pgTable, text as pgText, timestamp } from 'drizzle-orm/pg-core'
import { afterAll, describe, expect, test as it } from 'vitest'
import { z } from 'zod'
import { drizzleAdapter, drizzleSchema } from '../src/adapters/drizzle.js'
import { prismaAdapter, prismaSchema } from '../src/adapters/prisma.js'
import { describeTables } from '../src/core/database/describe.js'
import type { AdditionalField, CompositionCode, Plugin } from '../src/core/index.js'
import { contract, definePlugin, field } from '../src/core/index.js'
import { prismaDiff } from './database-fixtures.js'
import { renewalsPlugin } from './types-fixtures.js'

const plugin = renewalsPlugin(() => Promise.resolve())
const options = { plugins: [plugin] }
const refusal = (code: CompositionCode) => expect.objectContaining({ code })

const workspace = mkdtempSync(fileURLToPath(new URL('.generated-', import.meta.url)))
afterAll(() => {
  rmSync(workspace, { force: true, recursive: true })
})

const written = (name: string, content: string): string => {
  const path = join(workspace, name)
  writeFileSync(path, content)
  return path
}

const load = async (name: string, content: string) =>
  await import(pathToFileURL(written(name, content)).href)

describe('the columns of the types', () => {
  it('keep the milliseconds and go past 2038 on MySQL', async () => {
    const schema = await load('my.ts', drizzleSchema(options, { provider: 'mysql' }))
    const sql = (
      await generateMySQLMigration(
        await generateMySQLDrizzleJson({}),
        await generateMySQLDrizzleJson(schema),
      )
    ).join('\n')

    expect(sql).toContain('`issued_at` datetime(3) NOT NULL')
    expect(sql).toContain('`due_on` date NOT NULL')
    expect(sql).toContain('`amount` bigint NOT NULL')
    expect(sql).toContain('`details` json')
    expect(sql).toContain('`customer_type` varchar(255) NOT NULL')
    expect(sql).toContain('`mandate_type`,`mandate_id`')
  })

  it('are written for SQLite too', async () => {
    const schema = await load('lite.ts', drizzleSchema(options, { provider: 'sqlite' }))
    const statements = await generateSQLiteMigration(
      await generateSQLiteDrizzleJson({}),
      await generateSQLiteDrizzleJson(schema),
    )

    expect(statements.join('\n')).toContain('CREATE TABLE `shop_renewals`')
  })

  it('do not come back in the next Drizzle migration', async () => {
    const snapshot = async (name: string) =>
      generateDrizzleJson(await load(name, drizzleSchema(options, { provider: 'pg' })))

    await expect(
      generateMigration(await snapshot('first.ts'), await snapshot('second.ts')),
    ).resolves.toEqual([])
  })

  it('are what the Prisma schema of the application then holds', () => {
    const first = prismaSchema(options, { provider: 'postgresql' })
    const path = written('types.prisma', first)

    expect(prismaSchema(options, { provider: 'postgresql', schema: first })).toBe(first)
    const sql = prismaDiff('--from-empty', '--to-schema', path)
    expect(sql).toContain('"issued_at" TIMESTAMP(3)')
    expect(sql).toContain('"due_on" DATE')
  }, 30_000)
})

/** Une table `events` qui porte un instant et un jour. */
const events = () => {
  const api = contract('events', 1)
  const table = api.table('events', { at: field.timestamp(), day: field.date(), id: field.id() })
  return [...describeTables([definePlugin(api.define([]), { tables: [table] })]).values()].filter(
    ({ name }) => name === 'events',
  )
}

describe('a column that would not give back what was written', () => {
  const refused = (columns: object, provider: 'mysql' | 'pg') => () =>
    drizzleAdapter({}, { provider, schema: { events: columns as never } }).connect(events(), {})

  it.each([
    ['rounds to the second', datetime('at'), 'datetime'],
    ['stops in 2038', mysqlTimestamp('at', { fsp: 3 }), 'datetime'],
    ['gives a text', datetime('at', { fsp: 3, mode: 'string' }), '`Date`'],
  ])('is refused on MySQL when it %s', (_name, at, reason) => {
    const table = mysqlTable('events', { at, day: text('day'), id: text('id') })

    expect(refused(table, 'mysql')).toThrow(refusal('SCHEMA_MISMATCH'))
    expect(refused(table, 'mysql')).toThrow(reason)
  })

  it('is refused when a day is read as a Date', () => {
    const table = pgTable('events', {
      at: timestamp('at', { precision: 3 }),
      day: date('day', { mode: 'date' }),
      id: pgText('id'),
    })

    expect(refused(table, 'pg')).toThrow('a day needs a string column')
  })

  it('is refused when Prisma would shift the instant', () => {
    const client = {
      _engineConfig: {
        inlineSchema:
          'model Events {\n  id String @id\n  at DateTime @db.Timestamptz(3)\n  day DateTime @db.Date\n}\n',
      },
      _runtimeDataModel: {
        models: {
          Events: {
            fields: ['id', 'at', 'day'].map((name) => ({
              isRequired: true,
              kind: 'scalar',
              name,
            })),
          },
        },
      },
    }

    expect(() => prismaAdapter(client, { provider: 'postgresql' }).connect(events(), {})).toThrow(
      'events.at: an instant cannot be `@db.Timestamptz`',
    )
  })
})

describe('a declaration the types forbid', () => {
  const api = contract('notes', 1)
  const composed = (declared: Plugin) => () => describeTables([declared])
  const table = api.table('notes', { id: field.id(), link: field.ref().optional() })
  const asked = (added: object) =>
    definePlugin(api.define([]), {
      schema: { notes: { additionalFields: { added: added as AdditionalField } } },
      tables: [table],
    })

  it.each([
    ['FIELD_INVALID', { required: false, type: 'json' }],
    ['INDEX_INVALID', { index: true, required: false, schema: z.object({}), type: 'json' }],
    [
      'REFERENCE_INVALID',
      { references: { field: 'id', model: 'notes' }, required: false, type: 'ref' },
    ],
  ] as const)('is refused at composition with %s', (code, added) => {
    expect(composed(asked(added))).toThrow(refusal(code))
  })

  it('is refused when a reference takes the column of another field', () => {
    const clash = api.table('notes', {
      id: field.id(),
      link: field.ref(),
      linkType: field.string(),
    })

    expect(composed(definePlugin(api.define([]), { tables: [clash] }))).toThrow(
      refusal('COLUMN_DUPLICATE'),
    )
  })
})
