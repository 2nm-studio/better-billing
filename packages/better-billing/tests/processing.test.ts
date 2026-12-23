import { afterAll, beforeAll, beforeEach, describe, expect, it as test, vi } from 'vitest'
import type { CloudEvent, DatabaseAdapter } from '../src/core/index.js'
import { contract, createBilling, definePlugin, on } from '../src/core/index.js'
import type { TestDatabase } from './database-fixtures.js'
import { databases } from './database-fixtures.js'
import type { Confirmed, React } from './events-fixtures.js'
import {
  journal,
  journalTable,
  SaleConfirmed,
  SaleJournaled,
  sales,
  write,
} from './events-fixtures.js'

interface Sale {
  readonly saleId: string
  readonly subject?: string
}

const EMPTY = `delete from shop_journal; delete from billing_events; delete from billing_event_cursors;
  delete from billing_event_failures; update billing_event_counters set value = 0;`

/** Une porte que l'on ouvre depuis l'extérieur. */
const gate = () => {
  let open: () => void = () => undefined
  const passed = new Promise<void>((resolve) => {
    open = resolve
  })
  return { open: () => open(), passed }
}

const refused = (): Promise<void> => Promise.reject(new Error('503'))

describe.each(databases)('processing events with $name', ({ open }) => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await open()
  }, 30_000)
  beforeEach(async () => {
    await database.exec(EMPTY)
  })
  afterAll(async () => {
    await database.close()
  })

  /** Un serveur dont la commande publie la vente qu'on lui donne. */
  const server = (react?: React, retryDelays?: readonly number[]) => {
    let next: Sale = { saleId: '' }
    const billing = createBilling({
      advanced: { events: { retryDelays } },
      database: database.adapter,
      plugins: [
        sales(async (ctx) => {
          const { saleId, subject } = next
          await ctx.transaction(async (tx) => {
            await tx.publish(SaleConfirmed, { saleId }, { subject })
          })
        }),
        journal(react),
      ],
    })
    return {
      billing,
      sell: async (saleId: string, subject?: string) => {
        next = subject === undefined ? { saleId } : { saleId, subject }
        await billing.sales.run(saleId)
      },
    }
  }

  /** Publie sans personne à l'écoute : les ventes attendent. */
  const publishAlone = async (saleId: string) => {
    const billing = createBilling({
      database: database.adapter,
      plugins: [
        sales(async (ctx) => {
          await ctx.transaction(async (tx) => {
            await tx.publish(SaleConfirmed, { saleId })
          })
        }),
      ],
    })
    await billing.sales.run('go')
  }

  const journaled = async () => {
    const rows = await database.rows('shop_journal')
    return rows.map(({ sale_id: saleId }) => String(saleId)).sort()
  }

  const failures = async () =>
    [...(await database.rows('billing_event_failures'))].sort(
      ({ position: left }, { position: right }) => Number(left) - Number(right),
    )

  const due = async () => {
    await database.exec("update billing_event_failures set retry_at = ''")
  }

  test('hands the published event to its listener when the call ends', async () => {
    const received: CloudEvent<Confirmed>[] = []
    const { sell } = server(async (ctx, event) => {
      received.push(event)
      await write(ctx, event)
    })

    await sell('s1', 'sale/s1')

    await expect(journaled()).resolves.toStrictEqual(['s1'])
    expect(received).toMatchObject([
      {
        data: { saleId: 's1' },
        datacontenttype: 'application/json',
        id: expect.any(String),
        source: '/better-billing/sales',
        specversion: '1.0',
        subject: 'sale/s1',
        time: expect.any(String),
        type: 'shop.sale.confirmed.v1',
      },
    ])
  })

  test('handles an event only once', async () => {
    const { billing, sell } = server()
    await sell('s1')

    await expect(billing.$processEvents()).resolves.toStrictEqual({ failed: [], processed: 0 })
    await expect(journaled()).resolves.toStrictEqual(['s1'])
  })

  test('notes a failure without failing the call', async () => {
    const { sell } = server(refused)
    const before = new Date().toISOString()

    await sell('s1', 'sale/s1')

    const [failure] = await failures()
    expect(failure).toMatchObject({
      attempts: 1,
      consumer: 'journal',
      error: '503',
      position: 1,
      subject: 'sale/s1',
    })
    const { retry_at: retryAt } = failure ?? {}
    expect(String(retryAt) > before).toBe(true)
  })

  test('writes and publishes nothing when the listener fails inside its transaction', async () => {
    const { sell } = server(async (ctx, { data }) => {
      await ctx.transaction(async (tx) => {
        await tx.create(journalTable, { saleId: data.saleId })
        await tx.publish(SaleJournaled, { saleId: data.saleId })
        throw new Error('abandoned')
      })
    })

    await sell('s1')

    await expect(journaled()).resolves.toStrictEqual([])
    await expect(database.rows('billing_events')).resolves.toHaveLength(1)
    await expect(failures()).resolves.toMatchObject([{ error: 'abandoned' }])
  })

  test('lets other subjects pass and keeps the same subject waiting', async () => {
    const broken = new Set(['awa-1'])
    const handled: string[] = []
    const { billing, sell } = server(async (ctx, event) => {
      if (broken.has(event.data.saleId)) {
        await refused()
      }
      await write(ctx, event)
      handled.push(event.data.saleId)
    })

    await sell('awa-1', 'payment/awa')
    await sell('bruno', 'payment/bruno')
    await sell('awa-2', 'payment/awa')

    expect(handled).toStrictEqual(['bruno'])
    await expect(failures()).resolves.toMatchObject([
      { attempts: 1, position: 1 },
      // La vente de Bruno a publié à son tour, en position 3.
      { attempts: 0, position: 4 },
    ])

    broken.clear()
    await due()
    await expect(billing.$processEvents()).resolves.toStrictEqual({ failed: [], processed: 2 })
    expect(handled).toStrictEqual(['bruno', 'awa-1', 'awa-2'])
    await expect(failures()).resolves.toStrictEqual([])
  })

  test('waits its time before trying again, then counts the new failure', async () => {
    const { billing, sell } = server(refused)
    await sell('s1')

    await expect(billing.$processEvents()).resolves.toStrictEqual({ failed: [], processed: 0 })

    await due()
    const [{ id } = {}] = await database.rows('billing_events')
    await expect(billing.$processEvents()).resolves.toStrictEqual({
      failed: [{ consumer: 'journal', eventId: String(id), message: '503' }],
      processed: 0,
    })
    await expect(failures()).resolves.toMatchObject([{ attempts: 2 }])
  })

  /** Fait échouer une vente autant de fois que voulu et rend chaque attente, en secondes. */
  const waits = async (failuresWanted: number, retryDelays?: readonly number[]) => {
    const start = Date.parse('2026-01-01T00:00:00.000Z')
    vi.useFakeTimers({ now: start, toFake: ['Date'] })
    try {
      const { billing, sell } = server(refused, retryDelays)
      await sell('s1')
      // Chaque essai attend le précédent : la suite se lit un échec après l'autre.
      const next = async (seconds: readonly number[]): Promise<readonly number[]> => {
        if (seconds.length === failuresWanted) {
          return seconds
        }
        const [{ retry_at: retryAt } = {}] = await failures()
        await due()
        await billing.$processEvents()
        return await next([...seconds, (Date.parse(String(retryAt)) - start) / 1000])
      }
      return await next([])
    } finally {
      vi.useRealTimers()
    }
  }

  test('waits longer after each failure, then every thirty minutes', async () => {
    const minutes = [1, 5, 10, 15, 20, 30, 45, 30, 30]

    await expect(waits(10)).resolves.toStrictEqual([10, ...minutes.map((value) => value * 60)])
  })

  test('follows the delays of the application and keeps the last one', async () => {
    await expect(waits(3, [5, 20])).resolves.toStrictEqual([5, 20, 20])
  })

  test('keeps the cause of what a listener publishes, and handles it in the same run', async () => {
    const caused: CloudEvent[] = []
    const api = contract('audit', 1)
    const audit = definePlugin(api.define([]), {
      on: [
        on(SaleJournaled, (_ctx, event) => {
          caused.push(event)
        }),
      ],
    })
    let id = ''
    const billing = createBilling({
      database: database.adapter,
      plugins: [
        sales(async (ctx) => {
          await ctx.transaction(async (tx) => {
            await tx.publish(SaleConfirmed, { saleId: 's1' })
          })
        }),
        journal(async (ctx, event) => {
          ;({ id } = event)
          await write(ctx, event)
        }),
        audit,
      ],
    })

    await billing.sales.run('go')

    expect(caused).toMatchObject([{ causationid: id, type: 'shop.sale.journaled.v1' }])
  })

  test('refuses a second transaction once one has succeeded', async () => {
    let refusal: unknown
    const { billing, sell } = server(async (ctx, event) => {
      await write(ctx, event)
      try {
        await write(ctx, event)
      } catch (error) {
        refusal = error
      }
    })

    await sell('s1')

    expect(refusal).toMatchObject({ code: 'LISTENER_TRANSACTION_REPEATED' })
    await expect(journaled()).resolves.toStrictEqual(['s1'])
    await expect(billing.$processEvents()).resolves.toStrictEqual({ failed: [], processed: 0 })
  })

  test('starts a new listener at the present', async () => {
    await publishAlone('past')

    const { billing, sell } = server()
    await expect(billing.$processEvents()).resolves.toStrictEqual({ failed: [], processed: 0 })
    await sell('next')

    await expect(journaled()).resolves.toStrictEqual(['next'])
  })

  test('resumes a listener where it had stopped', async () => {
    await server().billing.$processEvents()
    await publishAlone('while-away')

    await expect(server().billing.$processEvents()).resolves.toMatchObject({ processed: 1 })
    await expect(journaled()).resolves.toStrictEqual(['while-away'])
  })

  test('answers before the listeners when told where to run them', async () => {
    const release = gate()
    const later: Promise<unknown>[] = []
    const billing = createBilling({
      advanced: { backgroundTasks: { handler: (task) => later.push(task) } },
      database: database.adapter,
      plugins: [
        sales(async (ctx) => {
          await ctx.transaction(async (tx) => {
            await tx.publish(SaleConfirmed, { saleId: 's1' })
          })
        }),
        journal(async (ctx, event) => {
          await release.passed
          await write(ctx, event)
        }),
      ],
    })

    await billing.sales.run('go')
    await expect(journaled()).resolves.toStrictEqual([])

    release.open()
    await Promise.all(later)
    await expect(journaled()).resolves.toStrictEqual(['s1'])
  })

  test('leaves alone what another server holds', async () => {
    const { billing } = server()
    await billing.$processEvents()
    await publishAlone('s1')
    await database.exec(
      "update billing_event_cursors set locked_until = '2999-01-01T00:00:00.000Z'",
    )

    await expect(billing.$processEvents()).resolves.toStrictEqual({ failed: [], processed: 0 })
    await database.exec("update billing_event_cursors set locked_until = ''")
    await expect(billing.$processEvents()).resolves.toMatchObject({ processed: 1 })
  })

  test('never holds a plugin that has nothing to read', async () => {
    await server().billing.$processEvents()
    let writes = 0
    const watched: DatabaseAdapter = {
      connect: (tables, settings) => {
        const store = database.adapter.connect(tables, settings)
        return {
          ...store,
          transaction: async (run) =>
            await store.transaction(
              async (tx) =>
                await run({
                  ...tx,
                  updateMany: async (model, where, set) => {
                    writes += 1
                    return await tx.updateMany(model, where, set)
                  },
                }),
            ),
        }
      },
    }
    const billing = createBilling({ database: watched, plugins: [sales(), journal()] })

    await billing.$processEvents()

    expect(writes).toBe(0)
  })

  test('checks the data again before the listener', async () => {
    const { billing } = server()
    await billing.$processEvents()
    await publishAlone('s1')
    await database.exec("update billing_events set data = '{}'")

    const report = await billing.$processEvents()

    expect(report.failed).toMatchObject([{ message: expect.stringContaining('EVENT_INVALID') }])
    await expect(journaled()).resolves.toStrictEqual([])
  })
})
