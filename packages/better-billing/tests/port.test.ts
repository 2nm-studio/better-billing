/** Ce que le cœur attend d'un adaptateur, vérifié sur le port lui-même. */

import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { drizzle } from 'drizzle-orm/sqlite-proxy'
import { afterAll, beforeAll, describe, expect, it as test } from 'vitest'
import { drizzleAdapter } from '../src/adapters/drizzle.js'
import { isUniqueViolation } from '../src/adapters/unique.js'
import type { Store, TableDescription } from '../src/core/database/port.js'
import type { TestDatabase } from './database-fixtures.js'
import { databases } from './database-fixtures.js'

/** Les noms logiques diffèrent des noms de la table, pour éprouver la traduction. */
const turns: TableDescription = {
  added: {},
  disableMigration: false,
  fields: {
    label: { column: 'name', required: true, type: 'string', unique: true },
    total: { column: 'value', defaultValue: () => 7, required: true, type: 'integer' },
  },
  indexes: [],
  modelName: 'billing_turns',
  name: 'counts',
}

const RANDOM = /^[a-zA-Z0-9]{32}$/u

/** SQLite de Node, sans dépendance : le même port sur un second dialecte. */
const openSqlite = () => {
  // Le résolveur du linter ne connaît pas encore `node:sqlite`.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
  const file = new DatabaseSync(':memory:')
  file.exec(
    'create table billing_turns (id text primary key, name text not null unique, value integer not null)',
  )
  const orm = drizzle(async (query, params, method) => {
    const statement = file.prepare(query)
    // Un vrai pilote annonce le nombre de lignes touchées.
    if (method === 'run') {
      return await Promise.resolve({ ...statement.run(...params), rows: [] })
    }
    statement.setReturnArrays(true)
    const rows: unknown[] = statement.all(...params)
    return await Promise.resolve({ rows: method === 'get' ? (rows[0] as unknown[]) : rows })
  })
  const billing_turns = sqliteTable('billing_turns', {
    id: text('id').primaryKey(),
    name: text('name').notNull().unique(),
    value: integer('value').notNull(),
  })
  return Promise.resolve({
    adapter: drizzleAdapter(orm, { provider: 'sqlite', schema: { billing_turns } }),
    close: () => Promise.resolve(file.close()),
  })
}

const opened: readonly {
  readonly name: string
  readonly open: () => Promise<Pick<TestDatabase, 'adapter' | 'close'>>
}[] = [...databases, { name: 'Drizzle on SQLite', open: openSqlite }]

describe.each(opened)('the port with $name', ({ open }) => {
  let database: Pick<TestDatabase, 'adapter' | 'close'>
  let store: Store

  beforeAll(async () => {
    database = await open()
    store = database.adapter.connect([turns], {})
  }, 60_000)

  afterAll(async () => {
    await database.close()
  })

  test('makes the identifier, ignores a given one and applies defaults', async () => {
    const row = await store.transaction(
      async (tx) => await tx.create('counts', { id: 'mine', label: 'a' }),
    )
    expect(row).toEqual({ id: expect.stringMatching(RANDOM), label: 'a', total: 7 })

    const other = await store.transaction(
      async (tx) => await tx.create('counts', { label: 'b', total: null }),
    )
    expect(other).toMatchObject({ total: 7 })
    expect(other.id).not.toBe(row.id)
    await expect(store.find('counts', { label: 'a' })).resolves.toEqual(row)
    await expect(store.find('counts', { label: 'nobody' })).resolves.toBeNull()
    await expect(store.count('counts', {})).resolves.toBe(2)
    await expect(store.list('counts', { total: 7 }, 1)).resolves.toHaveLength(1)
  })

  test('adds to one row and returns the new value', async () => {
    await store.transaction(async (tx) => {
      await expect(tx.increment('counts', { label: 'a' }, 'total', 3)).resolves.toBe(10)
      await expect(tx.increment('counts', { label: 'nobody' }, 'total', 1)).resolves.toBeNull()
    })
    await expect(store.find('counts', { label: 'a' })).resolves.toMatchObject({ total: 10 })
  })

  test('counts the rows it changes and removes', async () => {
    await store.transaction(async (tx) => {
      await expect(tx.updateMany('counts', { total: 10 }, { total: 11 })).resolves.toBe(1)
      await expect(tx.updateMany('counts', { total: 10 }, { total: 11 })).resolves.toBe(0)
      await expect(tx.deleteMany('counts', { label: 'b' })).resolves.toBe(1)
      await expect(tx.deleteMany('counts', { label: 'b' })).resolves.toBe(0)
    })
  })

  test('writes nothing when the transaction fails', async () => {
    await expect(
      store.transaction(async (tx) => {
        await tx.create('counts', { label: 'lost' })
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    await expect(store.find('counts', { label: 'lost' })).resolves.toBeNull()
  })

  test('lets a taken value be recognised', async () => {
    const taken = store.transaction(async (tx) => await tx.create('counts', { label: 'a' }))

    await expect(taken).rejects.toSatisfy(isUniqueViolation)
  })
})
