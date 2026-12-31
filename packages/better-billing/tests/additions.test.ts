import { afterAll, beforeAll, beforeEach, describe, expect, it, it as test } from 'vitest'
import type { CompositionCode, Context, DatabaseCode, Plugin } from '../src/core/index.js'
import {
  CompositionError,
  contract,
  createBilling,
  definePlugin,
  field,
  ValidationError,
} from '../src/core/index.js'
import {
  createOrder,
  hostFields,
  orderChannel,
  orders,
  ordersTable,
  pos,
} from './additions-fixtures.js'
import type { TestDatabase } from './database-fixtures.js'
import { databases } from './database-fixtures.js'
import { schema, text } from './fixtures.js'

const refusedBy = (code: DatabaseCode) => ({ code, name: 'DatabaseError' })

describe.each(databases)('added fields with $name', ({ open }) => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await open()
  }, 30_000)
  beforeEach(async () => {
    await database.exec('delete from shop_orders')
  })
  afterAll(async () => {
    await database.close()
  })

  const composed = (scenario?: Parameters<typeof pos>[0]) =>
    createBilling({ database: database.adapter, plugins: [orders(hostFields), pos(scenario)] })

  const run = async (scenario: Parameters<typeof pos>[0]) => {
    await composed(scenario).pos.run('go')
  }

  test('writes them with the row and returns those meant to be seen', async () => {
    const billing = composed()

    const created = await billing.orders.create({
      channel: 'shop',
      internalRef: 'ref-1',
      reference: 'A',
      terminal: 'till-1',
    })

    expect(created).toStrictEqual({
      channel: 'shop',
      id: created.id,
      internalRef: 'ref-1',
      reference: 'A',
      source: 'app',
      stamp: 'generated',
    })
    await expect(database.rows('shop_orders')).resolves.toStrictEqual([
      {
        channel: 'shop',
        id: created.id,
        internal_ref: 'ref-1',
        reference: 'A',
        source: 'app',
        stamp: 'generated',
        terminal: 'till-1',
      },
    ])
  })

  test('fills what the caller does not give', async () => {
    const billing = composed()

    const created = await billing.orders.create({ reference: 'B' })

    expect(created).toMatchObject({ channel: 'web', internalRef: null, source: 'app' })
  })

  test('returns them from queries too', async () => {
    const billing = composed()
    const { id } = await billing.orders.create({ channel: 'shop', reference: 'C' })

    await expect(billing.orders.get(id)).resolves.toMatchObject({ channel: 'shop', id })
    await expect(billing.orders.list('C')).resolves.toMatchObject([{ channel: 'shop', id }])
    await expect(billing.orders.get('unknown')).resolves.toBeNull()
  })

  test('writes them on every row created at once', async () => {
    const api = contract('orders', 1)
    const referenced = schema(
      (value): value is { readonly reference: string } =>
        typeof value === 'object' && value !== null && 'reference' in value,
    )
    const createPair = api.command('pair', { input: referenced, output: text, writes: ordersTable })
    const pair = definePlugin(api.define([createPair]), {
      commands: {
        pair: {
          handler: async (ctx, { reference }) => {
            await ctx.transaction((tx) =>
              tx.createMany(ordersTable, [{ reference }, { reference }]),
            )
            return reference
          },
        },
      },
      schema: hostFields,
      tables: [ordersTable],
    })
    const billing = createBilling({ database: database.adapter, plugins: [pair] })

    await billing.orders.pair({ reference: 'E' })

    await expect(database.rows('shop_orders')).resolves.toMatchObject([
      { reference: 'E', source: 'app', stamp: 'generated' },
      { reference: 'E', source: 'app', stamp: 'generated' },
    ])
  })

  test('refuses a field the caller may not set, and writes nothing', async () => {
    const billing = composed()
    const forged: { reference: string } = { reference: 'D', ...{ source: 'import' } }

    await expect(billing.orders.create(forged)).rejects.toThrow(ValidationError)
    await expect(database.rows('shop_orders')).resolves.toStrictEqual([])
  })

  test('refuses a value the field does not accept, and writes nothing', async () => {
    const billing = composed()
    const wrong: { reference: string } = { reference: 'E', ...{ channel: 'phone' } }

    await expect(billing.orders.create(wrong)).rejects.toThrow(ValidationError)
    await expect(database.rows('shop_orders')).resolves.toStrictEqual([])
  })

  test('lets a plugin change its own fields and see nothing else', async () => {
    const { id } = await composed().orders.create({ reference: 'F', terminal: 'till-2' })
    const seen: unknown[] = []

    await run(async (ctx) => {
      await ctx.transaction((tx) =>
        tx.updateMany(orderChannel, { set: { channel: 'shop' }, where: { id } }),
      )
      seen.push(await ctx.db.find(orderChannel, { id }))
    })

    expect(seen).toStrictEqual([{ channel: 'shop', id, terminal: 'till-2' }])
  })

  test('keeps a plugin to the fields it declared', async () => {
    await expect(
      run(async (ctx) => {
        await Reflect.apply(ctx.db.find, undefined, [orderChannel, { reference: 'A' }])
      }),
    ).rejects.toMatchObject(refusedBy('FIELD_UNDECLARED'))
  })

  test('does not let a plugin create or delete the row it extends', async () => {
    const forced = async (ctx: Context<typeof createOrder>) => {
      await ctx.transaction(async (tx) => {
        await Reflect.apply(tx.deleteMany, undefined, [orderChannel, { channel: 'web' }])
      })
    }

    await expect(run(forced)).rejects.toMatchObject(refusedBy('TABLE_NOT_OWNED'))
  })
})

describe('the types of added fields', () => {
  it('are checked at compile time', () => {
    // Jamais appelée : `tsc` seul la lit.
    const callers = async () => {
      const billing = createBilling({ plugins: [orders(hostFields), pos()] })
      const created = await billing.orders.create({ channel: 'shop', reference: 'A' })
      const source: 'app' | 'import' = created.source
      const channel: 'web' | 'shop' = created.channel
      // @ts-expect-error terminal is never returned
      const terminal: unknown = created.terminal
      // @ts-expect-error source is not an input
      await billing.orders.create({ reference: 'A', source: 'app' })
      // @ts-expect-error not a channel
      await billing.orders.create({ channel: 'phone', reference: 'A' })
      return [source, channel, terminal]
    }
    const author = async (ctx: Context<typeof createOrder>) => {
      // @ts-expect-error reference belongs to orders
      await ctx.db.find(orderChannel, { reference: 'A' })
      await ctx.transaction(async (tx) => {
        // @ts-expect-error a plugin does not create the row it extends
        await tx.create(orderChannel, { channel: 'web' })
      })
    }

    expect([callers, author]).toHaveLength(2)
  })
})

describe('a composition with added fields', () => {
  const refusal = (code: CompositionCode) => expect.objectContaining({ code })
  const compose =
    (...plugins: Plugin[]) =>
    () =>
      Reflect.apply(createBilling, undefined, [{ plugins }])

  const extending = (
    id: string,
    fields: Parameters<ReturnType<typeof contract>['extend']>[1],
    required = true,
  ) => {
    const api = contract(id, 1)
    return definePlugin(api.define([]), {
      requires: required ? [createOrder] : [],
      tables: [api.extend(ordersTable, fields)],
    })
  }

  it('refuses the same field added twice', () => {
    expect(
      compose(orders(), pos(), extending('shop', { channel: field.string().optional() })),
    ).toThrow(refusal('COLUMN_DUPLICATE'))
  })

  it('refuses a field of the application that takes a column', () => {
    const taken = {
      shop_orders: { additionalFields: { reference: { required: false, type: 'string' } } },
    } as const

    expect(compose(orders(taken))).toThrow(refusal('COLUMN_DUPLICATE'))
  })

  it('refuses a plugin that does not require the owner', () => {
    expect(
      compose(orders(), extending('shop', { till: field.string().optional() }, false)),
    ).toThrow(refusal('DEPENDENCY_UNDECLARED'))
  })

  it('refuses a required field nothing can fill', () => {
    const hidden = {
      shop_orders: { additionalFields: { owner: { input: false, type: 'string' } } },
    } as const

    expect(compose(orders(hidden))).toThrow(refusal('FIELD_UNFILLABLE'))
  })

  it('refuses a required field when no operation writes the table', () => {
    const api = contract('notes', 1)
    const table = api.table('notes', { id: field.id() })
    const plugin = definePlugin(api.define([api.command('add', { input: text, output: text })]), {
      commands: { add: { handler: (_ctx, value) => value } },
      schema: { notes: { additionalFields: { author: { type: 'string' } } } },
      tables: [table],
    })

    expect(compose(plugin)).toThrow(CompositionError)
  })
})
