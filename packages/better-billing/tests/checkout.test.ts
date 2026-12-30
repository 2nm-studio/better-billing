/** Le portail de paiement : un lien, une page, un paiement (BB-14). */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkoutPortal } from '../src/plugins/checkout-portal/index.js'
import { checkoutHttpClient } from '../src/plugins/checkout-portal/react/client.js'
import type { DocumentRenderer, DocumentStorage } from '../src/plugins/invoicing/index.js'
import { invoicing } from '../src/plugins/invoicing/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { openOrder, orderPayable } from './checkout-fixtures.js'
import { contacts, settings, stay } from './invoicing/settings.js'
import { testBilling, testClock } from './kit/index.js'

const NOW = '2027-01-15T08:00:00.000Z'
const URL_BASE = 'https://clinique.example/pay'
const PAGE = {
  page: '/pay',
  payables: { order: orderPayable },
  publicUrl: 'https://clinique.example',
}
const awa = { id: 'awa', type: 'patient' }
const order = { id: 'order-7', type: 'order' }
const direct = { amountMinor: 30_000, currency: 'XAF', payer: awa, target: order }

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const renderer = (): DocumentRenderer => {
  const template = { format: 'jsx' as const, value: 'any', name: 'default-1' }
  return {
    defaults: {
      'credit-note': template,
      'debit-note': template,
      invoice: template,
      quote: template,
      receipt: template,
      refund: template,
    },
    format: 'jsx',
    render: (_template, data) => Promise.resolve(new TextEncoder().encode(JSON.stringify(data))),
  }
}

const memory = (): DocumentStorage => {
  const files = new Map<string, Uint8Array>()
  return {
    get: (key) => Promise.resolve(files.get(key)),
    put: (key, bytes) => {
      files.set(key, bytes)
      return Promise.resolve()
    },
  }
}

const provider = () =>
  manualProvider({ instructions: () => ({ format: 'text', value: 'IBAN 123' }) })

const start = async () => {
  const clock = testClock(NOW)
  const kit = await testBilling({
    clock,
    plugins: [
      payments({ providers: [provider(), manualProvider({ checkout: false, id: 'counter' })] }),
      contacts(),
      invoicing({ ...settings, renderers: [renderer()], storage: memory() }),
      checkoutPortal(PAGE),
    ],
  })
  closers.push(kit.close)
  return { ...kit, clock }
}

type App = Awaited<ReturnType<typeof start>>['billing']

const issue = async (billing: App) =>
  await billing.invoicing.issue({ ...stay, dueOn: '2027-01-31', idempotencyKey: 'a' })

const wire = (sessionId: string, amountMinor: number, reference = 'VIR-1') => ({
  amountMinor,
  fields: { reference },
  method: 'bank_transfer',
  provider: 'manual',
  sessionId,
})

describe('paying from a link', () => {
  it('gives a link and finds the session back from its token only', async () => {
    const { billing } = await start()
    const { sessionId, token, url } = await openOrder(billing, direct)

    expect(url).toBe(`${URL_BASE}/${token}`)
    await expect(billing.checkout.resolve({ token })).resolves.toStrictEqual({ sessionId })
    await expect(billing.checkout.resolve({ token: `${token}x` })).resolves.toBeNull()
  })

  it('shows one button per method and provider, then follows the payment', async () => {
    const { billing } = await start()
    const { sessionId } = await openOrder(billing, direct)

    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({
      dueMinor: 30_000,
      invoice: null,
      options: [
        {
          family: 'bank',
          fields: [{ name: 'reference' }],
          instructions: { value: 'IBAN 123' },
          method: 'bank_transfer',
          provider: 'manual',
        },
      ],
      state: 'open',
    })

    const { attemptId } = await billing.checkout.pay(wire(sessionId, 30_000))
    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({
      options: [],
      state: 'processing',
    })

    await billing.payments.manual.confirm({ attemptId })
    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({
      dueMinor: 0,
      paidMinor: 30_000,
      payments: [{ amountMinor: 30_000, receipt: null, status: 'succeeded' }],
      state: 'paid',
    })
    await expect(billing.checkout.pay(wire(sessionId, 1, 'VIR-2'))).rejects.toMatchObject({
      code: 'SESSION_CLOSED',
    })
  })

  it('asks for the whole amount when nothing else was allowed', async () => {
    const { billing } = await start()
    const { sessionId } = await openOrder(billing, direct)

    await expect(billing.checkout.pay(wire(sessionId, 10_000))).rejects.toMatchObject({
      code: 'AMOUNT_REFUSED',
    })
  })

  it('counts what is being checked, and takes only the rest', async () => {
    const { billing } = await start()
    const asked = { ...direct, partial: { minimumMinor: 5000, mode: 'free' } as const }
    const { sessionId } = await openOrder(billing, asked)
    const second = await openOrder(billing, asked)

    const first = await billing.checkout.pay(wire(sessionId, 10_000))
    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({
      dueMinor: 30_000,
      payableMinor: 20_000,
      pendingMinor: 10_000,
      state: 'open',
    })
    // Another link to the same order sees the same pending money.
    await expect(billing.checkout.get({ sessionId: second.sessionId })).resolves.toMatchObject({
      payableMinor: 20_000,
    })
    await expect(billing.checkout.pay(wire(sessionId, 25_000, 'VIR-2'))).rejects.toMatchObject({
      code: 'AMOUNT_REFUSED',
    })

    await billing.checkout.pay(wire(sessionId, 20_000, 'VIR-3'))
    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({
      options: [],
      payableMinor: 0,
      state: 'processing',
    })
    await expect(billing.checkout.pay(wire(sessionId, 5000, 'VIR-4'))).rejects.toMatchObject({
      code: 'SESSION_CLOSED',
    })

    await billing.payments.manual.confirm({ attemptId: first.attemptId })
    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({
      dueMinor: 20_000,
      paidMinor: 10_000,
      pendingMinor: 20_000,
      state: 'processing',
    })
  })

  it('closes on its date and when the application cancels it', async () => {
    const { billing, clock } = await start()
    const first = await openOrder(billing, { ...direct, expiresInDays: 1 })
    const second = await openOrder(billing, direct)
    await billing.checkout.cancelSession({ sessionId: second.sessionId })
    clock.set('2027-01-17T08:00:00.000Z')

    await expect(billing.checkout.get({ sessionId: first.sessionId })).resolves.toMatchObject({
      options: [],
      state: 'expired',
    })
    await expect(billing.checkout.get({ sessionId: second.sessionId })).resolves.toMatchObject({
      state: 'cancelled',
    })
    await expect(billing.checkout.pay(wire(first.sessionId, 30_000))).rejects.toMatchObject({
      code: 'SESSION_CLOSED',
    })
  })

  it('gives a new link on the same session, and the old one stops answering', async () => {
    const { billing } = await start()
    const first = await openOrder(billing, direct)
    await billing.checkout.pay(wire(first.sessionId, 30_000))

    const renewed = await billing.checkout.renewSession({ sessionId: first.sessionId })
    const token = renewed.url.slice(`${URL_BASE}/`.length)

    expect(renewed.url).toBe(`${URL_BASE}/${token}`)
    expect(token).not.toBe(first.token)
    await expect(billing.checkout.resolve({ token: first.token })).resolves.toBeNull()
    await expect(billing.checkout.resolve({ token })).resolves.toStrictEqual({
      sessionId: first.sessionId,
    })
    await expect(billing.checkout.get({ sessionId: first.sessionId })).resolves.toMatchObject({
      pendingMinor: 30_000,
    })
  })

  it('renews no link that is cancelled or past its date', async () => {
    const { billing, clock } = await start()
    const old = await openOrder(billing, { ...direct, expiresInDays: 1 })
    const dropped = await openOrder(billing, direct)
    await billing.checkout.cancelSession({ sessionId: dropped.sessionId })
    clock.set('2027-01-17T08:00:00.000Z')

    await Promise.all(
      [old, dropped].map(async ({ sessionId }) => {
        await expect(billing.checkout.renewSession({ sessionId })).rejects.toMatchObject({
          code: 'SESSION_CLOSED',
        })
      }),
    )
  })

  it('gives nothing to a caller who only claims to be a session', async () => {
    const { billing } = await start()
    const mine = await openOrder(billing, direct)
    const claimed = billing.$as({ id: mine.sessionId, type: 'checkout-session' })

    await expect(claimed.checkout.get({ sessionId: mine.sessionId })).rejects.toMatchObject({
      code: 'ACCESS_DENIED',
    })
  })
})

describe('paying in several times', () => {
  it('lets the payer choose above the floor, and takes the remainder below it', async () => {
    const { billing } = await start()
    const { sessionId } = await openOrder(billing, {
      ...direct,
      partial: { minimumMinor: 10_000, mode: 'free' },
    })

    await expect(billing.checkout.pay(wire(sessionId, 5000))).rejects.toMatchObject({
      code: 'AMOUNT_REFUSED',
    })
    const first = await billing.checkout.pay(wire(sessionId, 25_000))
    await billing.payments.manual.confirm({ attemptId: first.attemptId })

    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({
      dueMinor: 5000,
      nextMinor: 5000,
      state: 'partially_paid',
    })
    const rest = await billing.checkout.pay(wire(sessionId, 5000, 'VIR-2'))
    await billing.payments.manual.confirm({ attemptId: rest.attemptId })
    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({ state: 'paid' })
  })

  it('follows the planned instalments, even after money taken at the counter', async () => {
    const { billing } = await start()
    const { sessionId } = await openOrder(billing, {
      ...direct,
      partial: { amountsMinor: [20_000, 10_000], mode: 'installments' },
    })

    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({ nextMinor: 20_000 })
    await billing.payments.counter.record({ ...direct, amountMinor: 25_000 })

    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({
      dueMinor: 5000,
      nextMinor: 5000,
    })
  })

  it('refuses instalments that do not make the total', async () => {
    const { billing } = await start()

    await expect(
      openOrder(billing, {
        ...direct,
        partial: { amountsMinor: [20_000, 5000], mode: 'installments' },
      }),
    ).rejects.toMatchObject({ code: 'INSTALLMENTS_MISMATCH' })
  })
})

describe('paying an invoice', () => {
  it('reads amount and payer from the invoice, then shows one receipt per payment', async () => {
    const { billing } = await start()
    const { invoiceId, number, totalMinor } = await issue(billing)
    const { sessionId } = await billing.checkout.createHostedSession({
      partial: { mode: 'free' },
      target: { id: invoiceId, type: 'invoice' as const },
    })

    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({
      dueMinor: totalMinor,
      invoice: { number },
    })
    const first = await billing.checkout.pay(wire(sessionId, 20_000))
    await billing.payments.manual.confirm({ attemptId: first.attemptId })

    const view = await billing.checkout.get({ sessionId })
    expect(view).toMatchObject({ dueMinor: totalMinor - 20_000, state: 'partially_paid' })
    const receipt = view.payments[0]?.receipt
    expect(receipt?.number).toBeTruthy()

    const file = await billing.checkout.document({
      id: receipt?.settlementId ?? '',
      sessionId,
      type: 'receipt',
    })
    expect(file.base64).toBeTruthy()
    await expect(
      billing.checkout.regenerateDocument({ id: invoiceId, sessionId, type: 'invoice' }),
    ).resolves.toMatchObject({ status: 'ready' })
  })

  it('closes the session of an invoice paid at the counter', async () => {
    const { billing } = await start()
    const { invoiceId, recipient, totalMinor } = await issue(billing)
    const { sessionId } = await billing.checkout.createHostedSession({
      target: { id: invoiceId, type: 'invoice' as const },
    })
    await billing.payments.counter.record({
      amountMinor: totalMinor,
      currency: 'XAF',
      payer: recipient.ref,
      target: { id: invoiceId, type: 'invoice' as const },
    })

    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({ state: 'paid' })
  })

  it('refuses the documents of another invoice', async () => {
    const { billing } = await start()
    const { invoiceId } = await issue(billing)
    const { sessionId } = await openOrder(billing, direct)

    await expect(
      billing.checkout.document({ id: invoiceId, sessionId, type: 'invoice' }),
    ).rejects.toMatchObject({ code: 'DOCUMENT_NOT_IN_SESSION' })
  })

  it('pays without invoicing, with neither invoice nor receipt', async () => {
    const kit = await testBilling({
      plugins: [payments({ providers: [provider()] }), checkoutPortal(PAGE)],
    })
    closers.push(kit.close)
    const { sessionId } = await openOrder(kit.billing, {
      ...direct,
    })

    await expect(kit.billing.checkout.get({ sessionId })).resolves.toMatchObject({
      invoice: null,
      state: 'open',
    })
  })
})

describe('the application’s say on the page', () => {
  it('orders, renames and hides the buttons', async () => {
    const kit = await testBilling({
      plugins: [
        payments({ providers: [provider(), manualProvider({ id: 'sgc' })] }),
        checkoutPortal({
          options: (options) =>
            options
              .filter(({ provider: id }) => id === 'sgc')
              .map((option) => ({ ...option, label: 'Virement SGC' })),
          ...PAGE,
        }),
      ],
    })
    closers.push(kit.close)
    const { sessionId } = await openOrder(kit.billing, direct)

    await expect(kit.billing.checkout.get({ sessionId })).resolves.toMatchObject({
      options: [{ label: 'Virement SGC', provider: 'sgc' }],
    })
  })
})

describe('the page over HTTP', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reads and pays with the token of its link, and nothing without it', async () => {
    const { billing } = await start()
    const { sessionId, token } = await openOrder(billing, direct)
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      const request = new Request(new URL(path, 'https://clinique.example'), init)
      // Personne n'est connecté : le jeton suffit, Billing le vérifie.
      return await billing.$handler(request, { caller: null })
    })
    const client = checkoutHttpClient({ sessionId, token })

    await expect(client.get()).resolves.toMatchObject({ state: 'open' })
    await expect(client.pay(wire(sessionId, 30_000))).resolves.toMatchObject({
      status: 'processing',
    })
    await expect(client.get()).resolves.toMatchObject({ state: 'processing' })
    await expect(checkoutHttpClient({ sessionId, token: 'wrong' }).get()).rejects.toMatchObject({
      code: 'ACCESS_DENIED',
    })
    const other = await openOrder(billing, {
      ...direct,
      target: { id: 'o8', type: 'order' },
    })
    await expect(
      checkoutHttpClient({ sessionId: other.sessionId, token }).get(),
    ).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    // Un appelant qui se dit « session » n'ouvre rien sans jeton.
    await expect(
      billing.$as({ id: sessionId, type: 'checkout-session' }).checkout.get({ sessionId }),
    ).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
  })
})
