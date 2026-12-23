import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api'
import { sql } from 'drizzle-orm'
import { text as column, integer as count, pgTable } from 'drizzle-orm/pg-core'
import { drizzle } from 'drizzle-orm/pglite'
import { afterAll, describe, expect, it } from 'vitest'
import { drizzleAdapter, drizzleSchema } from '../src/adapters/drizzle.js'
import type { GenerateId } from '../src/core/index.js'
import { contract, createBilling, definePlugin, field } from '../src/core/index.js'
import { text } from './fixtures.js'

const api = contract('notes', 1)
const table = api.table('notes', { id: field.id(), title: field.string() })
const add = api.command('add', { input: text, output: text })
const read = api.query('read', { input: text, output: text })
const notes = definePlugin(api.define([add, read]), {
  commands: {
    add: {
      handler: async (ctx, title) => {
        const note = await ctx.transaction((tx) => tx.create(table, { title }))
        return note.id
      },
    },
  },
  queries: {
    read: {
      handler: async (ctx, id) => {
        const note = await ctx.db.find(table, { id })
        return note?.title ?? 'unknown'
      },
    },
  },
  tables: [table],
})

const workspace = mkdtempSync(fileURLToPath(new URL('.generated-', import.meta.url)))
afterAll(() => {
  rmSync(workspace, { force: true, recursive: true })
})

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/u
const RANDOM = /^[\dA-Za-z]{32}$/u
const FIRST_NUMBER = /^1$/u
const FROM_FUNCTION = /^notes-1$/u

/** Une table écrite à la main, où la base crée l'identifiant. */
const handWritten = {
  billing_turns: pgTable('billing_turns', {
    id: column('id').primaryKey().default(sql`gen_random_uuid()::text`),
    name: column('name').notNull().unique(),
    value: count('value').notNull(),
  }),
  notes: pgTable('notes', {
    id: column('id').primaryKey().default(sql`gen_random_uuid()::text`),
    title: column('title').notNull(),
  }),
}

const authored = contract('books', 1)
const authors = authored.table('authors', { id: field.id(), name: field.string() })
const books = authored.table('books', {
  authorId: field.string({ references: { field: 'id', model: 'authors' } }),
  id: field.id(),
})
const publish = authored.command('publish', { input: text, output: text })
const library = definePlugin(authored.define([publish]), {
  commands: {
    publish: {
      handler: async (ctx, name) =>
        await ctx.transaction(async (tx) => {
          const author = await tx.create(authors, { name })
          await tx.create(books, { authorId: author.id })
          const book = await tx.find(books, { authorId: author.id })
          return book?.authorId === author.id ? 'linked' : 'broken'
        }),
    },
  },
  tables: [authors, books],
})

describe('identifiers', () => {
  it.each(['serial', 'uuid'] as const)(
    'keep a link when they are %s',
    async (generateId) => {
      const options = { advanced: { database: { generateId } }, plugins: [library] }
      const path = join(workspace, `linked-${generateId}.ts`)
      writeFileSync(path, drizzleSchema(options, { provider: 'pg' }))
      const schema = await import(pathToFileURL(path).href)
      const client = new PGlite()
      const statements = await generateMigration(
        generateDrizzleJson({}),
        generateDrizzleJson(schema),
      )
      await client.exec(statements.join('\n'))
      const billing = createBilling({
        ...options,
        database: drizzleAdapter(drizzle(client), { provider: 'pg', schema }),
      })

      await expect(billing.books.publish('Ada')).resolves.toBe('linked')
      await client.close()
    },
    30_000,
  )

  it.each([
    ['made by the library', 'random', undefined, RANDOM],
    ['made by PostgreSQL', 'uuid', 'uuid', UUID],
    ['numbered by the database', 'serial', 'serial', FIRST_NUMBER],
    [
      'made by a function',
      'function',
      ({ model }: { model: string }) => `${model}-1`,
      FROM_FUNCTION,
    ],
    ['left to a hand written default', 'database', false, UUID],
  ] satisfies [string, string, GenerateId | undefined, RegExp][])(
    'can be %s',
    async (_name, file, generateId, shape) => {
      const options = {
        advanced: { database: generateId === undefined ? {} : { generateId } },
        plugins: [notes],
      }
      const path = join(workspace, `${file}.ts`)
      writeFileSync(path, drizzleSchema(options, { provider: 'pg' }))
      const schema = generateId === false ? handWritten : await import(pathToFileURL(path).href)
      const client = new PGlite()
      const statements = await generateMigration(
        generateDrizzleJson({}),
        generateDrizzleJson(schema),
      )
      await client.exec(statements.join('\n'))
      const billing = createBilling({
        ...options,
        database: drizzleAdapter(drizzle(client), { provider: 'pg', schema }),
      })

      const id = await billing.notes.add('first')

      expect(id).toMatch(shape)
      await expect(billing.notes.read(id)).resolves.toBe('first')
      await client.close()
    },
    30_000,
  )
})
