/** Une seule fonction décide qui a le droit (BB-47). */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { testBilling } from './kit/index.js'

const awa = { id: 'awa', type: 'patient' }
const bruno = { id: 'bruno', type: 'patient' }
const clerk = { id: 'claire', type: 'staff' }
const order = { id: 'order-7', type: 'order' }
const declared = {
  amountMinor: 25_000,
  currency: 'XAF',
  payer: awa,
  reference: 'MP-1',
  target: order,
}

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const start = async () => {
  const kit = await testBilling({ plugins: [payments({ providers: [manualProvider()] })] })
  closers.push(kit.close)
  const paid = await kit.billing.payments.manual.declare(declared)
  return { billing: kit.billing, paid }
}

describe('billing.$authorize', () => {
  it('refuses every call made for someone while nothing is registered', async () => {
    const { billing, paid } = await start()

    await expect(
      billing.$as(awa).payments.get({ paymentId: paid.paymentId }),
    ).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    await expect(billing.payments.get({ paymentId: paid.paymentId })).resolves.toBeTruthy()
  })

  it('receives the resource already loaded, typed by the action', async () => {
    const { billing, paid } = await start()
    billing.$authorize(({ action, caller, resource }) => {
      if (action === 'payments.read') {
        return resource === undefined ? caller.type === 'staff' : resource.payer.id === caller.id
      }
      return caller.type === 'staff'
    })
    const read = { paymentId: paid.paymentId }

    await expect(billing.$as(awa).payments.get(read)).resolves.toMatchObject({ payer: awa })
    await expect(billing.$as(bruno).payments.get(read)).rejects.toMatchObject({
      code: 'ACCESS_DENIED',
    })
    await expect(billing.$as(clerk).payments.list({})).resolves.toHaveLength(1)
  })

  it('gets the action, the input and a trusted billing', async () => {
    const { billing, paid } = await start()
    const seen = vi.fn()
    billing.$authorize(async (request) => {
      if (request.action === 'payments.validate') {
        seen(request.input.attemptId, request.resource.paymentId)
        const found = await request.billing.payments.get({
          paymentId: request.resource.paymentId,
        })
        return found !== null
      }
      return false
    })

    await billing.$as(clerk).payments.manual.confirm({ attemptId: paid.attemptId })

    expect(seen).toHaveBeenCalledWith(paid.attemptId, paid.paymentId)
  })

  it('answers not found for a missing object, without asking', async () => {
    const { billing } = await start()
    const asked = vi.fn(() => true)
    billing.$authorize(asked)

    await expect(billing.$as(awa).payments.get({ paymentId: 'none' })).rejects.toMatchObject({
      code: 'ACCESS_DENIED',
    })
    expect(asked).not.toHaveBeenCalled()
  })

  it('can only be registered once', async () => {
    const { billing } = await start()
    billing.$authorize(() => true)

    expect(() => billing.$authorize(() => true)).toThrow('AUTHORIZE_ALREADY_SET')
  })

  it('refuses unknown actions at compile time', async () => {
    const { billing } = await start()
    const register = () =>
      billing.$authorize(({ action }) => {
        // @ts-expect-error cette action n'existe pas
        return action === 'payments.nope'
      })
    expect(register).not.toThrow()
  })
})
