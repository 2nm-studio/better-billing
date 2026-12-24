import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { contract, createBilling, definePlugin } from '../src/core/index.js'
import { testBilling, testClock } from './kit/index.js'
import { duesPlugin, remindersPlugin } from './kit-fixtures.js'

const NUMBERED = /^dues_items-\d+$/u

const open: { close: () => Promise<void> }[] = []
afterEach(async () => {
  await Promise.all(open.splice(0).map(async (kit) => await kit.close()))
})

const bench = async (isDown?: () => boolean) => {
  const clock = testClock('2027-01-10T08:00:00.000Z')
  const kit = await testBilling({ clock, plugins: [duesPlugin(), remindersPlugin(isDown)] })
  open.push(kit)
  return { clock, kit }
}

describe('the clock', () => {
  const api = contract('time', 1)
  const read = api.query('read', { input: z.object({}), output: z.string() })
  const time = definePlugin(api.define([read]), {
    queries: { read: { handler: (ctx) => ctx.now().toISOString() } },
  })

  it('is the one given to createBilling, even without a table', async () => {
    const billing = createBilling({
      advanced: { clock: () => new Date('2030-05-05T05:05:05.000Z') },
      plugins: [time],
    })

    await expect(billing.time.read({})).resolves.toBe('2030-05-05T05:05:05.000Z')
  })

  it('is the real one without the option', async () => {
    const before = Date.now()
    const answered = Date.parse(await createBilling({ plugins: [time] }).time.read({}))

    expect(answered).toBeGreaterThanOrEqual(before)
    expect(answered).toBeLessThanOrEqual(Date.now())
  })

  it('moves only when asked', () => {
    const clock = testClock('2027-01-10T08:00:00.000Z')

    expect(clock()).toEqual(clock())
    clock.set('2027-01-16T08:00:00.000Z')
    expect(clock().toISOString()).toBe('2027-01-16T08:00:00.000Z')
    expect(() => clock.set('demain')).toThrow('demain')
  })
})

describe('a test bench', () => {
  it('makes a due item late without waiting', async () => {
    const { clock, kit } = await bench()
    const id = await kit.billing.dues.issue('2027-01-15')

    await expect(kit.billing.dues.isOverdue(id)).resolves.toBe(false)
    clock.set('2027-01-16T08:00:00.000Z')
    await expect(kit.billing.dues.isOverdue(id)).resolves.toBe(true)
  })

  it('reads the events written, dated by the clock', async () => {
    const { kit } = await bench()

    await kit.billing.dues.issue('2027-01-15')

    await expect(kit.events()).resolves.toMatchObject([
      {
        data: { dueOn: '2027-01-15' },
        time: '2027-01-10T08:00:00.000Z',
        type: 'dues.item.issued.v1',
      },
    ])
  })

  it('retries a failed listener once the clock reaches its date', async () => {
    let down = true
    const { clock, kit } = await bench(() => down)
    await kit.billing.dues.issue('2027-01-15')
    down = false

    await expect(kit.billing.$processEvents()).resolves.toMatchObject({ processed: 0 })
    clock.set('2027-01-11T08:00:00.000Z')
    await expect(kit.billing.$processEvents()).resolves.toMatchObject({ processed: 1 })
    await expect(kit.billing.reminders.sentAt({})).resolves.toEqual(['2027-01-11T08:00:00.000Z'])
  })

  it('shares no data with another', async () => {
    const first = await bench()
    const second = await bench()

    await first.kit.billing.dues.issue('2027-01-15')

    await expect(second.kit.events()).resolves.toEqual([])
    await expect(second.kit.billing.reminders.sentAt({})).resolves.toEqual([])
  })

  it('takes the identifiers it is given', async () => {
    let next = 0
    const kit = await testBilling({
      advanced: {
        database: {
          generateId: ({ model }) => {
            next += 1
            return `${model}-${next}`
          },
        },
      },
      plugins: [duesPlugin()],
    })
    open.push(kit)

    await expect(kit.billing.dues.issue('2027-01-15')).resolves.toMatch(NUMBERED)
  })
})
