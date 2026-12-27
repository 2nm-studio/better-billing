/** Lire ses devis et ses factures depuis l'extérieur (BB-16). */
import { afterAll, describe, expect, it, vi } from 'vitest'
import { invoicing } from '../src/plugins/invoicing/index.js'
import { awa, contacts, settings, stay } from './invoicing/settings.js'
import { partiesOf, testBilling } from './kit/index.js'

const kits: { close: () => Promise<void> }[] = []
afterAll(async () => {
  await Promise.all(kits.map((kit) => kit.close()))
})

/** La règle de l'application : un patient agit sur ce qui le concerne. */
const start = async () => {
  const kit = await testBilling({
    authorize: (request) => partiesOf(request).some(({ id }) => id === request.caller.id),
    plugins: [contacts(), invoicing(settings)],
  })
  kits.push(kit)
  const issued = await kit.billing.invoicing.issue({
    ...stay,
    dueOn: '2027-01-31',
    idempotencyKey: 'a',
  })
  return { billing: kit.billing, invoiceId: issued.invoiceId }
}

const ask = async (
  billing: Awaited<ReturnType<typeof start>>['billing'],
  path: string,
  caller = awa,
  body?: unknown,
) => {
  const request = new Request(`https://shop.test/api/billing/invoicing/${path}`, {
    body: body ? JSON.stringify(body) : null,
    headers: body ? { 'content-type': 'application/json' } : {},
    method: body ? 'POST' : 'GET',
  })
  return await billing.$handler(request, { caller })
}

describe('counting invoices', () => {
  it('counts them by status, for whoever may list them all', async () => {
    const { billing, invoiceId } = await start()

    await expect(billing.invoicing.statusCounts({})).resolves.toStrictEqual([
      { count: 1, status: 'open' },
    ])
    await billing.invoicing.void({ invoiceId })
    await expect(billing.invoicing.statusCounts({})).resolves.toStrictEqual([
      { count: 1, status: 'void' },
    ])
    await expect(billing.$as(awa).invoicing.statusCounts({})).rejects.toMatchObject({
      code: 'ACCESS_DENIED',
    })
  })
})

describe('reading invoices over HTTP', () => {
  it('lets a customer list and read their own invoices only', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { billing, invoiceId } = await start()
    const other = { id: 'p-7', type: 'patient' }

    const list = await ask(billing, 'list', awa, { limit: 10, recipient: awa })
    await expect(list.json()).resolves.toMatchObject([{ invoiceId }])
    expect((await ask(billing, `get?invoiceId=${invoiceId}`)).status).toBe(200)
    expect((await ask(billing, `get?invoiceId=${invoiceId}`, other)).status).toBe(404)
    expect((await ask(billing, 'list', other, { limit: 10, recipient: awa })).status).toBe(404)
    // Sans destinataire, personne n'est concerné : réservé au personnel.
    expect((await ask(billing, 'list', awa, { limit: 10 })).status).toBe(404)
    vi.restoreAllMocks()
  })

  it('opens no command: writing stays on the server', async () => {
    const { billing } = await start()
    const { routes } = billing.$registry

    const own = routes.filter(({ plugin }) => plugin === 'invoicing')
    expect(own.map(({ operation }) => operation).sort()).toStrictEqual([
      'invoicing.get',
      'invoicing.getDocument',
      'invoicing.getQuote',
      'invoicing.list',
      'invoicing.listQuotes',
      'invoicing.listRefunds',
      'invoicing.listSettlements',
      'invoicing.receivables',
      'invoicing.settlementOfPayment',
    ])
    expect(own.every(({ kind }) => kind === 'query')).toBe(true)
  })
})
