import { afterAll, beforeAll, describe, expect, it as test } from 'vitest'
import { describeTables } from '../src/database/describe.js'
import type { Change, Context, DatabaseAdapter, DatabaseCode, NewRow } from '../src/index.js'
import { isUniqueViolation } from '../src/index.js'
import type { TestDatabase } from './database-fixtures.js'
import { databases, openShared } from './database-fixtures.js'
import { inRenewals, renewals, renewalsPlugin } from './types-fixtures.js'

const refusal = (code: DatabaseCode) => expect.objectContaining({ code })

/** La plus grande quantité qu'un nombre JavaScript garde sans l'arrondir. */
const LARGEST = 9_007_199_254_740_991

const acme = { id: 'c-1', type: 'customer' }
const globex = { id: 'c-2', type: 'organization' }

const renewal = <Over extends Partial<NewRow<typeof renewals.fields>> = Record<never, never>>(
  over?: Over,
) => ({
  amount: 1200,
  customer: acme,
  dueOn: '2027-01-15',
  ...(over as Over),
})

const empty = async (ctx: Context) => {
  await ctx.transaction(async (tx) => {
    await tx.deleteMany(renewals, { id: { ne: '' } })
  })
}

describe.each(databases)('the field types, with $name', ({ open }) => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await open()
  })

  afterAll(async () => {
    await database.close()
  })

  /** Chaque scénario part d'une table vide. */
  const run = async (scenario: (ctx: Context) => Promise<void>) => {
    await inRenewals(database.adapter, async (ctx) => {
      await empty(ctx)
      await scenario(ctx)
    })
  }

  test('gives back what was written, instants in UTC', async () => {
    await run(async (ctx) => {
      const created = await ctx.transaction((tx) =>
        tx.create(
          renewals,
          renewal({
            amount: LARGEST,
            details: { lines: ['hosting'], note: 'yearly' },
            issuedAt: '2026-12-23T11:30:00.123456+02:00',
            tags: ['vip', '100%'],
          }),
        ),
      )
      const written = {
        amount: LARGEST,
        credit: 0,
        customer: acme,
        details: { lines: ['hosting'], note: 'yearly' },
        dueOn: '2027-01-15',
        id: created.id,
        issuedAt: '2026-12-23T09:30:00.123Z',
        mandate: null,
        openedAt: '2026-01-01T00:00:00.000Z',
        paidAt: null,
        since: '2026-01-01',
        tags: ['vip', '100%'],
      }

      expect(created).toEqual(written)
      await expect(ctx.db.find(renewals, { id: created.id })).resolves.toEqual(written)
    })
  })

  test('fills the defaults and leaves the empty fields empty', async () => {
    await run(async (ctx) => {
      const before = new Date().toISOString()
      const created = await ctx.transaction((tx) => tx.create(renewals, renewal()))

      expect(created.issuedAt >= before).toBe(true)
      expect(created).toMatchObject({ details: null, mandate: null, paidAt: null, tags: [] })
      // Une valeur absente est une colonne vide, pas un texte JSON `null`.
      await expect(database.rows('shop_renewals', 'details is null')).resolves.toHaveLength(1)
    })
  })

  test('does not move an instant or a day when the process is not in UTC', async () => {
    const zone = process.env.TZ
    process.env.TZ = 'Asia/Kolkata'
    try {
      await run(async (ctx) => {
        const { id } = await ctx.transaction((tx) =>
          tx.create(renewals, renewal({ issuedAt: '2026-12-31T23:45:00Z', dueOn: '2027-01-01' })),
        )

        await expect(ctx.db.find(renewals, { id })).resolves.toMatchObject({
          dueOn: '2027-01-01',
          issuedAt: '2026-12-31T23:45:00.000Z',
        })
      })
    } finally {
      process.env.TZ = zone
    }
  })

  test('changes and empties each type', async () => {
    await run(async (ctx) => {
      const { id } = await ctx.transaction((tx) =>
        tx.create(renewals, renewal({ details: { lines: [] }, mandate: globex })),
      )

      await ctx.transaction((tx) =>
        tx.updateMany(renewals, {
          set: {
            amount: 2400,
            customer: globex,
            details: null,
            mandate: null,
            paidAt: '2027-01-02T10:00:00+01:00',
            tags: ['paid'],
          },
          where: { id },
        }),
      )

      await expect(ctx.db.find(renewals, { id })).resolves.toMatchObject({
        amount: 2400,
        customer: globex,
        details: null,
        mandate: null,
        paidAt: '2027-01-02T09:00:00.000Z',
        tags: ['paid'],
      })
    })
  })

  test('creates many rows at once', async () => {
    await run(async (ctx) => {
      const rows = await ctx.transaction((tx) =>
        tx.createMany(renewals, [renewal({ mandate: acme }), renewal({ customer: globex })]),
      )

      expect(rows.map(({ customer, mandate }) => [customer, mandate])).toEqual([
        [acme, acme],
        [globex, null],
      ])
    })
  })

  test.each([
    ['an instant without a time zone', { issuedAt: '2026-12-23T09:30:00' }],
    ['a day given as an instant', { dueOn: '2027-01-15T00:00:00Z' }],
    ['a day that does not exist', { dueOn: '2027-02-30' }],
    ['an integer too large to stay exact', { amount: LARGEST + 1 }],
    ['an integer with decimals', { amount: 1.5 }],
    ['a document its schema refuses', { details: { lines: [1] } }],
    ['a reference with an empty part', { customer: { id: '', type: 'customer' } }],
    ['a reference with a part missing', { customer: { id: 'c-1' } }],
  ])('refuses %s, and writes nothing', async (_name, wrong) => {
    const row = { ...renewal(), ...(wrong as Record<never, never>) }
    const set = wrong as Change<typeof renewals.fields>

    await run(async (ctx) => {
      await expect(ctx.transaction((tx) => tx.create(renewals, row))).rejects.toThrow(
        refusal('VALUE_INVALID'),
      )
      // Une mauvaise ligne : aucune des autres n'est écrite.
      await expect(
        ctx.transaction((tx) => tx.createMany(renewals, [renewal(), row])),
      ).rejects.toThrow(refusal('VALUE_INVALID'))
      await expect(
        ctx.transaction((tx) => tx.updateMany(renewals, { set, where: { id: 'none' } })),
      ).rejects.toThrow(refusal('VALUE_INVALID'))
      await expect(ctx.db.count(renewals)).resolves.toBe(0)
    })
  })

  test('refuses the same values in a condition', async () => {
    await run(async (ctx) => {
      await expect(ctx.db.count(renewals, { issuedAt: { gt: 'yesterday' } })).rejects.toThrow(
        refusal('VALUE_INVALID'),
      )
      await expect(ctx.db.count(renewals, { amount: { lt: LARGEST + 1 } })).rejects.toThrow(
        refusal('VALUE_INVALID'),
      )
      await expect(ctx.db.count(renewals, { customer: { id: 'c-1', type: '' } })).rejects.toThrow(
        refusal('VALUE_INVALID'),
      )
    })
  })

  test('refuses what a type cannot compare or sort', async () => {
    await run(async (ctx) => {
      const sorted = (field: 'customer' | 'details') =>
        ctx.db.list(renewals, { limit: 1, sortBy: { direction: 'asc', field: field as 'dueOn' } })

      await expect(sorted('customer')).rejects.toThrow(refusal('OPERATOR_INVALID'))
      await expect(sorted('details')).rejects.toThrow(refusal('OPERATOR_INVALID'))
      await expect(
        ctx.db.count(renewals, { dueOn: { contains: '2027' } as object }),
      ).rejects.toThrow(refusal('OPERATOR_INVALID'))
      await expect(
        ctx.db.count(renewals, { details: { eq: { lines: [] } } as object }),
      ).rejects.toThrow(refusal('OPERATOR_INVALID'))
    })
  })

  test('compares and sorts instants, days and large integers', async () => {
    await run(async (ctx) => {
      await ctx.transaction((tx) =>
        tx.createMany(renewals, [
          renewal({ amount: 3_000_000_000, dueOn: '2027-03-01', issuedAt: '2026-12-01T10:00:00Z' }),
          renewal({ amount: 10, dueOn: '2027-01-01', issuedAt: '2026-12-01T10:00:00.001Z' }),
          renewal({ amount: 200, dueOn: '2027-02-01', issuedAt: '2026-11-30T23:00:00Z' }),
        ]),
      )
      const amounts = async (
        query: Omit<Parameters<typeof ctx.db.list<typeof renewals.fields>>[1], 'limit'>,
      ) => (await ctx.db.list(renewals, { ...query, limit: 10 })).map(({ amount }) => amount)
      const ascending = (field: 'amount' | 'dueOn' | 'issuedAt') =>
        amounts({ sortBy: { direction: 'asc', field } })

      await expect(ascending('amount')).resolves.toEqual([10, 200, 3_000_000_000])
      await expect(ascending('dueOn')).resolves.toEqual([10, 200, 3_000_000_000])
      await expect(ascending('issuedAt')).resolves.toEqual([200, 3_000_000_000, 10])
      // Le même instant, écrit à une autre heure.
      await expect(
        amounts({ where: { issuedAt: { gt: '2026-12-01T11:00:00+01:00' } } }),
      ).resolves.toEqual([10])
      await expect(amounts({ where: { dueOn: { lte: '2027-01-31' } } })).resolves.toEqual([10])
      await expect(amounts({ where: { amount: { gt: 2_147_483_647 } } })).resolves.toEqual([
        3_000_000_000,
      ])
      await expect(
        ctx.db.count(renewals, { dueOn: { in: ['2027-01-01', '2027-02-01'] } }),
      ).resolves.toBe(2)
    })
  })

  test('filters a reference on both its parts', async () => {
    await run(async (ctx) => {
      await ctx.transaction((tx) =>
        tx.createMany(renewals, [
          renewal({ amount: 1, mandate: acme }),
          // Le même identifiant, un autre type : ce n'est pas le même objet.
          renewal({ amount: 2, customer: { id: 'c-1', type: 'organization' } }),
          renewal({ amount: 3, customer: globex, mandate: globex }),
        ]),
      )
      const amounts = async (where: object) =>
        (
          await ctx.db.list(renewals, {
            limit: 10,
            sortBy: { direction: 'asc', field: 'amount' },
            where,
          })
        ).map(({ amount }) => amount)

      await expect(amounts({ customer: acme })).resolves.toEqual([1])
      await expect(amounts({ customer: { eq: acme } })).resolves.toEqual([1])
      await expect(amounts({ customer: { ne: acme } })).resolves.toEqual([2, 3])
      await expect(amounts({ customer: { in: [acme, globex] } })).resolves.toEqual([1, 3])
      await expect(amounts({ customer: { not_in: [acme, globex] } })).resolves.toEqual([2])
      await expect(amounts({ customer: { in: [] } })).resolves.toEqual([])
      await expect(amounts({ mandate: null })).resolves.toEqual([2])
      await expect(amounts({ mandate: { ne: null } })).resolves.toEqual([1, 3])
      await expect(amounts({ OR: [{ mandate: null }, { customer: globex }] })).resolves.toEqual([
        2, 3,
      ])
    })
  })

  test('finds the documents that are filled or empty', async () => {
    await run(async (ctx) => {
      await ctx.transaction((tx) =>
        tx.createMany(renewals, [renewal({ details: { lines: ['a'] } }), renewal()]),
      )

      await expect(ctx.db.count(renewals, { details: null })).resolves.toBe(1)
      await expect(ctx.db.count(renewals, { details: { eq: null } })).resolves.toBe(1)
      await expect(ctx.db.count(renewals, { details: { ne: null } })).resolves.toBe(1)
    })
  })

  test('refuses two rows with the same unique reference', async () => {
    await run(async (ctx) => {
      await ctx.transaction((tx) => tx.create(renewals, renewal({ mandate: acme })))

      await expect(
        ctx.transaction((tx) => tx.create(renewals, renewal({ mandate: acme }))),
      ).rejects.toSatisfy(isUniqueViolation)
      await expect(
        ctx.transaction((tx) =>
          tx.create(renewals, renewal({ mandate: { ...acme, type: 'organization' } })),
        ),
      ).resolves.toBeDefined()
    })
  })

  test('fails to read an integer a JavaScript number cannot hold', async () => {
    await run(async (ctx) => {
      const { id } = await ctx.transaction((tx) => tx.create(renewals, renewal()))
      await database.exec(`update shop_renewals set amount = 9007199254740993 where id = '${id}'`)

      await expect(ctx.db.find(renewals, { id })).rejects.toThrow(refusal('ROW_UNREADABLE'))
    })
  })
})

describe.each(databases.filter(({ name }) => name.startsWith('Drizzle')))(
  'a repository, with $name',
  ({ open }) => {
    test('gets the two columns of a reference', async () => {
      const database = await open()
      try {
        const tables = [...describeTables([renewalsPlugin(() => Promise.resolve())]).values()]
        const context = database.adapter
          .connect(tables, { validateSchema: false })
          .repositoryContext({ invoices: { fields: ['customer', 'id'], table: 'shop_renewals' } })
        const columns: unknown = Reflect.get(context, 'columns')

        expect(columns).toEqual({
          invoices: {
            customerId: expect.anything(),
            customerType: expect.anything(),
            id: expect.anything(),
          },
        })
      } finally {
        await database.close()
      }
    })
  },
)

describe.skipIf(Boolean(process.env.MYSQL_URL))('one database, two ORMs', () => {
  test('reads with each what the other wrote', async () => {
    const shared = await openShared()
    const values = renewal({
      amount: LARGEST,
      details: { lines: ['a'] },
      issuedAt: '2026-12-23T09:30:00.500Z',
    })
    const write = async (adapter: DatabaseAdapter, mandate: string) => {
      let written = ''
      await inRenewals(adapter, async (ctx) => {
        const row = await ctx.transaction((tx) =>
          tx.create(renewals, { ...values, mandate: { id: mandate, type: 'mandate' } }),
        )
        written = row.id
      })
      return written
    }
    const read = async (adapter: DatabaseAdapter, id: string, mandate: string) => {
      await inRenewals(adapter, async (ctx) => {
        await expect(ctx.db.find(renewals, { id })).resolves.toMatchObject({
          ...values,
          mandate: { id: mandate, type: 'mandate' },
        })
      })
    }
    try {
      const fromDrizzle = await write(shared.drizzle, 'm-1')
      const fromPrisma = await write(shared.prisma, 'm-2')

      await read(shared.prisma, fromDrizzle, 'm-1')
      await read(shared.drizzle, fromPrisma, 'm-2')
    } finally {
      await shared.close()
    }
  })
})
