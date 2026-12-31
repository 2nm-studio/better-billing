/** The admin portal is served by Billing, to whoever may open it (BB-29). */
import { branding } from '@2nm-studio/better-billing/branding'
import { catalog } from '@2nm-studio/better-billing/catalog'
import { checkoutPortal } from '@2nm-studio/better-billing/checkout-portal'
import { directory } from '@2nm-studio/better-billing/directory'
import { entitlements } from '@2nm-studio/better-billing/entitlements'
import { payments } from '@2nm-studio/better-billing/payments'
import { manualProvider } from '@2nm-studio/better-billing/payments/manual'
import { subscriptions } from '@2nm-studio/better-billing/subscriptions'
import { afterEach, describe, expect, it } from 'vitest'
import { testBilling } from '../../better-billing/tests/kit/index.js'
import { adminPortal } from '../src/index.js'

const SITE = 'https://clinic.example'
const staff = { id: 'sam', type: 'user' }
const stranger = { id: 'zoe', type: 'user' }
const NONCE = /script-src 'self' 'nonce-/u
const SCRIPT = /<script type="module" src="(?<src>[^"]+)"/u

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

interface Moved {
  readonly basePath?: string
  readonly name?: string
  readonly relativePath?: string
}

const start = async ({ basePath, name = 'Akwa Clinic', relativePath }: Moved = {}) => {
  const kit = await testBilling({
    authorize: ({ caller }) => caller.id === 'sam',
    publicUrl: SITE,
    ...(basePath && { basePath }),
    plugins: [
      branding({ brand: { name, primary: '#4338CA' } }),
      directory({}),
      adminPortal({ ...(relativePath && { relativePath }) }),
    ],
  })
  closers.push(kit.close)
  const open = async (path: string, caller: typeof staff | null = staff) =>
    await kit.billing.$handler(new Request(`${SITE}${path}`), { caller })
  return { open }
}

const awa = { emails: [{ address: 'awa@example.com' }], firstName: 'Awa', lastName: 'Ndiaye' }
const patient = {
  get: () => Promise.resolve(awa),
  kind: 'user' as const,
  label: { fr: 'Patient' },
  search: () =>
    Promise.resolve({
      items: [
        { ...awa, id: 'p-1' },
        { ...awa, id: 'p-2' },
        { ...awa, id: '8b83c4a2-64f0-4647-99bb-9993fb44ac86' },
      ],
    }),
}

const product = { Clé: 'seat', Genre: 'Service', Nom: 'Seat' }

const shop = async (authorize: (request: { action: string }) => boolean) => {
  const kit = await testBilling({
    authorize,
    publicUrl: SITE,
    plugins: [
      branding({ brand: { name: 'Akwa' } }),
      directory({ patient }),
      catalog(),
      subscriptions(),
      entitlements(),
      adminPortal(),
    ],
  })
  closers.push(kit.close)
  const url = `${SITE}/api/billing/admin`
  const ask = async (request: Request) => await kit.billing.$handler(request, { caller: staff })
  return {
    billing: kit.billing,
    open: async () => {
      const found = await ask(new Request(url, { headers: { 'x-admin-data': 'snapshot' } }))
      return await found.json()
    },
    post: async (body: object, origin: string) =>
      await ask(
        new Request(url, {
          body: JSON.stringify({ key: crypto.randomUUID(), ...body }),
          headers: { 'content-type': 'application/json', origin },
          method: 'POST',
        }),
      ),
  }
}

/** La valeur que le formulaire envoie pour la première Awa. */
const firstClient = async (open: () => Promise<unknown>) => {
  const { rows } = (await open()) as { rows: { clients: { Client: string }[] } }
  return rows.clients[0]?.Client
}

const snapshotOf = async (authorize: (request: { action: string }) => boolean) => {
  const kit = await testBilling({
    authorize,
    publicUrl: SITE,
    plugins: [branding({ brand: { name: 'Akwa Clinic' } }), directory({ patient }), adminPortal()],
  })
  closers.push(kit.close)
  const request = new Request(`${SITE}/api/billing/admin`, {
    headers: { 'x-admin-data': 'snapshot' },
  })
  const response = await kit.billing.$handler(request, { caller: staff })
  return await response.json()
}

describe('the admin portal', () => {
  it.each([
    [{}, '/api/billing/admin'],
    [{ relativePath: '/back-office' }, '/api/billing/back-office'],
    [{ basePath: '/counter' }, '/counter/admin'],
  ])('is served where it is mounted, with the brand and its script, %o', async (moved, address) => {
    const { open } = await start(moved)

    const response = await open(address)
    const html = await response.text()

    expect(response.status).toBe(200)
    expect(response.headers.get('content-security-policy')).toMatch(NONCE)
    expect(html).toContain('"name":"Akwa Clinic"')
    const { src = '' } = SCRIPT.exec(html)?.groups ?? {}
    await expect(open(src)).resolves.toHaveProperty('status', 200)
  })

  it('does not exist for someone who may not open it', async () => {
    const { open } = await start()

    await expect(open('/api/billing/admin', stranger)).resolves.toHaveProperty('status', 404)
    await expect(open('/api/billing/admin', null)).resolves.toHaveProperty('status', 401)
  })

  it('lists namesakes under their own name, each still its own client', async () => {
    const snapshot = await snapshotOf(() => true)
    const names = (snapshot.rows.clients as { Client: string }[]).map(({ Client }) => Client)

    expect(names.map((name) => name.replaceAll(/[\u2062\u2063]/gu, ''))).toStrictEqual([
      'Awa Ndiaye',
      'Awa Ndiaye',
      'Awa Ndiaye',
    ])
    expect(new Set(names).size).toBe(3)
    expect(snapshot.host.absent).toContain('invoicing')
    expect(snapshot.host.denied).toContain('invoicing.issue')
  })

  it('reads nothing the caller may not read', async () => {
    const snapshot = await snapshotOf(({ action }) => action === 'admin.open')

    expect(snapshot.rows.clients).toStrictEqual([])
    expect(snapshot.host.hidden).toContain('clients')
  })

  it('acts for the signed-in person, and shows what was written', async () => {
    const { open, post } = await shop(() => true)
    const answer = await post({ action: 'createProduct', values: product }, SITE)

    expect(answer.status).toBe(200)
    await expect(answer.json()).resolves.toMatchObject({ screen: 'catalogue' })
    await expect(open()).resolves.toMatchObject({
      rows: { catalogue: [expect.objectContaining({ Clé: 'seat', État: 'Brouillon' })] },
    })
  })

  it('says which field a gesture is missing instead of failing', async () => {
    const { post } = await shop(() => true)

    const answer = await post({ action: 'createProduct', values: {} }, SITE)

    expect(answer.status).toBe(422)
    await expect(answer.json()).resolves.toMatchObject({ message: expect.stringContaining('Clé') })
  })

  it('refuses a gesture from another site, or not allowed', async () => {
    const { post } = await shop(({ action }) => action !== 'catalog.manage')

    const foreign = await post({ action: 'createProduct', values: product }, 'https://evil.example')
    const denied = await post({ action: 'createProduct', values: product }, SITE)

    expect([foreign.status, denied.status]).toStrictEqual([403, 404])
  })

  it('does not let a brand name close the script that carries it', async () => {
    const { open } = await start({ name: '</script><b>' })

    const html = await (await open('/api/billing/admin')).text()

    expect(html).not.toContain('</script><b>')
  })

  it('sends the French name of a feature, else another one, else none', async () => {
    const { billing, open } = await shop(() => true)
    await billing.catalog.createProduct({ key: 'payroll', kind: 'service', name: 'Paie' })
    const names = [
      ['users', { en: 'Active users', fr: 'Utilisateurs actifs' }],
      ['export', { en: 'Export' }],
      ['api', undefined],
    ] as const
    await Promise.all(
      names.map(
        async ([key, name]) =>
          await billing.catalog.addFeature({ key, name, productKey: 'payroll', type: 'boolean' }),
      ),
    )

    const { rows } = (await open()) as {
      rows: { catalogue: { Fonctionnalités: { Clé: string; Nom?: string }[] }[] }
    }

    expect(
      Object.fromEntries(rows.catalogue[0]?.Fonctionnalités.map((f) => [f.Clé, f.Nom]) ?? []),
    ).toStrictEqual({ api: undefined, export: 'Export', users: 'Utilisateurs actifs' })
  })

  it('names a feature typed on screen, in French and in English', async () => {
    const { billing, open, post } = await shop(() => true)
    await billing.catalog.createProduct({ key: 'payroll', kind: 'service', name: 'Paie' })
    const added = async (values: object) =>
      await post({ action: 'addFeature', row: { key: 'payroll' }, values }, SITE)

    await added({
      Clé: 'users',
      'Nom anglais': 'Active users',
      Nom: 'Utilisateurs',
      Type: 'Oui ou non',
    })
    await added({ Clé: 'export', Nom: 'Export comptable', Type: 'Oui ou non' })

    await expect(billing.catalog.getProduct({ key: 'payroll' })).resolves.toMatchObject({
      features: expect.arrayContaining([
        expect.objectContaining({ key: 'users', name: { en: 'Active users', fr: 'Utilisateurs' } }),
        expect.objectContaining({
          key: 'export',
          name: { en: 'Export comptable', fr: 'Export comptable' },
        }),
      ]),
    })
    await expect(open()).resolves.toBeDefined()
  })

  it('renames a feature from the product page, and removes its unit', async () => {
    const { billing, open, post } = await shop(() => true)
    await billing.catalog.createProduct({ key: 'payroll', kind: 'service', name: 'Paie' })
    await billing.catalog.addFeature({
      key: 'users',
      productKey: 'payroll',
      type: 'capacity',
      unit: 'comptes',
    })

    const answer = await post(
      {
        action: 'updateFeature',
        row: { id: 'payroll', key: 'payroll' },
        values: { Clé: 'users', Nom: 'Utilisateurs', 'Nom anglais': 'Users', Unité: '' },
      },
      SITE,
    )

    expect(answer.status).toBe(200)
    await expect(open()).resolves.toMatchObject({
      rows: {
        catalogue: [
          {
            Fonctionnalités: [{ Clé: 'users', Nom: 'Utilisateurs', 'Nom anglais': 'Users' }],
          },
        ],
      },
    })
    await expect(billing.catalog.getProduct({ key: 'payroll' })).resolves.toMatchObject({
      features: [{ unit: null }],
    })
  })

  it('publishes a plan version that moves subscribers at renewal', async () => {
    const { open, post } = await shop(() => true)
    const terms = { Prix: 10_000, Rythme: 'Mois' }
    await post({ action: 'createProduct', values: product }, SITE)
    await post({ action: 'publishProduct', row: { key: 'seat' }, values: {} }, SITE)
    await post(
      {
        action: 'createPlan',
        products: [{ Clé: 'seat' }],
        values: { ...terms, Nom: 'Pro', Visibilité: 'Public' },
      },
      SITE,
    )
    const { rows } = await open()

    const answer = await post(
      {
        action: 'publishPlanVersion',
        products: [{ Clé: 'seat' }],
        row: { key: rows.plans[0]._.key },
        values: { ...terms, 'Abonnés actuels': 'Migrer au renouvellement' },
      },
      SITE,
    )

    expect(answer.status).toBe(200)
  })

  it('sells a plan for several durations and subscribes to one', async () => {
    const { open, post } = await shop(() => true)
    await post({ action: 'createProduct', values: product }, SITE)
    await post({ action: 'publishProduct', row: { key: 'seat' }, values: {} }, SITE)
    await post(
      {
        action: 'createPlan',
        products: [{ Clé: 'seat' }],
        values: {
          Durées: [
            { Durée: 1 },
            { Durée: 12, 'Type de remise': 'Montant', 'Valeur de remise': 20_000 },
          ],
          Nom: 'Pro',
          Prix: 10_000,
          Rythme: 'Mois',
          Visibilité: 'Public',
        },
      },
      SITE,
    )

    const answer = await post(
      {
        action: 'subscribe',
        values: { Client: await firstClient(open), Durée: 12, Version: 'Pro · 1' },
      },
      SITE,
    )

    expect(answer.status).toBe(200)
    await expect(open()).resolves.toMatchObject({
      rows: {
        abonnements: [expect.objectContaining({ Durée: 12 })],
        plans: [
          expect.objectContaining({
            Durées: [
              expect.objectContaining({ Durée: 1, Total: 10_000 }),
              expect.objectContaining({
                Durée: 12,
                Total: 100_000,
                'Type de remise': 'Montant',
                'Valeur de remise': 20_000,
              }),
            ],
          }),
        ],
      },
    })
  })

  it('shows on a subscription what it gives, and what was taken on it', async () => {
    const { billing, open } = await shop(() => true)
    await billing.catalog.createProduct({ key: 'hr', kind: 'service', name: 'RH' })
    await billing.catalog.addFeature({ key: 'accounts', productKey: 'hr', type: 'capacity' })
    await billing.catalog.publishProduct({ key: 'hr' })
    const plan = await billing.subscriptions.createPlan({
      every: { count: 1, unit: 'month' },
      name: 'Free',
      price: { amountMinor: 0, currency: 'XAF' },
      products: [{ includes: { accounts: { value: 5 } }, key: 'hr' }],
      visibility: 'public',
    })
    const customer = { id: 'p-1', type: 'patient' }
    await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      quantity: 1,
      subscriber: customer,
    })
    await billing.$processEvents()
    await billing.entitlements.consume({
      amount: 2,
      beneficiary: customer,
      customer,
      feature: 'accounts',
      operationKey: 'k-1',
      product: 'hr',
    })

    const { rows } = (await open()) as {
      rows: {
        abonnements: { _: { id: string }; Droits: object[] }[]
        consommations: { _: { subscriptionId: string } }[]
      }
    }

    const [held] = rows.abonnements
    expect(held?.Droits).toStrictEqual([
      // L'accès au produit, puis chacune de ses fonctionnalités.
      { Produit: 'hr', Valeur: true },
      { Fonctionnalité: 'accounts', Produit: 'hr', Utilisé: 2, Valeur: 5 },
    ])
    expect(rows.consommations[0]?._.subscriptionId).toBe(held?._.id)
  })

  it('sells a duration in several payments and shows what remains', async () => {
    const { open, post } = await shop(() => true)
    await post({ action: 'createProduct', values: product }, SITE)
    await post({ action: 'publishProduct', row: { key: 'seat' }, values: {} }, SITE)
    await post(
      {
        action: 'createPlan',
        products: [{ Clé: 'seat' }],
        values: {
          Durées: [{ Durée: 12, Échéances: '1, 12' }],
          Nom: 'Pro',
          Prix: 10_000,
          Rythme: 'Mois',
          Visibilité: 'Public',
        },
      },
      SITE,
    )

    const answer = await post(
      {
        action: 'subscribe',
        values: { Client: await firstClient(open), Échéances: 12, Version: 'Pro · 1' },
      },
      SITE,
    )

    expect(answer.status).toBe(200)
    await expect(open()).resolves.toMatchObject({
      rows: {
        abonnements: [
          expect.objectContaining({
            Périodes: [expect.objectContaining({ Échéance: '1 sur 12' })],
          }),
        ],
        plans: [
          expect.objectContaining({
            Durées: [expect.objectContaining({ Échéances: '1, 12' })],
          }),
        ],
      },
    })
  })
})

it('gives a new payment link from the list, to copy', async () => {
  const kit = await testBilling({
    authorize: () => true,
    publicUrl: SITE,
    plugins: [
      branding({ brand: { name: 'Akwa' } }),
      directory({}),
      payments({ providers: [manualProvider()] }),
      checkoutPortal({
        payables: {
          order: { get: () => ({ amountMinor: 500, currency: 'XAF' }), label: { fr: 'Commande' } },
        },
      }),
      adminPortal(),
    ],
  })
  closers.push(kit.close)
  const made = await kit.billing.checkout.createHostedSession({
    expiresInDays: 7,
    target: { id: 'o-1', type: 'order' },
  })

  const answer = await kit.billing.$handler(
    new Request(`${SITE}/api/billing/admin`, {
      body: JSON.stringify({
        action: 'renewSession',
        key: crypto.randomUUID(),
        row: { id: made.sessionId },
        values: {},
      }),
      headers: { 'content-type': 'application/json', origin: SITE },
      method: 'POST',
    }),
    { caller: staff },
  )
  const { url } = (await answer.json()) as { url: string }

  expect(url).toContain('/api/billing/checkout/')
  expect(url).not.toBe(made.url)
})

it('lists every way of paying that is set up', async () => {
  const kit = await testBilling({
    authorize: () => true,
    publicUrl: SITE,
    plugins: [
      branding({ brand: { name: 'Akwa' } }),
      directory({}),
      payments({ providers: [manualProvider()] }),
      adminPortal(),
    ],
  })
  closers.push(kit.close)

  const found = await kit.billing.$handler(
    new Request(`${SITE}/api/billing/admin`, { headers: { 'x-admin-data': 'snapshot' } }),
    { caller: staff },
  )
  const { rows } = (await found.json()) as { rows: { moyens: object[] } }

  expect(rows.moyens).toMatchObject([
    { Catégorie: 'Banque', Devises: 'Toutes', Nom: 'Virement', Prestataire: 'manual' },
  ])
})

const portalOf = async (options: Parameters<typeof adminPortal>[0]) => {
  const kit = await testBilling({
    authorize: ({ caller }) => caller.id === staff.id,
    publicUrl: SITE,
    plugins: [branding({ brand: { name: 'Akwa <Sud>' } }), directory({}), adminPortal(options)],
  })
  closers.push(kit.close)
  const open = async (caller: typeof staff | null) =>
    await kit.billing.$handler(
      new Request(`${SITE}/api/billing/admin`, { headers: { accept: 'text/html' } }),
      { caller },
    )
  return { open }
}

it.each([
  [{ id: 'eve', type: 'user' }, 404, 'Page introuvable ou accès refusé.'],
  [null, 401, 'Connectez-vous pour ouvrir cette page.'],
])('draws the refusal with a way back (%o)', async (caller, status, said) => {
  const { open } = await portalOf({ backUrl: '/dashboard' })

  const answer = await open(caller)
  const page = await answer.text()

  expect(answer.status).toBe(status)
  expect(page).toContain(said)
  expect(page).toContain('href="/dashboard"')
  expect(page).toContain('Akwa &lt;Sud&gt;')
})

it('goes back to the root unless told otherwise, or offers nothing', async () => {
  const usual = await portalOf({})
  const none = await portalOf({ backUrl: false })

  await expect((await usual.open(null)).text()).resolves.toContain('href="/"')
  await expect((await none.open(null)).text()).resolves.not.toContain('href=')
  await expect((await usual.open(staff)).text()).resolves.toContain('"backUrl":"/"')
})

it('refuses a way back that is not an address', () => {
  expect(() => adminPortal({ backUrl: 'javascript:alert(1)' })).toThrow('backUrl')
  expect(() => adminPortal({ backUrl: '//elsewhere.test' })).toThrow('backUrl')
})
