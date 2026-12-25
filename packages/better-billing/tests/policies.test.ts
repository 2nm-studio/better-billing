/** Une politique par action, refus par défaut (BB-28). */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Policies, Policy } from '../src/core/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { testBilling } from './kit/index.js'

const awa = { id: 'awa', type: 'patient' }
const bruno = { id: 'bruno', type: 'patient' }
const clerk = { id: 'claire', type: 'staff' }
const declared = {
  amountMinor: 25_000,
  currency: 'XAF',
  payer: awa,
  reference: 'VIR-1',
  target: { id: 'order-7', type: 'order' },
}

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const plugins = () => [payments({ providers: [manualProvider()] })] as const

const start = async (options: {
  policies?: Policies<ReturnType<typeof plugins>>
  fallback?: Policy
}) => {
  const kit = await testBilling({ ...options, plugins: plugins() })
  closers.push(kit.close)
  const paid = await kit.billing.payments.manual.declare(declared)
  return { billing: kit.billing, paid }
}

interface Paid {
  readonly payer: typeof awa
}

const ownPayment: Policy = async ({ caller, resource }) =>
  (await resource<Paid>()).payer.id === caller.id

describe('a policy per action', () => {
  it('decides on the resource, loaded when asked', async () => {
    const { billing, paid } = await start({ policies: { 'payments.read': ownPayment } })
    const read = { paymentId: paid.paymentId }

    await expect(billing.$as(awa).payments.get(read)).resolves.toMatchObject({ payer: awa })
    await expect(billing.$as(bruno).payments.get(read)).rejects.toMatchObject({
      code: 'ACCESS_DENIED',
    })
  })

  it('answers not found for a missing object, like a refusal', async () => {
    const { billing } = await start({ policies: { 'payments.read': ownPayment } })

    await expect(billing.$as(awa).payments.get({ paymentId: 'none' })).rejects.toMatchObject({
      code: 'ACCESS_DENIED',
    })
  })

  it('refuses an action without a policy, unless there is a fallback', async () => {
    const closed = await start({ policies: {} })
    const open = await start({ fallback: ({ caller }) => caller.type === 'staff' })

    await expect(
      closed.billing.$as(clerk).payments.manual.confirm({ attemptId: closed.paid.attemptId }),
    ).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    await expect(
      open.billing.$as(clerk).payments.manual.confirm({ attemptId: open.paid.attemptId }),
    ).resolves.toMatchObject({ status: 'succeeded' })
  })

  it('gives the policy the action and the input', async () => {
    const policy = vi.fn(() => true)
    const { billing, paid } = await start({ policies: { 'payments.validate': policy } })

    await billing.$as(clerk).payments.manual.confirm({ attemptId: paid.attemptId })

    expect(policy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'payments.validate',
        caller: clerk,
        input: { attemptId: paid.attemptId },
      }),
    )
  })

  it('lists the actions in the registry', async () => {
    const { billing } = await start({})

    expect(billing.$registry.actions).toContainEqual(
      expect.objectContaining({
        action: 'payments.validate',
        effect: 'money',
        operation: 'payments.manual.confirm',
      }),
    )
  })

  it('refuses to start on an action nobody declares', async () => {
    await expect(start({ policies: { 'payments.nothing': () => true } })).rejects.toMatchObject({
      code: 'POLICY_UNKNOWN',
    })
  })
})
