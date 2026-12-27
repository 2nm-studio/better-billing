/** The admin portal is rendered on the server, as the caller (BB-29). */
import { branding } from '@2nm-studio/better-billing/branding'
import { catalog } from '@2nm-studio/better-billing/catalog'
import { directory } from '@2nm-studio/better-billing/directory'
import { invoicing } from '@2nm-studio/better-billing/invoicing'
import { payments } from '@2nm-studio/better-billing/payments'
import { manualProvider } from '@2nm-studio/better-billing/payments/manual'
import { afterEach, describe, expect, it } from 'vitest'
import { contacts, settings, stay } from '../../better-billing/tests/invoicing/settings.js'
import { testBilling } from '../../better-billing/tests/kit/index.js'
import { adminPortal } from '../src/index.js'

const SITE = 'https://clinic.example'
const staff = { id: 'sam', type: 'user' }
const reader = { id: 'rita', type: 'user' }
const stranger = { id: 'zoe', type: 'user' }
const NONCE = /script-src 'self' 'nonce-/u
const SCRIPT = /<script[^>]+type="module"[^>]+src="(?<src>[^"]+)"/u

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const awa = { emails: [{ address: 'awa@example.com' }], firstName: 'Awa', lastName: 'Ndiaye' }

const start = async (moved: { basePath?: string; relativePath?: string } = {}) => {
  const kit = await testBilling({
    authorize: ({ action, caller }) =>
      caller.id === 'sam' || (caller.id === 'rita' && action !== 'payments.validate'),
    publicUrl: SITE,
    ...(moved.basePath && { basePath: moved.basePath }),
    plugins: [
      branding({ brand: { name: 'Akwa Clinic', primary: '#4338CA' } }),
      directory({
        patient: {
          get: () => Promise.resolve(awa),
          kind: 'user',
          label: { fr: 'Patient' },
          search: () => Promise.resolve({ items: [{ ...awa, id: 'awa' }] }),
        },
      }),
      catalog(),
      payments({ providers: [manualProvider()] }),
      adminPortal({ ...(moved.relativePath && { relativePath: moved.relativePath }) }),
    ],
  })
  closers.push(kit.close)
  const { attemptId } = await kit.billing.payments.manual.declare({
    amountMinor: 25_000,
    currency: 'XAF',
    payer: { id: 'awa', type: 'patient' },
    reference: 'VIR-1',
    target: { id: 'o1', type: 'order' },
  })
  const open = async (path: string, caller: typeof staff | null = staff, init?: RequestInit) =>
    await kit.billing.$handler(new Request(`${SITE}${path}`, init), { caller })
  return { attemptId, billing: kit.billing, open }
}

describe('the admin portal', () => {
  it.each([
    [{}, '/api/billing/admin'],
    [{ relativePath: '/back-office' }, '/api/billing/back-office'],
    [{ basePath: '/counter' }, '/counter/admin'],
  ])('is rendered on the server where it is mounted, with %o', async (moved, address) => {
    const { billing, open } = await start(moved)

    const response = await open(`${address}/payments`)
    const html = await response.text()

    expect(response.status).toBe(200)
    expect(html).toContain('Akwa Clinic')
    expect(html).toContain('Awa Ndiaye')
    expect(html).toContain(`href="${address}/customers"`)
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(response.headers.get('content-security-policy')).toMatch(NONCE)
    const src = SCRIPT.exec(html)?.groups?.src ?? ''
    expect(billing.$registry.publicPaths).toContain(src)
  })

  it('opens only for those the policy lets in', async () => {
    const { open } = await start()

    expect((await open('/api/billing/admin', null)).status).toBe(401)
    expect((await open('/api/billing/admin', stranger)).status).toBe(404)
    expect((await open('/api/billing/admin/nowhere')).status).toBe(404)
  })

  it('hides what the caller may not do, and refuses it anyway', async () => {
    const { attemptId, billing, open } = await start()
    const send = async (caller: typeof staff) =>
      await open('/api/billing/admin/payments', caller, {
        body: new URLSearchParams({ attemptId, decision: 'confirm', provider: 'manual' }),
        headers: { origin: SITE },
        method: 'POST',
      })

    await expect((await open('/api/billing/admin/payments', staff)).text()).resolves.toContain(
      'Confirmer',
    )
    await expect((await open('/api/billing/admin/payments', reader)).text()).resolves.not.toContain(
      'Confirmer',
    )

    await send(reader)
    await expect(billing.payments.list({})).resolves.toMatchObject([{ status: 'processing' }])

    await send(staff)
    await expect(billing.payments.list({})).resolves.toMatchObject([{ status: 'succeeded' }])
  })

  it('lists what the other plugins hold, and leaves a removed section out', async () => {
    const { billing, open } = await start()
    await billing.catalog.createProduct({ key: 'room', kind: 'service', name: 'Private room' })

    const html = await (await open('/api/billing/admin/products')).text()

    expect(html).toContain('Private room')
    expect(html).toContain('href="/api/billing/admin/products"')
    expect(html).not.toContain('href="/api/billing/admin/subscriptions"')
    expect((await open('/api/billing/admin/subscriptions')).status).toBe(404)
  })

  it('cancels an open invoice from its list', async () => {
    const kit = await testBilling({
      authorize: () => true,
      publicUrl: SITE,
      plugins: [
        branding({ brand: { name: 'Akwa Clinic' } }),
        contacts(),
        invoicing(settings),
        adminPortal(),
      ],
    })
    closers.push(kit.close)
    await kit.billing.invoicing.issue({ ...stay, dueOn: '2027-01-31', idempotencyKey: 'a' })
    const [invoice] = await kit.billing.invoicing.list({ limit: 1 })
    const path = `${SITE}/api/billing/admin/invoices`

    const page = await kit.billing.$handler(new Request(path), { caller: staff })
    await expect(page.text()).resolves.toContain('Annuler la facture')
    const posted = new Request(path, {
      body: new URLSearchParams({ invoiceId: invoice?.invoiceId ?? '' }),
      headers: { origin: SITE },
      method: 'POST',
    })
    await kit.billing.$handler(posted, { caller: staff })

    await expect(kit.billing.invoicing.statusCounts({})).resolves.toStrictEqual([
      { count: 1, status: 'void' },
    ])
  })

  it('computes each chart on the server, only for whoever may see it', async () => {
    const { open } = await start()
    const chart = async (id: string, caller = staff) =>
      await open('/api/billing/admin', caller, { headers: { 'x-admin-data': `chart.${id}` } })

    await expect((await chart('payments')).json()).resolves.toStrictEqual({
      groups: [{ rows: [{ label: 'En vérification', value: 1 }], unit: null }],
    })
    expect((await chart('receivables')).status).toBe(404)
    expect((await chart('payments', stranger)).status).toBe(404)
    await expect((await open('/api/billing/admin')).text()).resolves.toContain('data-charts')
  })

  it('gives the browser the same data the server renders from', async () => {
    const { open } = await start()

    const response = await open('/api/billing/admin/payments', staff, {
      headers: { 'x-admin-data': 'payments' },
    })

    await expect(response.json()).resolves.toMatchObject({
      rows: [{ amountMinor: 25_000, payer: 'Awa Ndiaye', status: 'processing' }],
    })
  })
})
