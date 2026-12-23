import { afterAll, beforeAll, beforeEach, describe, expect, it as test } from 'vitest'
import { z } from 'zod'
import type { Context, DatabaseCode, DbReader, Where } from '../src/core/index.js'
import { contract, createBilling, definePlugin, field } from '../src/core/index.js'
import type { TestDatabase } from './database-fixtures.js'
import { databases } from './database-fixtures.js'

const api = contract('lists', 1)

/** La table physique `ledger_lines`, sous les noms de ce plugin. */
const offers = api.table('ledger_lines', {
  id: field.id(),
  note: field.string().optional(),
  orderId: field.string(),
  quantity: field.integer().optional(),
  urgent: field.boolean().optional(),
})

const run = api.command('run', { input: z.object({}), output: z.object({}) })
const page = api.query('page', {
  input: z.object({
    limit: z.number().int().min(1).max(100).default(100),
    offset: z.number().int().min(0).default(0),
    search: z.string().optional(),
  }),
  output: z.object({ names: z.array(z.string()), total: z.number() }),
})

const listsContract = api.define([run, page])

type Scenario = (ctx: Context) => Promise<void>

const lists = (scenario: Scenario) =>
  definePlugin(listsContract, {
    commands: {
      run: {
        handler: async (ctx) => {
          await scenario(ctx)
          return {}
        },
      },
    },
    queries: {
      page: {
        access: { action: 'lists.read', concerns: async () => [] },
        http: true,
        handler: async (ctx, { limit, offset, search }) => {
          const where = {
            ...(search && { orderId: { contains: search, mode: 'insensitive' as const } }),
          }
          const rows = await ctx.db.list(offers, {
            limit,
            offset,
            sortBy: { direction: 'asc', field: 'quantity' },
            where,
          })
          return { names: rows.map((row) => row.orderId), total: await ctx.db.count(offers, where) }
        },
      },
    },
    tables: [offers],
  })

const OFFERS = [
  { note: 'WEB-01', orderId: 'Hebergement web', quantity: 45_000, urgent: true },
  { note: 'MAI-01', orderId: 'Hebergement mail', quantity: 45_000, urgent: false },
  { note: 'LIC-01', orderId: 'Licence Pro', quantity: 120_000 },
  { note: 'LIC-02', orderId: 'Licence Equipe' },
] as const

type Offer = (typeof offers)['fields']

const refusedBy = (code: DatabaseCode) => ({ code, name: 'DatabaseError' })
const notes = (rows: readonly { readonly note: string | null }[]) =>
  rows.map((row) => row.note).sort()

describe.each(databases)('lists with $name', ({ open }) => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await open()
  }, 30_000)
  beforeEach(async () => {
    await database.exec('delete from ledger_lines')
  })
  afterAll(async () => {
    await database.close()
  })

  const compose = (scenario: Scenario) =>
    createBilling({
      authorize: () => true,
      database: database.adapter,
      plugins: [lists(scenario)],
    })

  /** Les quatre offres, puis le scénario. */
  const within = async (scenario: Scenario) => {
    await compose(async (ctx) => {
      await ctx.transaction(async (tx) => {
        await tx.createMany(offers, OFFERS)
      })
      await scenario(ctx)
    }).lists.run({})
  }

  test('compares, not only for equality', async () => {
    await within(async ({ db }) => {
      const kept = async (where: Where<Offer>) => notes(await db.list(offers, { limit: 10, where }))

      await expect(kept({ quantity: { gte: 45_000, lt: 100_000 } })).resolves.toEqual([
        'MAI-01',
        'WEB-01',
      ])
      await expect(kept({ quantity: { gt: 45_000 } })).resolves.toEqual(['LIC-01'])
      await expect(kept({ quantity: { lte: 45_000 } })).resolves.toEqual(['MAI-01', 'WEB-01'])
      await expect(kept({ quantity: { ne: 45_000 } })).resolves.toEqual(['LIC-01'])
      await expect(kept({ quantity: { not_in: [45_000] } })).resolves.toEqual(['LIC-01'])
      await expect(kept({ quantity: null })).resolves.toEqual(['LIC-02'])
      await expect(kept({ quantity: { eq: null } })).resolves.toEqual(['LIC-02'])
      await expect(kept({ quantity: { ne: null } })).resolves.toHaveLength(3)
      await expect(kept({ note: { in: ['WEB-01', 'LIC-02'] } })).resolves.toEqual([
        'LIC-02',
        'WEB-01',
      ])
      await expect(kept({ note: { not_in: ['WEB-01', 'LIC-02'] } })).resolves.toEqual([
        'LIC-01',
        'MAI-01',
      ])
      await expect(kept({ note: { in: [] } })).resolves.toEqual([])
      await expect(kept({ note: { not_in: [] } })).resolves.toHaveLength(4)
      await expect(kept({ urgent: { ne: true } })).resolves.toEqual(['MAI-01'])
    })
  })

  test('adds one level of OR to the other conditions, in list and count alike', async () => {
    await within(async ({ db }) => {
      const where = {
        OR: [
          { orderId: { contains: 'lic', mode: 'insensitive' as const } },
          { note: { starts_with: 'WEB' } },
        ],
        quantity: { ne: null },
      }

      expect(notes(await db.list(offers, { limit: 10, where }))).toEqual(['LIC-01', 'WEB-01'])
      await expect(db.count(offers, where)).resolves.toBe(2)
    })
  })

  test('takes the searched text as it is', async () => {
    await within(async (ctx) => {
      await ctx.transaction(async (tx) => {
        await tx.createMany(offers, [
          { note: 'percent', orderId: '100% sur' },
          { note: 'plain', orderId: '100 sur' },
          { note: 'under', orderId: 'a_b' },
          { note: 'letter', orderId: 'axb' },
          { note: 'slash', orderId: 'c\\d' },
        ])
      })
      const found = async (condition: Where<Offer>['orderId'] & object) =>
        notes(await ctx.db.list(offers, { limit: 20, where: { orderId: condition } }))

      await expect(found({ contains: '0% s' })).resolves.toEqual(['percent'])
      await expect(found({ contains: '_' })).resolves.toEqual(['under'])
      await expect(found({ contains: '\\' })).resolves.toEqual(['slash'])
      await expect(found({ starts_with: '100%' })).resolves.toEqual(['percent'])
      await expect(found({ ends_with: '_b' })).resolves.toEqual(['under'])
      await expect(found({ contains: 'A_B', mode: 'insensitive' })).resolves.toEqual(['under'])
      await expect(found({ eq: 'A_B', mode: 'insensitive' })).resolves.toEqual(['under'])
      await expect(found({ ne: 'A_B', mode: 'insensitive' })).resolves.not.toContain('under')
      await expect(found({ ne: 'A_B', mode: 'insensitive' })).resolves.toContain('letter')
      await expect(found({ not_in: ['A_B'], mode: 'insensitive' })).resolves.toContain('letter')
      await expect(found({ not_in: ['A_B'], mode: 'insensitive' })).resolves.not.toContain('under')
      await expect(found({ in: ['A_B'], mode: 'insensitive' })).resolves.toEqual(['under'])
      await expect(found({ in: ['C\\D'], mode: 'insensitive' })).resolves.toEqual(['slash'])
      await expect(found({ eq: 'C\\D', mode: 'insensitive' })).resolves.toEqual(['slash'])
      await expect(found({ eq: 'a_b' })).resolves.toEqual(['under'])
      await expect(found({ in: ['100% SUR'], mode: 'insensitive' })).resolves.toEqual(['percent'])
      await expect(found({ ends_with: 'WEB', mode: 'insensitive' })).resolves.toEqual(['WEB-01'])
    })
  })

  test('sorts on one field, empty values last both ways, ties by id', async () => {
    await within(async ({ db }) => {
      const sorted = async (direction: 'asc' | 'desc') =>
        await db.list(offers, { limit: 10, sortBy: { direction, field: 'quantity' } })

      const up = await sorted('asc')
      const down = await sorted('desc')

      expect(up.map((row) => row.quantity)).toEqual([45_000, 45_000, 120_000, null])
      expect(down.map((row) => row.quantity)).toEqual([120_000, 45_000, 45_000, null])
      const tied = up.slice(0, 2).map((row) => row.id)
      // L'ordre des identifiants est celui de la base : MySQL ignore les majuscules.
      const byId = await db.list(offers, { limit: 10 })
      expect(tied).toEqual(byId.map((row) => row.id).filter((id) => tied.includes(id)))
      expect(down.slice(1, 3).map((row) => row.id)).toEqual(tied)
    })
  })

  test('pages with limit and offset, ordered by id without a sort', async () => {
    await within(async ({ db }) => {
      const all = await db.list(offers, { limit: 10 })
      const first = await db.list(offers, { limit: 3, offset: 0 })
      const second = await db.list(offers, { limit: 3, offset: 3 })

      expect([...first, ...second]).toEqual(all)
      expect(second).toHaveLength(1)
      await expect(db.list(offers, { limit: 3, offset: 9 })).resolves.toEqual([])
    })
  })

  test('applies the same conditions to find, updateMany and deleteMany', async () => {
    await within(async (ctx) => {
      await expect(ctx.db.find(offers, { quantity: { gt: 100_000 } })).resolves.toMatchObject({
        note: 'LIC-01',
      })
      await ctx.transaction(async (tx) => {
        await expect(
          tx.updateMany(offers, { set: { urgent: true }, where: { quantity: { lt: 50_000 } } }),
        ).resolves.toBe(2)
        await expect(
          tx.deleteMany(offers, { OR: [{ note: 'LIC-01' }, { note: { ends_with: '02' } }] }),
        ).resolves.toBe(2)
      })
      await expect(ctx.db.count(offers)).resolves.toBe(2)
    })
  })

  test('refuses what it would not run the same way everywhere', async () => {
    await within(async (ctx) => {
      const list = async (query: object) =>
        await Reflect.apply(ctx.db.list, ctx.db, [offers, { limit: 10, ...query }])

      await expect(list({ limit: 0 })).rejects.toMatchObject(refusedBy('LIMIT_INVALID'))
      await expect(list({ offset: -1 })).rejects.toMatchObject(refusedBy('OFFSET_INVALID'))
      await expect(list({ offset: 1.5 })).rejects.toMatchObject(refusedBy('OFFSET_INVALID'))
      const refusesEach = async (code: DatabaseCode, filters: readonly object[]) => {
        await Promise.all(
          filters.map((where) => expect(list({ where })).rejects.toMatchObject(refusedBy(code))),
        )
      }
      await refusesEach('OPERATOR_INVALID', [
        { quantity: { contains: '4' } },
        { urgent: { gt: false } },
        { urgent: { in: [true] } },
        { orderId: { like: 'x' } },
        { orderId: { contains: 4 } },
        { orderId: { gt: null } },
        { orderId: { in: 'x' } },
        { quantity: { mode: 'insensitive', eq: 1 } },
      ])
      await refusesEach('WHERE_EMPTY', [
        { OR: [] },
        { OR: [{}] },
        { orderId: {} },
        { orderId: { mode: 'insensitive' } },
        { orderId: { eq: undefined } },
      ])
      await expect(list({ where: { OR: [{ price: 1 }] } })).rejects.toMatchObject(
        refusedBy('FIELD_UNDECLARED'),
      )
      await expect(list({ sortBy: { direction: 'asc', field: 'price' } })).rejects.toMatchObject(
        refusedBy('FIELD_UNDECLARED'),
      )
      await ctx.transaction(async (tx) => {
        await expect(tx.deleteMany(offers, { note: { not_in: [] } })).rejects.toMatchObject(
          refusedBy('WHERE_EMPTY'),
        )
        await expect(
          tx.updateMany(offers, { set: { urgent: true }, where: { note: { not_in: [] } } }),
        ).rejects.toMatchObject(refusedBy('WHERE_EMPTY'))
      })
      await expect(ctx.db.count(offers)).resolves.toBe(4)
    })
  })

  test('reads limit and offset written in an address', async () => {
    await within(async () => {
      const billing = compose(() => Promise.resolve())
      const url = 'https://app.test/api/billing/lists/page?search=HEB&limit=1&offset=1'

      const response = await billing.$handler(new Request(url), {
        caller: { id: 'awa', type: 'user' },
      })

      await expect(response.json()).resolves.toMatchObject({
        names: [expect.any(String)],
        total: 2,
      })
      // La borne est celle du schéma d'entrée du plugin.
      const tooMany = await billing.$handler(new Request(url.replace('limit=1', 'limit=101')), {
        caller: { id: 'awa', type: 'user' },
      })
      expect(tooMany.status).toBe(400)
    })
  })

  test('types the conditions by field', () => {
    const check = async (db: DbReader) => {
      // @ts-expect-error Un nombre ne « contient » rien.
      await db.list(offers, { limit: 1, where: { quantity: { contains: '4' } } })
      // @ts-expect-error Un booléen ne se compare pas.
      await db.list(offers, { limit: 1, where: { urgent: { gt: false } } })
      // @ts-expect-error Champ de tri inconnu.
      await db.list(offers, { limit: 1, sortBy: { direction: 'asc', field: 'price' } })
      // @ts-expect-error Un seul niveau de OU.
      await db.list(offers, { limit: 1, where: { OR: [{ OR: [{ note: 'a' }] }] } })
    }
    expect(check).toBeTypeOf('function')
  })
})
