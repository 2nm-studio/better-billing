import { afterAll, beforeAll, describe, expect, it as test } from 'vitest'
import { createBilling } from '../../src/core/index.js'
import { testClock } from '../kit/index.js'
import { databases } from './databases.js'
import { box, suiteOptions } from './options.js'

const WRITERS = 8
const clock = testClock('2027-01-10T12:00:00Z')

const compose = (adapter: Awaited<ReturnType<(typeof databases)[number]['open']>>['adapter']) =>
  createBilling({ ...suiteOptions, advanced: { clock }, database: adapter })

const sentFor = (billId: string) => box.sent.filter((line) => line.startsWith(`${billId}:`))

describe.each(databases)('workflows with $name', ({ name, open }) => {
  let database: Awaited<ReturnType<typeof open>>
  let billing: ReturnType<typeof compose>

  beforeAll(async () => {
    database = await open()
    billing = compose(database.adapter)
  }, 60_000)
  afterAll(async () => {
    await database.close()
  })

  const at = async (instant: string) => {
    clock.set(instant)
    await billing.$runTask('workflows.advance')
  }
  const run = async (key: string) =>
    await billing.workflows.getRun({ key, workflow: 'bill-reminders' })

  test('plans, sends on the day, and stops when paid', async () => {
    clock.set('2027-01-10T12:00:00Z')
    await billing.bills.issue({ billId: `${name.replaceAll(' ', '-')}-a`, dueOn: '2027-01-31' })
    const key = `${name.replaceAll(' ', '-')}-a`
    await at('2027-01-28T08:00:00Z')
    await billing.bills.pay({ billId: key })
    await at('2027-03-01T00:00:00Z')

    expect(sentFor(key)).toStrictEqual([`${key}:before-due`])
    await expect(run(key)).resolves.toMatchObject({ status: 'stopped' })
  })

  test('creates one run and sends once under simultaneous calls', async () => {
    clock.set('2027-01-10T12:00:00Z')
    const key = `${name.replaceAll(' ', '-')}-b`
    const request = box.nudge.prepare({ input: { billId: key }, key })

    const results = await Promise.all(
      Array.from({ length: WRITERS }, () => billing.workflows.start(request)),
    )
    await Promise.all(Array.from({ length: WRITERS }, () => billing.$runTask('workflows.advance')))

    expect(results.filter(({ created }) => created)).toHaveLength(1)
    expect(sentFor(key)).toStrictEqual([`${key}:now`])
  })
})
