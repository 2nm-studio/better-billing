/** MySQL ne rend pas la ligne écrite : chaque façon de créer l'identifiant est essayée. */
import { describe, expect, it } from 'vitest'
import type { GenerateId } from '../src/core/index.js'
import { contract, createBilling, definePlugin, field } from '../src/core/index.js'
import { text } from './fixtures.js'
import { openMysql } from './mysql-fixtures.js'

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

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/u
const RANDOM = /^[\dA-Za-z]{32}$/u
const FIRST_NUMBER = /^1$/u

describe('identifiers on MySQL', () => {
  it.each([
    ['made by the library', undefined, RANDOM],
    ['made as uuid', 'uuid', UUID],
    ['numbered by the database', 'serial', FIRST_NUMBER],
  ] satisfies [string, GenerateId | undefined, RegExp][])(
    'can be %s',
    async (_name, generateId, shape) => {
      const options = {
        advanced: { database: generateId === undefined ? {} : { generateId } },
        plugins: [notes],
      }
      const database = await openMysql(options, false)
      const billing = createBilling({ ...options, database: database.adapter })

      const id = await billing.notes.add('first')

      expect(id).toMatch(shape)
      await expect(billing.notes.read(id)).resolves.toBe('first')
      await database.close()
    },
    30_000,
  )
})
