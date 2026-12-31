import { afterAll, beforeAll, beforeEach, describe, expect, it as test } from 'vitest'
import type { ScheduledTask, Scheduler } from '../src/core/index.js'
import { createBilling } from '../src/core/index.js'
import type { TestDatabase } from './database-fixtures.js'
import { databases } from './database-fixtures.js'
import { journal, SaleConfirmed, sales } from './events-fixtures.js'

const EMPTY = `delete from shop_journal; delete from billing_events; delete from billing_event_cursors;
  delete from billing_event_failures; update billing_event_counters set value = 0;`

const NIGHTLY = { cron: '0 1 * * *', timeZone: 'Africa/Douala' }

/** Une tâche qui constate une vente et la publie. */
const selling = sales(undefined, {
  broken: { cron: '* * * * *', handler: () => Promise.reject(new Error('503')) },
  nightly: {
    ...NIGHTLY,
    handler: async (ctx) => {
      await ctx.transaction(async (tx) => {
        await tx.publish(SaleConfirmed, { saleId: 's1' })
      })
    },
  },
})

/** Un moteur qui retient ce qu'on lui confie, à déclencher à la main. */
const engine = () => {
  const held = new Map<string, { task: ScheduledTask; run: () => Promise<void> }>()
  const scheduler: Scheduler = {
    schedule: (task, run) => {
      held.set(task.name, { run, task })
    },
  }
  return { held, scheduler }
}

describe.each(databases)('scheduled tasks with $name', ({ open }) => {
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

  const shop = () => createBilling({ database: database.adapter, plugins: [selling, journal()] })

  const journaled = async () => (await database.rows('shop_journal')).length

  test('lists the declared tasks, and the one that delivers events', () => {
    expect(shop().$tasks).toStrictEqual([
      { cron: '* * * * *', name: 'sales.broken', timeZone: 'UTC' },
      { ...NIGHTLY, name: 'sales.nightly' },
      { cron: '* * * * *', name: 'billing.events', timeZone: 'UTC' },
    ])
  })

  test('runs a task by name, and its events reach their listeners', async () => {
    await expect(shop().$runTask('sales.nightly')).resolves.toStrictEqual({ outcome: 'done' })
    await expect(journaled()).resolves.toBe(1)
  })

  test('reports a failed task instead of throwing', async () => {
    await expect(shop().$runTask('sales.broken')).resolves.toStrictEqual({
      message: '503',
      outcome: 'failed',
    })
  })

  test('refuses an unknown task', async () => {
    await expect(shop().$runTask('sales.never')).rejects.toMatchObject({ code: 'TASK_UNKNOWN' })
  })

  test('hands every task to the engine, which sees a failure', async () => {
    const { held, scheduler } = engine()
    await shop().$schedule(scheduler)

    expect([...held.keys()]).toStrictEqual(['sales.broken', 'sales.nightly', 'billing.events'])
    await expect(held.get('sales.broken')?.run()).rejects.toThrow('503')
    await held.get('sales.nightly')?.run()
    await expect(journaled()).resolves.toBe(1)
  })

  test('delivers waiting events through its own task', async () => {
    await shop().$processEvents()
    const alone = createBilling({ database: database.adapter, plugins: [selling] })
    await alone.$runTask('sales.nightly')
    await expect(journaled()).resolves.toBe(0)

    await shop().$runTask('billing.events')
    await expect(journaled()).resolves.toBe(1)
  })
})
