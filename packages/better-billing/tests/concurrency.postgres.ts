import { afterAll, beforeAll, beforeEach, describe, expect, it as test } from 'vitest'
import type { TestDatabase } from './database-fixtures.js'
import { databases, inLedger, lines } from './database-fixtures.js'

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
    const everyone = meeting(WRITERS)
    const changed: number[] = []

    await writers(() =>
      inLedger(database.adapter, async (ctx) => {
        await ctx.transaction(async (tx) => {
          await tx.find(lines, { id })
          await everyone()
          changed.push(
            await tx.updateMany(lines, {
              set: { orderId: 'taken' },
              where: { id, orderId: 'open' },
            }),
          )
        })
      }),
    )

    expect(changed).toHaveLength(WRITERS)
    expect(changed.filter((count) => count === 1)).toHaveLength(1)
    expect(changed.filter((count) => count === 0)).toHaveLength(WRITERS - 1)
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
})
