/** Prévenir avant la fin d'un essai (BB-35). */

import { afterEach, describe, expect, it } from 'vitest'
import { inOrder } from '../src/core/in-order.js'
import { catalog } from '../src/plugins/catalog/index.js'
import { directory } from '../src/plugins/directory/index.js'
import { notifications } from '../src/plugins/notifications/index.js'
import { subscriptions } from '../src/plugins/subscriptions/index.js'
import type { TrialRemindersOptions } from '../src/plugins/subscriptions/reminders/index.js'
import {
  directoryTrialRemindersWorkflow,
  trialRemindersWorkflow,
} from '../src/plugins/subscriptions/reminders/index.js'
import { workflows } from '../src/plugins/workflows/index.js'
import { testBilling, testClock } from './kit/index.js'
import { engine } from './notifications-fixtures.js'
import { acme, month, xaf } from './subscriptions-fixtures.js'

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const contacts = directory({
  [acme.type]: {
    get: () => Promise.resolve({ emails: [{ address: 'compta@acme.example' }], name: 'Acme' }),
    kind: 'organization',
  },
})

const reminding = async (
  options: Partial<TrialRemindersOptions & { to: () => string }> = {},
  fromDirectory = false,
) => {
  const clock = testClock('2027-01-01T00:00:00Z')
  const mail = engine()
  const asked = { offsetsDays: [-7, -3, 0], ...options }
  const reminders = fromDirectory
    ? directoryTrialRemindersWorkflow(asked)
    : trialRemindersWorkflow({ to: () => 'awa@example.com', ...asked })
  const kit = await testBilling({
    clock,
    plugins: [
      catalog(),
      contacts,
      subscriptions(),
      notifications({ channels: [mail.email], from: 'facturation@clinique.example' }),
      workflows([reminders]),
    ],
  })
  closers.push(kit.close)
  const { billing } = kit
  await billing.catalog.createProduct({ key: 'payroll', kind: 'service', name: 'payroll' })
  await billing.catalog.publishProduct({ key: 'payroll' })
  const plan = await billing.subscriptions.createPlan({
    every: month,
    name: 'Pro',
    price: xaf(20_000),
    products: [{ key: 'payroll' }],
    trial: { every: { count: 14, unit: 'day' } },
    visibility: 'public',
  })
  const { subscription } = await billing.subscriptions.subscribe({
    planVersionId: plan.planVersionId,
    subscriber: acme,
  })
  const at = async (instant: string) => {
    clock.set(instant)
    await billing.$processEvents()
    await billing.$runTask('workflows.advance')
  }
  return { at, billing, received: mail.received, subscriptionId: subscription.id }
}

const DAYS = ['2027-01-08T10:00:00Z', '2027-01-12T10:00:00Z', '2027-01-15T10:00:00Z']

describe('the reminders of a trial', () => {
  it('warns on each date, naming the plan and the last day', async () => {
    const { at, received } = await reminding()
    await inOrder(DAYS, at)

    expect(received).toHaveLength(3)
    expect(received[0]?.message).toBe('subscriptions.trial-reminder')
    expect(received[0]?.content.text).toContain('Pro')
  })

  it('stops as soon as the subscriber pays or cancels', async () => {
    const paid = await reminding()
    await paid.at(DAYS[0] ?? '')
    const next = await paid.billing.subscriptions.renew({ subscriptionId: paid.subscriptionId })
    await paid.billing.subscriptions.activatePeriod({ periodId: next.id })
    await paid.at(DAYS[1] ?? '')
    expect(paid.received).toHaveLength(1)

    const left = await reminding()
    await left.billing.subscriptions.cancel({ subscriptionId: left.subscriptionId })
    await left.at(DAYS[0] ?? '')
    expect(left.received).toHaveLength(0)
  })

  it('finds the address in the directory when none is given', async () => {
    const { at, received } = await reminding({}, true)
    await inOrder(DAYS, at)

    expect(received[0]?.to).toBe('compta@acme.example')
  })

  it('skips the days chosen at run time', async () => {
    const { at, received } = await reminding({
      send: ({ offsetDays }) => offsetDays === -3,
    })
    await inOrder(DAYS, at)

    expect(received).toHaveLength(1)
  })
})
