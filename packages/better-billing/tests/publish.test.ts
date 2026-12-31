import { afterAll, beforeAll, beforeEach, describe, expect, it, it as test } from 'vitest'
import { drizzleSchema } from '../src/adapters/drizzle.js'
import type { Context, TransactionWriter } from '../src/core/index.js'
import { contract, createBilling, definePlugin } from '../src/core/index.js'
import type { TestDatabase } from './database-fixtures.js'
import { databases } from './database-fixtures.js'
import { SaleConfirmed, SaleDated, sales, salesTable } from './events-fixtures.js'
import { noDatabase, schema, text } from './fixtures.js'

const coded = (code: string) => expect.objectContaining({ code })

describe.each(databases)('publishing with $name', ({ open }) => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await open()
  }, 30_000)
  beforeEach(async () => {
    await database.exec(
      'delete from shop_sales; delete from billing_events; update billing_event_counters set value = 0;',
    )
  })
  afterAll(async () => {
    await database.close()
  })

  const run = async (scenario: (ctx: Context) => Promise<void>) => {
    await createBilling({ database: database.adapter, plugins: [sales(scenario)] }).sales.run('go')
  }

  const inTransaction = async (write: (tx: TransactionWriter) => Promise<void>) => {
    await run(async (ctx) => {
      await ctx.transaction(write)
    })
  }

  const events = async () =>
    [...(await database.rows('billing_events'))].sort(
      ({ position: left }, { position: right }) => Number(left) - Number(right),
    )

  const counter = async () => {
    const [{ value } = {}] = await database.rows('billing_event_counters')
    return value
  }

  test('records the event with the data it tells about', async () => {
    await inTransaction(async (tx) => {
      const sale = await tx.create(salesTable, { status: 'confirmed' })
      await tx.publish(SaleConfirmed, { saleId: sale.id }, { subject: `sale/${sale.id}` })
    })

    const [{ id: saleId } = {}] = await database.rows('shop_sales')
    const [event] = await events()
    expect(event).toMatchObject({
      data: JSON.stringify({ saleId }),
      id: expect.any(String),
      position: 1,
      source: '/better-billing/sales',
      subject: `sale/${String(saleId)}`,
      type: 'shop.sale.confirmed.v1',
    })
    const { time } = event ?? {}
    expect(new Date(String(time)).toISOString()).toBe(time)
  })

  test('keeps a long event whole', async () => {
    const saleId = 'é'.repeat(5000)
    const subject = `sale/${'x'.repeat(500)}`
    await inTransaction(async (tx) => {
      await tx.publish(SaleConfirmed, { saleId }, { subject })
    })

    await expect(events()).resolves.toMatchObject([{ data: JSON.stringify({ saleId }), subject }])
  })

  test('leaves no subject when none is given', async () => {
    await inTransaction(async (tx) => {
      await tx.publish(SaleConfirmed, { saleId: 'a' })
    })

    await expect(events()).resolves.toMatchObject([{ subject: null }])
  })

  test('records nothing when the transaction fails', async () => {
    await expect(
      inTransaction(async (tx) => {
        await tx.create(salesTable, { status: 'confirmed' })
        await tx.publish(SaleConfirmed, { saleId: 'a' })
        throw new Error('later failure')
      }),
    ).rejects.toThrow('later failure')

    await expect(events()).resolves.toStrictEqual([])
    await expect(database.rows('shop_sales')).resolves.toStrictEqual([])
  })

  test('numbers events in the order they were published', async () => {
    await run(async (ctx) => {
      await ctx.transaction(async (tx) => {
        await tx.publish(SaleConfirmed, { saleId: 'a' })
        await tx.publish(SaleConfirmed, { saleId: 'b' })
      })
      await ctx.transaction(async (tx) => {
        await tx.publish(SaleConfirmed, { saleId: 'c' })
      })
    })

    const recorded = await events()
    expect(recorded.map(({ data, position }) => [position, data])).toStrictEqual([
      [1, '{"saleId":"a"}'],
      [2, '{"saleId":"b"}'],
      [3, '{"saleId":"c"}'],
    ])
    await expect(counter()).resolves.toBe(3)
  })

  test('refuses data its schema rejects, and writes nothing', async () => {
    await expect(
      inTransaction(async (tx) => {
        await tx.create(salesTable, { status: 'confirmed' })
        await tx.publish(SaleConfirmed, { other: 1 } as never)
      }),
    ).rejects.toStrictEqual(coded('EVENT_INVALID'))

    await expect(events()).resolves.toStrictEqual([])
    await expect(database.rows('shop_sales')).resolves.toStrictEqual([])
  })

  test.each([
    ['a date', new Date()],
    ['a big integer', { amount: 1n }],
    ['nothing', undefined],
    ['an endless number', Number.POSITIVE_INFINITY],
  ])('refuses %s, which JSON cannot carry', async (_case, data) => {
    await expect(
      inTransaction(async (tx) => {
        await tx.publish(SaleDated, data)
      }),
    ).rejects.toStrictEqual(coded('EVENT_INVALID'))
  })

  test('records an event whose publication was not awaited', async () => {
    await inTransaction((tx) => {
      tx.publish(SaleConfirmed, { saleId: 'a' })
      return Promise.resolve()
    })

    await expect(events()).resolves.toHaveLength(1)
  })

  test('fails on a refusal that was not awaited', async () => {
    await expect(
      inTransaction((tx) => {
        tx.publish(SaleConfirmed, {} as never)
        return Promise.resolve()
      }),
    ).rejects.toStrictEqual(coded('EVENT_INVALID'))
  })

  test('refuses to publish once the transaction is over', async () => {
    let kept: TransactionWriter | undefined

    await inTransaction((tx) => {
      kept = tx
      return Promise.resolve()
    })

    await expect(kept?.publish(SaleConfirmed, { saleId: 'a' })).rejects.toStrictEqual(
      coded('TRANSACTION_CLOSED'),
    )
  })

  test('refuses the event of another plugin', async () => {
    const billsApi = contract('bills', 1)
    const BillSent = billsApi.event('BillSent', { data: text, type: 'bill.sent', version: 1 })

    await expect(
      inTransaction(async (tx) => {
        await tx.publish(BillSent, 'a')
      }),
    ).rejects.toStrictEqual(coded('EVENT_NOT_OWNED'))
  })
})

describe('a composition that publishes', () => {
  it('needs a database', () => {
    expect(() => createBilling({ plugins: [sales()] })).toThrow(coded('DATABASE_MISSING'))
  })

  it('needs contracts that can describe themselves', () => {
    const api = contract('opaque', 1)
    const mute = {
      '~standard': {
        ...text['~standard'],
        jsonSchema: {
          input: () => {
            throw new Error('not representable')
          },
          output: () => {
            throw new Error('not representable')
          },
        },
      },
    }
    const Muted = api.event('Muted', { data: mute, type: 'muted', version: 1 })
    const opaque = definePlugin(api.define([Muted]), {})

    expect(() => createBilling({ database: noDatabase, plugins: [opaque] })).toThrow(
      coded('SCHEMA_UNDOCUMENTABLE'),
    )
  })

  it('refuses at compile time a schema that only validates', () => {
    const validates = { '~standard': { validate: text['~standard'].validate, vendor: 'x' } }
    const author = () => {
      const api = contract('opaque', 1)
      // @ts-expect-error no JSON Schema
      api.command('run', { input: validates, output: text })
    }

    expect(author).toBeTypeOf('function')
    expect(schema).toBeTypeOf('function')
  })

  it('lets the application rename the event tables', () => {
    const file = drizzleSchema(
      { plugins: [sales()], schema: { billing_events: { modelName: 'journal' } } },
      { provider: 'pg' },
    )

    expect(file).toContain('export const journal = pgTable(')
  })

  it('refuses to add fields to an event table', () => {
    const asked = { billing_events: { additionalFields: { tenant: { type: 'string' } } } } as const

    expect(() =>
      createBilling({ database: noDatabase, plugins: [sales()], schema: asked }),
    ).toThrow(coded('RENAME_UNKNOWN'))
  })
})
