import { afterAll, beforeAll, beforeEach, describe, expect, it, it as test } from 'vitest'
import type { Fields } from '../src/core/database/table.js'
import type { CompositionCode, Context, Plugin } from '../src/core/index.js'
import {
  contract,
  createBilling,
  definePlugin,
  field,
  isUniqueViolation,
} from '../src/core/index.js'
import { createOrder, hostFields, orders } from './additions-fixtures.js'
import { receiptLinesTable, receipts, receiptsTable } from './constraints-fixtures.js'
import type { TestDatabase } from './database-fixtures.js'
import { databases } from './database-fixtures.js'

type Identified = Readonly<{ id: ReturnType<typeof field.id> }>
type Scenario = (ctx: Context<typeof createOrder>, orderId: string) => Promise<void>

const notUnique = (error: unknown): boolean => !isUniqueViolation(error)

describe.each(databases)('constraints with $name', ({ open }) => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await open()
  }, 30_000)
  beforeEach(async () => {
    await database.exec(
      'delete from shop_receipt_lines; delete from shop_receipts; delete from shop_orders;',
    )
  })
  afterAll(async () => {
    await database.close()
  })

  /** Une commande du plugin, avec une commande de boutique déjà passée. */
  const run = async (scenario: Scenario) => {
    const billing = createBilling({
      database: database.adapter,
      plugins: [
        orders(hostFields),
        receipts(async (ctx) => {
          const order = await ctx.use(createOrder)({ reference: 'A' })
          await scenario(ctx, order.id)
        }),
      ],
    })
    await billing.receipts.run('go')
  }

  const receipt = async (
    ctx: Context<typeof createOrder>,
    values: { number: string; orderId: string; previousId?: string },
  ) => await ctx.transaction((tx) => tx.create(receiptsTable, values))

  test('refuses a second row with the same unique value', async () => {
    await expect(
      run(async (ctx, orderId) => {
        await receipt(ctx, { number: 'R-1', orderId })
        await receipt(ctx, { number: 'R-1', orderId })
      }),
    ).rejects.toSatisfy(isUniqueViolation)
    await expect(database.rows('shop_receipts')).resolves.toHaveLength(1)
  })

  test('refuses a second row with the same values in a unique index', async () => {
    await expect(
      run(async (ctx, orderId) => {
        const { id } = await receipt(ctx, { number: 'R-1', orderId })
        await ctx.transaction((tx) => tx.create(receiptLinesTable, { position: 1, receiptId: id }))
        await ctx.transaction((tx) => tx.create(receiptLinesTable, { position: 1, receiptId: id }))
      }),
    ).rejects.toSatisfy(isUniqueViolation)
  })

  test('refuses a link to a row that does not exist', async () => {
    await expect(
      run(async (ctx) => {
        await receipt(ctx, { number: 'R-1', orderId: 'unknown' })
      }),
    ).rejects.toSatisfy(notUnique)
    await expect(database.rows('shop_receipts')).resolves.toStrictEqual([])
  })

  test('removes the linked rows by default', async () => {
    await run(async (ctx, orderId) => {
      const { id } = await receipt(ctx, { number: 'R-1', orderId })
      await ctx.transaction(async (tx) => {
        await tx.create(receiptLinesTable, { position: 1, receiptId: id })
        await tx.deleteMany(receiptsTable, { id })
      })
    })

    await expect(database.rows('shop_receipt_lines')).resolves.toStrictEqual([])
  })

  test('empties a link declared to be emptied', async () => {
    const seen: unknown[] = []

    await run(async (ctx, orderId) => {
      const first = await receipt(ctx, { number: 'R-1', orderId })
      const next = await receipt(ctx, { number: 'R-2', orderId, previousId: first.id })
      await ctx.transaction((tx) => tx.deleteMany(receiptsTable, { id: first.id }))
      seen.push(await ctx.db.find(receiptsTable, { id: next.id }))
    })

    expect(seen).toMatchObject([{ number: 'R-2', previousId: null }])
  })

  test('keeps a row that a restricted link points to', async () => {
    await run(async (ctx, orderId) => {
      await receipt(ctx, { number: 'R-1', orderId })
    })

    await expect(database.exec('delete from shop_orders')).rejects.toThrow()
    await expect(database.rows('shop_orders')).resolves.toHaveLength(1)
  })
})

describe('a composition with constraints', () => {
  const refusal = (code: CompositionCode) => expect.objectContaining({ code })

  const compose =
    (...plugins: Plugin[]) =>
    () =>
      Reflect.apply(createBilling, undefined, [{ plugins }])

  const notes = (
    fields: Fields,
    indexes: readonly { fields: [string]; unique?: boolean }[] = [],
    requires = true,
  ) => {
    const api = contract('notes', 1)
    return definePlugin(api.define([]), {
      requires: requires ? [createOrder] : [],
      tables: [
        api.table<'notes', Fields & Identified>(
          'notes',
          { ...fields, id: field.id() },
          { indexes },
        ),
      ],
    })
  }

  const linked = (model: string, target = 'id') =>
    field.string({ references: { field: target, model } })

  it.each([
    ['a link to a table nobody composes', 'TABLE_MISSING', { orderId: linked('nowhere') }],
    [
      'a link to a field that is not unique',
      'REFERENCE_INVALID',
      {
        orderId: linked('shop_orders', 'reference'),
      },
    ],
    [
      'a link to a field that does not exist',
      'REFERENCE_INVALID',
      {
        orderId: linked('shop_orders', 'unknown'),
      },
    ],
    [
      'a link between two types',
      'REFERENCE_INVALID',
      {
        orderId: field.integer({ references: { field: 'id', model: 'shop_orders' } }),
      },
    ],
    [
      'emptying a required link',
      'REFERENCE_INVALID',
      {
        orderId: field.string({
          references: { field: 'id', model: 'shop_orders', onDelete: 'set null' },
        }),
      },
    ],
  ] satisfies [string, CompositionCode, Fields][])('refuses %s', (_case, code, fields) => {
    expect(compose(orders(), notes(fields))).toThrow(refusal(code))
  })

  it('refuses a link to a plugin that is not required', () => {
    expect(compose(orders(), notes({ orderId: linked('shop_orders') }, [], false))).toThrow(
      refusal('DEPENDENCY_UNDECLARED'),
    )
  })

  it('refuses an index on a field the table does not have', () => {
    expect(compose(orders(), notes({}, [{ fields: ['unknown'] }]))).toThrow(
      refusal('INDEX_INVALID'),
    )
  })

  it('refuses a unique index on an optional field', () => {
    const optional = { title: field.string().optional() }

    expect(compose(orders(), notes(optional, [{ fields: ['title'], unique: true }]))).toThrow(
      refusal('INDEX_INVALID'),
    )
  })

  it('checks index and link options at compile time', () => {
    // Jamais appelée : `tsc` seul la lit.
    const author = () => {
      const api = contract('notes', 1)
      api.table(
        'notes',
        { id: field.id() },
        {
          // @ts-expect-error not a field of the table
          indexes: [{ fields: ['title'] }],
        },
      )
      // @ts-expect-error not an action
      field.string({ references: { field: 'id', model: 'notes', onDelete: 'ignore' } })
    }

    expect(author).toBeTypeOf('function')
  })
})
