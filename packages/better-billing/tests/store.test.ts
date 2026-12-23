/** La traduction entre le port et un pilote, sans base : ce que chaque ORM reçoit. */
import { describe, expect, it } from 'vitest'
import type { Clause, Driver, Native } from '../src/adapters/store.js'
import { storeOf } from '../src/adapters/store.js'
import type { TableDescription } from '../src/core/database/port.js'

const lines: TableDescription = {
  added: {},
  disableMigration: false,
  fields: {
    invoiceId: {
      column: 'invoice_id',
      references: { field: 'id', model: 'invoices', onDelete: 'restrict' },
      required: true,
      type: 'string',
    },
  },
  indexes: [],
  modelName: 'InvoiceLine',
  name: 'lines',
}

/** Note ce que le pilote reçoit, et répond comme une base numérotant ses lignes. */
const recording = () => {
  const seen: [string, string, Native | readonly Clause[]][] = []
  const driver: Driver = {
    context: (tables) => tables,
    count: (model, where) => {
      seen.push(['count', model, where])
      return Promise.resolve(0)
    },
    create: (model, values) => {
      seen.push(['create', model, values])
      return Promise.resolve({ id: 7, invoice_id: 3, someoneElse: 'x' })
    },
    createMany: (model, rows) => {
      seen.push(['createMany', model, { size: rows.length }])
      // Rendues à l'envers : la base ne promet aucun ordre.
      return Promise.resolve(rows.toReversed().map((row) => ({ ...row })))
    },
    deleteMany: () => Promise.resolve(0),
    find: () => Promise.resolve(null),
    increment: () => Promise.resolve(null),
    list: () => Promise.resolve([]),
    makesUuid: false,
    native: (_model, _column, _type, value) => value,
    orm: 'test',
    transaction: async (run) => await run(driver),
    updateMany: (model, _where, set) => {
      seen.push(['updateMany', model, set])
      return Promise.resolve(0)
    },
  }
  return { driver, seen }
}

const UUID = /^[0-9a-f-]{36}$/u

describe('the translation of the port', () => {
  it('turns numbered identifiers into numbers going in, and texts coming out', async () => {
    const { driver, seen } = recording()
    const store = storeOf([lines], { generateId: 'serial' }, driver)

    const row = await store.transaction(async (tx) => await tx.create('lines', { invoiceId: '3' }))
    await store.count('lines', { id: '7' })
    await store.count('lines', { id: 'not-a-number' })

    expect(row).toEqual({ id: '7', invoiceId: '3' })
    expect(seen).toEqual([
      ['create', 'InvoiceLine', { invoice_id: 3 }],
      ['count', 'InvoiceLine', [{ column: 'id', insensitive: false, operator: 'eq', value: 7 }]],
      // Les numéros commencent à 1 : 0 ne désigne aucune ligne.
      ['count', 'InvoiceLine', [{ column: 'id', insensitive: false, operator: 'eq', value: 0 }]],
    ])
  })

  it('makes a uuid itself when the database cannot', async () => {
    const { driver, seen } = recording()
    const store = storeOf([lines], { generateId: 'uuid' }, driver)

    await store.transaction(async (tx) => await tx.create('lines', { invoiceId: 'a' }))

    expect(seen[0]?.[2]).toEqual({ id: expect.stringMatching(UUID), invoice_id: 'a' })
  })

  it('never changes an identifier', async () => {
    const { driver, seen } = recording()
    const store = storeOf([lines], {}, driver)

    await store.transaction(
      async (tx) => await tx.updateMany('lines', { id: 'a' }, { id: 'b', invoiceId: 'c' }),
    )

    expect(seen).toEqual([['updateMany', 'InvoiceLine', { invoice_id: 'c' }]])
  })

  it('writes many rows in batches, and returns them in the order asked', async () => {
    const { driver, seen } = recording()
    const store = storeOf([lines], {}, driver)
    const asked = Array.from({ length: 1200 }, (_, index) => ({ invoiceId: `invoice-${index}` }))

    const rows = await store.transaction(async (tx) => await tx.createMany('lines', asked))

    expect(rows).toMatchObject(asked)
    expect(seen.map(([, , values]) => values)).toEqual([
      { size: 500 },
      { size: 500 },
      { size: 200 },
    ])
  })

  it('refuses a table or a field it was not given', async () => {
    const store = storeOf([lines], {}, recording().driver)

    await expect(store.count('invoices', {})).rejects.toMatchObject({ code: 'TABLE_UNDECLARED' })
    await expect(store.count('lines', { total: 1 })).rejects.toMatchObject({
      code: 'FIELD_UNDECLARED',
    })
  })
})
