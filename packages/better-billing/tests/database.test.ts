import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { CompositionCode, Context, DatabaseCode, SchemaOptions } from '../src/core/index.js'
import { contract, createBilling, definePlugin, field } from '../src/core/index.js'
import type { TestDatabase } from './database-fixtures.js'
import {
  createPayment,
  databases,
  inLedger,
  lines,
  payments,
  paymentsTable,
  provider,
} from './database-fixtures.js'
import { text } from './fixtures.js'

describe.each(databases)('with $name', ({ open }) => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await open()
  }, 30_000)
  beforeEach(async () => {
    await database.exec(
      'delete from billing_payments; delete from transactions; delete from ledger_lines;',
    )
  })
  afterAll(async () => {
    await database.close()
  })

  const manual = (seen: unknown[] = []) =>
    provider.fill('manual', {
      collect: async () => {
        seen.push(...(await database.rows('billing_payments')))
        return 'ok'
      },
    })

  const refusal = (code: CompositionCode) => expect.objectContaining({ code })
  const refusedBy = (code: DatabaseCode) => ({ code, name: 'DatabaseError' })

  const pending = { amountMinor: '300', orderId: 'order-1', status: 'pending' } as const

  describe('a payment', () => {
    it('is saved before the provider is called, then confirmed', async () => {
      const seen: unknown[] = []
      const billing = createBilling({
        database: database.adapter,
        plugins: [payments({ providers: [manual(seen)] })],
      })

      const id = await billing.payments.create(300)

      expect(seen).toMatchObject([{ id, status: 'pending' }])
      await expect(billing.payments.status(id)).resolves.toBe('confirmed')
    })

    it('can run twice at the same time', async () => {
      const billing = createBilling({
        database: database.adapter,
        plugins: [payments({ providers: [manual()] })],
      })

      const ids = await Promise.all([billing.payments.create(1), billing.payments.create(2)])

      await expect(Promise.all(ids.map((id) => billing.payments.status(id)))).resolves.toEqual([
        'confirmed',
        'confirmed',
      ])
    })

    it('can live in an existing table with its own names', async () => {
      const billing = createBilling({
        database: database.adapter,
        plugins: [
          payments({
            providers: [manual()],
            schema: {
              billing_payments: {
                fields: { orderId: 'orderRef' },
                modelName: database.existing,
              },
            },
          }),
        ],
      })

      const id = await billing.payments.create(300)

      expect(await database.rows('transactions')).toEqual([
        {
          amount: '300',
          id,
          internal_note: null,
          note: null,
          order_ref: 'order-1',
          status: 'confirmed',
        },
      ])
      expect(await database.rows('billing_payments')).toEqual([])
    })
  })

  describe('the database of a plugin', () => {
    it('takes identifiers from the application when it gives a function', async () => {
      const billing = createBilling({
        advanced: { database: { generateId: ({ model }) => `${model}-mine` } },
        database: database.adapter,
        plugins: [payments({ providers: [manual()] })],
      })

      await expect(billing.payments.create(300)).resolves.toBe('billing_payments-mine')
    })

    it('creates, finds, lists, counts, updates under condition and deletes', async () => {
      await inLedger(database.adapter, async (ctx) => {
        const line = await ctx.transaction((tx) => tx.create(lines, { orderId: 'a' }))
        expect(line).toEqual({
          id: expect.any(String),
          note: null,
          orderId: 'a',
          quantity: null,
          urgent: null,
        })
        await ctx.transaction((tx) => tx.create(lines, { note: 'x', orderId: 'b' }))

        await expect(ctx.db.find(lines, { id: line.id })).resolves.toEqual(line)
        await expect(ctx.db.find(lines, { note: null })).resolves.toEqual(line)
        await expect(ctx.db.find(lines, { id: 'nope' })).resolves.toBeNull()
        await expect(ctx.db.count(lines)).resolves.toBe(2)
        await expect(ctx.db.list(lines, { limit: 1 })).resolves.toHaveLength(1)
        await expect(ctx.db.list(lines, { limit: 0 })).rejects.toMatchObject(
          refusedBy('LIMIT_INVALID'),
        )

        const move = () =>
          ctx.transaction((tx) =>
            tx.updateMany(lines, { set: { orderId: 'c' }, where: { orderId: 'a' } }),
          )
        await expect(move()).resolves.toBe(1)
        await expect(move()).resolves.toBe(0)
        await expect(ctx.transaction((tx) => tx.deleteMany(lines, { orderId: 'c' }))).resolves.toBe(
          1,
        )
        await expect(ctx.db.count(lines)).resolves.toBe(1)
      })
    })

    it('keeps a long text whole', async () => {
      const note = 'é'.repeat(5000)

      await inLedger(database.adapter, async (ctx) => {
        const line = await ctx.transaction((tx) => tx.create(lines, { note, orderId: 'long' }))
        await expect(ctx.db.find(lines, { id: line.id })).resolves.toMatchObject({ note })
      })
    })

    it('keeps integers and booleans', async () => {
      await inLedger(database.adapter, async (ctx) => {
        const values = { orderId: 'typed', quantity: 3, urgent: false }
        const line = await ctx.transaction((tx) => tx.create(lines, values))
        await expect(ctx.db.find(lines, { id: line.id })).resolves.toMatchObject(values)
        await expect(ctx.db.count(lines, { quantity: 3, urgent: false })).resolves.toBe(1)
      })
    })

    it('creates many rows at once, in the order received', async () => {
      const created: unknown[] = []
      const orders = Array.from({ length: 1200 }, (_, index) => `order-${index}`)

      await inLedger(database.adapter, async (ctx) => {
        const rows = await ctx.transaction((tx) =>
          tx.createMany(
            lines,
            orders.map((orderId) => ({ orderId })),
          ),
        )
        created.push(...rows)
      })

      expect(created).toMatchObject(orders.map((orderId) => ({ orderId })))
      await expect(database.rows('transactions')).resolves.toHaveLength(0)
    })

    it('rolls back every row when the transaction fails', async () => {
      await inLedger(database.adapter, async (ctx) => {
        const before = await ctx.db.count(lines)
        await expect(
          ctx.transaction(async (tx) => {
            await tx.createMany(lines, [{ orderId: 'lost-1' }, { orderId: 'lost-2' }])
            throw new Error('boom')
          }),
        ).rejects.toThrow('boom')
        await expect(ctx.db.count(lines)).resolves.toBe(before)
      })
    })

    it('refuses a row with an undeclared field, and writes none', async () => {
      await inLedger(database.adapter, async (ctx) => {
        const before = await ctx.db.count(lines)
        const rows = [{ orderId: 'kept' }, { orderId: 'refused', secret: 'x' }]
        await expect(ctx.transaction((tx) => tx.createMany(lines, rows))).rejects.toMatchObject(
          refusedBy('FIELD_UNDECLARED'),
        )
        await expect(ctx.db.count(lines)).resolves.toBe(before)
      })
    })

    it('creates nothing from an empty list', async () => {
      let created: unknown
      await inLedger(database.adapter, async (ctx) => {
        created = await ctx.transaction((tx) => tx.createMany(lines, []))
      })

      expect(created).toEqual([])
    })

    it('writes nothing when a transaction fails', async () => {
      await inLedger(database.adapter, async (ctx) => {
        const before = await ctx.db.count(lines)
        await expect(
          ctx.transaction(async (tx) => {
            await tx.create(lines, { orderId: 'lost' })
            throw new Error('boom')
          }),
        ).rejects.toThrow('boom')
        await expect(ctx.db.count(lines)).resolves.toBe(before)
      })
    })
  })

  describe('an atomic command', () => {
    const api = contract('tally', 1)
    const tallied = api.table('billing_payments', {
      amountMinor: field.string(),
      id: field.id(),
      note: field.string().optional(),
      orderId: field.string(),
      status: field.enum(['pending', 'confirmed', 'failed']),
    })
    const accepted = z.string().refine((answer) => answer !== 'refused')
    const add = api.command('add', { atomic: true, input: z.string(), output: accepted })

    const tally = (handler: (ctx: Context, answer: string) => Promise<string>) =>
      createBilling({
        database: database.adapter,
        plugins: [
          definePlugin(api.define([add]), { commands: { add: { handler } }, tables: [tallied] }),
        ],
      })

    const written = () => database.rows('billing_payments')

    const twice = async (ctx: Context, answer: string) => {
      await ctx.transaction((tx) => tx.create(tallied, pending))
      await ctx.transaction((tx) => tx.create(tallied, pending))
      return answer
    }

    it('writes nothing when its output is refused', async () => {
      await expect(tally(twice).tally.add('refused')).rejects.toMatchObject({
        code: 'OUTPUT_INVALID',
      })
      await expect(written()).resolves.toHaveLength(0)
    })

    it('writes everything when its output is accepted', async () => {
      await expect(tally(twice).tally.add('ok')).resolves.toBe('ok')
      await expect(written()).resolves.toHaveLength(2)
    })

    it('stays undone when the handler catches a failed block', async () => {
      const billing = tally(async (ctx, answer) => {
        await ctx.transaction((tx) => tx.create(tallied, pending))
        await ctx.transaction(() => Promise.reject(new Error('boom'))).catch(() => 'swallowed')
        return answer
      })

      await expect(billing.tally.add('ok')).rejects.toThrow('boom')
      await expect(written()).resolves.toHaveLength(0)
    })

    it('reads with ctx.db before it writes, not after', async () => {
      const billing = tally(async (ctx, answer) => {
        await ctx.db.count(tallied)
        await ctx.transaction((tx) => tx.create(tallied, pending))
        await ctx.db.count(tallied)
        return answer
      })

      await expect(billing.tally.add('ok')).rejects.toMatchObject(refusedBy('DB_IN_TRANSACTION'))
      await expect(written()).resolves.toHaveLength(0)
    })
  })

  describe('what is refused while running', () => {
    it('refuses a table the plugin did not declare', async () => {
      await inLedger(database.adapter, async (ctx) => {
        await expect(ctx.db.count(paymentsTable)).rejects.toMatchObject(
          refusedBy('TABLE_UNDECLARED'),
        )
        await expect(
          ctx.transaction((tx) => tx.create(paymentsTable, pending)),
        ).rejects.toMatchObject(refusedBy('TABLE_UNDECLARED'))
      })
    })

    it('refuses a condition that would match every row', async () => {
      await inLedger(database.adapter, async (ctx) => {
        await ctx.transaction((tx) => tx.create(lines, { orderId: 'kept' }))
        const nothing: { id?: string } = {}
        await expect(ctx.transaction((tx) => tx.deleteMany(lines, nothing))).rejects.toMatchObject(
          refusedBy('WHERE_EMPTY'),
        )
        await expect(
          ctx.transaction((tx) => tx.updateMany(lines, { set: { orderId: 'x' }, where: nothing })),
        ).rejects.toMatchObject(refusedBy('WHERE_EMPTY'))
        await expect(ctx.db.count(lines, { orderId: 'kept' })).resolves.toBeGreaterThan(0)
      })
    })

    it('refuses to reach around an open transaction', async () => {
      await inLedger(database.adapter, async (ctx) => {
        await expect(ctx.transaction(() => ctx.use(createPayment)(1))).rejects.toMatchObject(
          refusedBy('CALL_IN_TRANSACTION'),
        )
        await expect(ctx.transaction(() => ctx.db.count(lines))).rejects.toMatchObject(
          refusedBy('DB_IN_TRANSACTION'),
        )
        await expect(
          ctx.transaction(() => ctx.transaction(() => Promise.resolve(1))),
        ).rejects.toMatchObject(refusedBy('TRANSACTION_OPEN'))
      })
    })
  })

  describe('what is refused at startup', () => {
    const compose = (schema?: SchemaOptions) => () =>
      createBilling({ database: database.adapter, plugins: [payments({ schema })] })

    it('needs a database as soon as a plugin has tables', () => {
      expect(() => createBilling({ plugins: [payments({})] })).toThrow(refusal('DATABASE_MISSING'))
    })

    it('refuses unknown renames and a column used twice', () => {
      expect(compose({ nope: { modelName: 'x' } })).toThrow(refusal('RENAME_UNKNOWN'))
      expect(compose({ billing_payments: { fields: { nope: 'x' } } })).toThrow(
        refusal('RENAME_UNKNOWN'),
      )
      expect(compose({ billing_payments: { fields: { note: 'orderId' } } })).toThrow(
        refusal('COLUMN_DUPLICATE'),
      )
    })

    it('lists every difference of a schema at once', () => {
      const required = `; ${database.existing}.orderRef is required and never written`

      expect(compose({ billing_payments: { modelName: database.existing } })).toThrow(
        `SCHEMA_MISMATCH: ${database.existing} has no orderId${database.knowsRequired ? required : ''}`,
      )
      const api = contract('pair', 1)
      const pair = definePlugin(api.define([]), {
        tables: [api.table('first', { id: field.id() }), api.table('second', { id: field.id() })],
      })
      expect(() => createBilling({ database: database.adapter, plugins: [pair] })).toThrow(
        'SCHEMA_MISMATCH: no table first; no table second',
      )
    })

    it('can be told not to check the schema', () => {
      expect(() =>
        createBilling({
          advanced: { database: { validateSchema: false } },
          database: database.adapter,
          plugins: [payments({ schema: { billing_payments: { modelName: 'absent' } } })],
        }),
      ).not.toThrow()
    })

    it('leaves alone a table its plugin keeps out of migrations', () => {
      const api = contract('external', 1)
      const outside = api.table('outside', { id: field.id() }, { disableMigration: true })
      const plugin = definePlugin(api.define([]), { tables: [outside] })

      expect(() => createBilling({ database: database.adapter, plugins: [plugin] })).not.toThrow()
    })

    it('refuses a schema that misses a table or a column', () => {
      expect(compose({ billing_payments: { modelName: 'absent' } })).toThrow(
        refusal('SCHEMA_MISMATCH'),
      )
      expect(compose({ billing_payments: { modelName: database.existing } })).toThrow(
        `SCHEMA_MISMATCH: ${database.existing} has no orderId`,
      )
    })

    it('refuses a table declared by another plugin than its owner', () => {
      const thief = definePlugin(contract('thief', 1).define([]), { tables: [paymentsTable] })
      expect(() => createBilling({ database: database.adapter, plugins: [thief] })).toThrow(
        refusal('TABLE_NOT_OWNED'),
      )
    })

    it('refuses two tables with one name', () => {
      const plugin = (id: string, name: string) => {
        const api = contract(id, 1)
        return definePlugin(api.define([]), {
          tables: [api.table(name, { id: field.id() })],
        })
      }
      expect(() =>
        createBilling({
          database: database.adapter,
          plugins: [plugin('one', 'billing_payments'), plugin('two', 'billing_payments')],
        }),
      ).toThrow(refusal('TABLE_DUPLICATE'))
    })
  })
})

describe('types', () => {
  it('refuse writes outside a transaction, and transactions in a query', () => {
    const api = contract('strict', 1)
    const strictLines = api.table('strict_lines', { id: field.id(), status: field.enum(['open']) })
    const read = api.query('read', { input: text, output: text })
    const write = api.command('write', { input: text, output: text })
    const strict = definePlugin(api.define([read, write]), {
      commands: {
        write: {
          handler: async (ctx, value) => {
            // @ts-expect-error writes go through a transaction
            await ctx.db.create(strictLines, { status: 'open' })
            // @ts-expect-error status is missing
            await ctx.transaction((tx) => tx.create(strictLines, {}))
            // @ts-expect-error not a status
            await ctx.db.find(strictLines, { status: 'closed' })
            return value
          },
        },
      },
      queries: {
        read: {
          handler: async (ctx, value) => {
            // @ts-expect-error a query does not write
            await ctx.transaction(() => Promise.resolve(1))
            return value
          },
        },
      },
      tables: [strictLines],
    })
    expect(strict.tables).toHaveLength(1)
  })
})
