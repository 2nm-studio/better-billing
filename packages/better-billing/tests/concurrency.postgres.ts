import { afterAll, beforeAll, beforeEach, describe, expect, it as test } from 'vitest'
import { describeTables } from '../src/core/database/describe.js'
import { createBilling } from '../src/core/index.js'
import type { TestDatabase } from './database-fixtures.js'
import { databases, inLedger, lines, suiteOptions } from './database-fixtures.js'
import { journal, SaleConfirmed, sales, salesTable } from './events-fixtures.js'

const WRITERS = 10

/** Une porte que l'on ouvre depuis l'extérieur. */
const gate = () => {
  let open: () => void = () => undefined
  const passed = new Promise<void>((resolve) => {
    open = resolve
  })
  return { open: () => open(), passed }
}

/** Chacun attend que tous soient arrivés : les transactions se chevauchent. */
const meeting = (expected: number) => {
  const { open, passed } = gate()
  let arrived = 0
  return async () => {
    arrived += 1
    if (arrived === expected) {
      open()
    }
    await passed
  }
}

/** Le temps pour l'autre de lire la même valeur, si rien ne l'en empêche. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 150))

const writers = <Result>(write: () => Promise<Result>) =>
  Promise.all(Array.from({ length: WRITERS }, write))

describe.each(databases)('concurrent writes with $name', ({ open }) => {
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

  const seed = async (quantity: number) => {
    let id = ''
    await inLedger(database.adapter, async (ctx) => {
      const line = await ctx.transaction((tx) => tx.create(lines, { orderId: 'open', quantity }))
      ;({ id } = line)
    })
    return id
  }

  const read = async (where: { id?: string; orderId?: string }) => {
    let found: readonly { quantity: number | null }[] = []
    await inLedger(database.adapter, async (ctx) => {
      found = await ctx.db.list(lines, { limit: WRITERS, where })
    })
    return found
  }

  test('let one conditional update win among overlapping transactions', async () => {
    const id = await seed(1)
    const store = database.adapter.connect([...describeTables(suiteOptions.plugins).values()], {})
    const everyone = meeting(WRITERS)
    const changed: number[] = []

    await writers(() =>
      store.transaction(async (tx) => {
        await tx.find('ledger_lines', { id })
        await everyone()
        changed.push(
          await tx.updateMany('ledger_lines', { id, orderId: 'open' }, { orderId: 'taken' }),
        )
      }),
    )

    expect(changed).toHaveLength(WRITERS)
    expect(changed.filter((count) => count === 1)).toHaveLength(1)
    expect(changed.filter((count) => count === 0)).toHaveLength(WRITERS - 1)
  })

  test('let the transactions of one plugin pass one at a time', async () => {
    const id = await seed(0)
    const pay = (amount: number) =>
      inLedger(database.adapter, async (ctx) => {
        await ctx.transaction(async (tx) => {
          const line = await tx.find(lines, { id })
          await pause()
          await tx.updateMany(lines, {
            set: { quantity: (line?.quantity ?? 0) + amount },
            where: { id },
          })
        })
      })

    await Promise.all([pay(30_000), pay(20_000)])

    await expect(read({ id })).resolves.toMatchObject([{ quantity: 50_000 }])
  })

  test('not make two plugins wait for each other', async () => {
    const held = gate()
    const release = gate()
    const holding = inLedger(database.adapter, async (ctx) => {
      await ctx.transaction(async (tx) => {
        await tx.create(lines, { orderId: 'held' })
        held.open()
        await release.passed
      })
    })
    await held.passed

    const billing = createBilling({
      database: database.adapter,
      plugins: [
        sales(async (ctx) => {
          await ctx.transaction((tx) => tx.create(salesTable, { status: 'confirmed' }))
        }),
      ],
    })
    // La transaction de l'autre plugin est toujours ouverte, et retient son tour.
    await expect(billing.sales.run('go')).resolves.toBeDefined()
    release.open()
    await holding
  })

  test('never give more units than there are', async () => {
    const id = await seed(3)
    let taken = 0

    // Lire, puis écrire seulement si la valeur n'a pas bougé ; sinon recommencer.
    const take = async (ctx: Parameters<Parameters<typeof inLedger>[1]>[0]): Promise<void> => {
      const settled = await ctx.transaction(async (tx) => {
        const line = await tx.find(lines, { id })
        const left = line?.quantity ?? 0
        if (left === 0) {
          return true
        }
        const changed = await tx.updateMany(lines, {
          set: { quantity: left - 1 },
          where: { id, quantity: left },
        })
        taken += changed
        return changed === 1
      })
      if (!settled) {
        await take(ctx)
      }
    }

    await writers(() => inLedger(database.adapter, take))

    expect(taken).toBe(3)
    await expect(read({ id })).resolves.toMatchObject([{ quantity: 0 }])
  })

  test('show a write to others only once it is committed', async () => {
    const written = gate()
    const checked = gate()

    const writer = inLedger(database.adapter, async (ctx) => {
      await ctx.transaction(async (tx) => {
        await tx.create(lines, { orderId: 'draft' })
        written.open()
        await checked.passed
      })
    })
    await written.passed
    const before = await read({ orderId: 'draft' })
    checked.open()
    await writer

    expect(before).toHaveLength(0)
    await expect(read({ orderId: 'draft' })).resolves.toHaveLength(1)
  })

  test('number simultaneous publications without a gap, a failure included', async () => {
    await database.exec('delete from billing_events; update billing_event_counters set value = 0;')
    let calls = 0
    const billing = createBilling({
      database: database.adapter,
      plugins: [
        sales(async (ctx) => {
          calls += 1
          const own = calls
          await ctx.transaction(async (tx) => {
            await tx.publish(SaleConfirmed, { saleId: String(own) })
            if (own === 1) {
              throw new Error('abandoned')
            }
          })
        }),
      ],
    })

    await Promise.allSettled(Array.from({ length: WRITERS }, () => billing.sales.run('go')))

    const rows = await database.rows('billing_events')
    const positions = rows.map(({ position }) => Number(position)).sort((a, b) => a - b)
    expect(positions).toStrictEqual(Array.from({ length: WRITERS - 1 }, (_, rank) => rank + 1))
  })

  test('handle each event once when two servers process together', async () => {
    await database.exec(
      'delete from shop_journal; delete from billing_events; delete from billing_event_cursors; delete from billing_event_failures; update billing_event_counters set value = 0;',
    )
    const server = () =>
      createBilling({ database: database.adapter, plugins: [sales(), journal()] })
    await server().$processEvents()
    const publisher = createBilling({
      database: database.adapter,
      plugins: [
        sales(async (ctx) => {
          await ctx.transaction(async (tx) => {
            await tx.publish(SaleConfirmed, { saleId: 'once' })
          })
        }),
      ],
    })
    await Promise.all(Array.from({ length: WRITERS }, () => publisher.sales.run('go')))

    const reports = await Promise.all([server().$processEvents(), server().$processEvents()])

    await expect(database.rows('shop_journal')).resolves.toHaveLength(WRITERS)
    expect(reports[0].processed + reports[1].processed).toBe(WRITERS)
  })

  test('let simultaneous servers create the counter only once', async () => {
    await database.exec('delete from billing_events; delete from billing_event_counters;')
    const server = () =>
      createBilling({
        database: database.adapter,
        plugins: [
          sales(async (ctx) => {
            await ctx.transaction(async (tx) => {
              await tx.publish(SaleConfirmed, { saleId: 'first' })
            })
          }),
        ],
      })

    await Promise.all(Array.from({ length: WRITERS }, () => server().sales.run('go')))

    await expect(database.rows('billing_event_counters')).resolves.toMatchObject([
      { value: WRITERS },
    ])
  })
})
