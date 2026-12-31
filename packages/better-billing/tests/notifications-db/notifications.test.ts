import { afterAll, beforeAll, describe, expect, it as test } from 'vitest'
import { createBilling } from '../../src/core/index.js'
import { billIssued } from '../notifications-fixtures.js'
import { databases } from './databases.js'
import { mail, suiteOptions } from './options.js'

const WRITERS = 8

const compose = (adapter: Awaited<ReturnType<(typeof databases)[number]['open']>>['adapter']) =>
  createBilling({ ...suiteOptions, database: adapter })

const toAwa = (key: string) => ({
  key,
  to: 'awa@example.com',
  ...billIssued.compose({ number: 'F-0007' }),
})

const sentFor = (key: string) => mail.received.filter((message) => message.key === key).length

describe.each(databases)('notifications with $name', ({ name, open }) => {
  let database: Awaited<ReturnType<typeof open>>
  let billing: ReturnType<typeof compose>

  beforeAll(async () => {
    database = await open()
    billing = compose(database.adapter)
  }, 60_000)
  afterAll(async () => {
    await database.close()
  })

  test('sends one of several simultaneous calls with the same key', async () => {
    const key = `race ${name}`
    await Promise.allSettled(
      Array.from({ length: WRITERS }, () => billing.notifications.send(toAwa(key))),
    )

    expect(sentFor(key)).toBe(1)
    await expect(billing.notifications.get({ key })).resolves.toMatchObject({
      attempts: 1,
      status: 'sent',
    })
  })

  test('sends from the listener of the module that published', async () => {
    const before = mail.received.length
    await billing.bills.issue({ number: 'F-0008' })

    expect(mail.received).toHaveLength(before + 1)
    await expect(billing.notifications.list({ status: 'sent' })).resolves.toHaveLength(2)
  })
})
