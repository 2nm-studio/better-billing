/** Les documents OpenAPI et AsyncAPI, et la page qui les affiche (BB-15). */
import { afterAll, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { notchPayProvider } from '../../notchpay/src/index.js'
import type { Plugin, Policy } from '../src/core/index.js'
import { contract, definePlugin } from '../src/core/index.js'
import { asyncapi } from '../src/plugins/api-reference/asyncapi.js'
import { openapi } from '../src/plugins/api-reference/openapi.js'
import { reference } from '../src/plugins/api-reference/reference.js'
import { catalog } from '../src/plugins/catalog/index.js'
import { checkout } from '../src/plugins/checkout/index.js'
import { entitlements } from '../src/plugins/entitlements/index.js'
import { invoicing } from '../src/plugins/invoicing/index.js'
import { notifications } from '../src/plugins/notifications/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { subscriptions } from '../src/plugins/subscriptions/index.js'
import { workflows } from '../src/plugins/workflows/index.js'
import { contacts, settings } from './invoicing/settings.js'
import { testBilling } from './kit/index.js'

const awa = { id: 'awa', type: 'user' }
const anyone = { action: 'shop.read' }
const Order = z.object({ id: z.string() })

const shopApi = contract('shop', 1, {
  tags: { quotes: { title: 'Devis' } },
  title: 'Boutique',
})
const get = shopApi.query('getOrder', {
  input: z.object({ full: z.boolean().optional(), orderId: z.string() }),
  output: Order,
  title: 'Lire une commande',
})
const quote = shopApi.command('quote', {
  description: 'Un **devis**.',
  input: z.object({ amount: z.number() }),
  output: Order,
  tag: 'quotes',
})
const hidden = shopApi.query('hidden', { input: z.object({}), output: z.unknown() })
const Quoted = shopApi.event('Quoted', {
  data: Order,
  tag: 'quotes',
  title: 'Devis émis',
  type: 'shop.quoted',
  version: 2,
})

const shop = () =>
  definePlugin(shopApi.define([get, quote, hidden, Quoted]), {
    commands: { quote: { access: anyone, handler: () => ({ id: '1' }), http: true } },
    queries: {
      getOrder: { access: anyone, handler: () => ({ id: '1' }), http: { path: 'orders/:orderId' } },
      hidden: { handler: () => ({}) },
    },
  })

interface Server {
  readonly $handler: (
    request: Request,
    options: { readonly caller: typeof awa },
  ) => Promise<Response>
}

const ask = async (billing: Server, path: string) =>
  await billing.$handler(new Request(`https://shop.test/api/billing/${path}`), { caller: awa })

const kits: { close: () => Promise<void> }[] = []
const compose = async (plugins: readonly Plugin[], fallback?: Policy) => {
  const kit = await testBilling(fallback ? { fallback, plugins } : { plugins })
  kits.push(kit)
  return kit.billing
}
const allowed = () => true
const all = () =>
  compose([shop(), openapi({ title: 'Clinique' }), asyncapi(), reference()], allowed)

afterAll(async () => {
  await Promise.all(kits.map((kit) => kit.close()))
})

describe('openapi', () => {
  it('describes the opened functions, grouped by plugin and tag', async () => {
    const document = await (await ask(await all(), 'openapi/document')).json()

    expect(document.openapi).toBe('3.2.0')
    expect(document.info.title).toBe('Clinique')
    expect(Object.keys(document.paths)).toStrictEqual([
      '/api/billing/shop/orders/{orderId}',
      '/api/billing/shop/quote',
    ])
    expect(document.paths['/api/billing/shop/orders/{orderId}'].get).toMatchObject({
      operationId: 'shop.getOrder',
      parameters: [
        { in: 'query', name: 'full', required: false },
        { in: 'path', name: 'orderId', required: true },
      ],
      summary: 'Lire une commande',
      tags: ['shop'],
    })
    const { post } = document.paths['/api/billing/shop/quote']
    expect(post).toMatchObject({ description: 'Un **devis**.', tags: ['shop.quotes'] })
    expect(post.requestBody.content['application/json'].schema.required).toStrictEqual(['amount'])
    expect(Object.keys(post.responses)).toStrictEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
      '415',
      '422',
      '500',
    ])
    // Sans tag, directement sous le plugin : aucun groupe « Général ».
    expect(document.tags).toStrictEqual([
      { name: 'shop', summary: 'Boutique' },
      { name: 'shop.quotes', parent: 'shop', summary: 'Devis' },
    ])
  })

  it('keeps only what include accepts, and declares the security given', async () => {
    const filtered = openapi({
      include: ({ kind }) => kind === 'command',
      security: { key: { in: 'header', name: 'x-key', type: 'apiKey' } },
    })
    const billing = await compose([shop(), filtered], allowed)
    const document = await (await ask(billing, 'openapi/document')).json()

    expect(Object.keys(document.paths)).toStrictEqual(['/api/billing/shop/quote'])
    expect(document.components.securitySchemes.key.name).toBe('x-key')
    expect(document.security).toStrictEqual([{ key: [] }])
  })
})

describe('asyncapi', () => {
  it('describes each event as a channel, a message and a send operation', async () => {
    const document = await (await ask(await all(), 'asyncapi/document')).json()

    expect(document.asyncapi).toBe('3.0.0')
    expect(document.channels['shop.quoted.v2'].address).toBe('shop.quoted.v2')
    expect(document.operations['shop.Quoted']).toMatchObject({
      action: 'send',
      channel: { $ref: '#/channels/shop.quoted.v2' },
      summary: 'Devis émis',
      tags: [{ name: 'shop.quotes' }],
    })
    const { payload } = document.components.messages['shop.Quoted']
    expect(payload.allOf[1].properties.data.required).toStrictEqual(['id'])
  })
})

describe('reference', () => {
  it('offers the installed documents only', async () => {
    const page = await (await ask(await all(), 'reference')).text()
    expect(page).toContain('/api/billing/openapi/document')
    expect(page).toContain('/api/billing/asyncapi/document')

    const script = '/scalar.js"><b>'
    const one = await compose([shop(), openapi(), reference({ script })], allowed)
    const response = await ask(one, 'reference')
    const html = await response.text()
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(html).not.toContain('asyncapi/document')
    expect(html).toContain('"agent":{"disabled":true}')
    expect(html).toContain('src="/scalar.js&quot;&gt;&lt;b&gt;"')
  })

  it('renders nothing without a policy', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const closed = await compose([shop(), openapi(), asyncapi(), reference()])
    const answers = await Promise.all(
      ['reference', 'openapi/document', 'asyncapi/document'].map((path) => ask(closed, path)),
    )
    expect(answers.map(({ status }) => status)).toStrictEqual([404, 404, 404])
    vi.restoreAllMocks()
  })
})

describe('with the official plugins', () => {
  it('lists the events of each composed plugin, and every schema reference resolves', async () => {
    const billing = await compose(
      [
        payments({ providers: [manualProvider({ id: 'counter' })] }),
        contacts(),
        invoicing(settings),
        openapi(),
        asyncapi(),
      ],
      allowed,
    )
    const events = await (await ask(billing, 'asyncapi/document')).json()
    const api = await (await ask(billing, 'openapi/document')).json()

    // Même seul, un prestataire a son sous-groupe.
    const record = api.paths['/api/billing/payments/counter/record'].post
    expect(record).toMatchObject({ summary: 'Noter un paiement reçu', tags: ['payments.counter'] })
    expect(Object.keys(events.operations)).toContain('payments.PaymentSucceeded')
    expect(Object.keys(events.operations).some((id) => id.startsWith('invoicing.'))).toBe(true)
    for (const document of [events, api]) {
      const references = [...JSON.stringify(document).matchAll(/"\$ref":"#\/(?<at>[^"]+)"/gu)]
      for (const { groups } of references) {
        const at = groups?.at ?? ''
        const found = at
          .split('/')
          .reduce((node: unknown, key) => Reflect.get(node as object, key), document)
        expect(found, at).toBeDefined()
      }
    }
  })

  it('gives each of several providers its own group', async () => {
    const providers = [manualProvider(), manualProvider({ id: 'counter' })]
    const billing = await compose([payments({ providers }), openapi()], allowed)
    const api = await (await ask(billing, 'openapi/document')).json()

    const record = api.paths['/api/billing/payments/counter/record'].post
    expect(record).toMatchObject({ summary: 'Noter un paiement reçu', tags: ['payments.counter'] })
    expect(api.paths['/api/billing/payments/get'].get.tags).toStrictEqual(['payments'])
    expect(api.tags).toContainEqual({
      name: 'payments.counter',
      parent: 'payments',
      summary: 'Counter',
    })
  })
})

describe('official titles', () => {
  it('titles every opened function and every event', async () => {
    const billing = await compose([
      payments({ providers: [manualProvider({ id: 'counter' })] }),
      contacts(),
      invoicing(settings),
      checkout({ url: 'https://shop.test/pay' }),
      notifications({ channels: [] }),
      workflows([]),
      catalog(),
      subscriptions(),
      entitlements(),
    ])
    const { contracts, events, routes } = billing.$registry
    const untitled = [
      ...routes.filter(({ title }) => !title).map(({ operation }) => operation),
      ...[...events.values()].filter(({ title }) => !title).map(({ type }) => type),
      ...[...contracts].filter(([, { title }]) => !title).map(([id]) => id),
    ]
    expect(untitled).toStrictEqual([])
  })
})

describe('the webhooks of the providers', () => {
  const providers = [
    manualProvider(),
    notchPayProvider({ publicKey: 'pk_test', webhookHashKey: 'hash' }),
    // Sans clé, rien n'est reçu : il n'a pas d'adresse.
    notchPayProvider({ id: 'silent', publicKey: 'pk_test' }),
  ]

  it('are published by the registry, one address per provider that receives', async () => {
    const billing = await compose([payments({ providers })])

    expect(billing.$registry.webhooks).toStrictEqual([
      { name: 'notchpay', path: '/api/billing/webhooks/payments/notchpay', plugin: 'payments' },
    ])
  })

  it('are listed in the OpenAPI document under payments, without a caller', async () => {
    const billing = await compose([payments({ providers }), openapi()], allowed)
    const document = (await (await ask(billing, 'openapi/document')).json()) as {
      paths: Partial<Record<string, { post?: { security?: unknown; tags: string[] } }>>
      tags: { name: string; parent?: string }[]
    }

    const received = document.paths['/api/billing/webhooks/payments/notchpay']?.post
    expect(received?.tags).toStrictEqual(['payments.webhooks'])
    expect(received?.security).toStrictEqual([])
    expect(document.tags).toContainEqual(
      expect.objectContaining({ name: 'payments.webhooks', parent: 'payments' }),
    )
  })
})

describe('the group of a provider', () => {
  it('is there even when it is the only one', async () => {
    const billing = await compose([payments({ providers: [manualProvider()] }), openapi()], allowed)
    const document = (await (await ask(billing, 'openapi/document')).json()) as {
      tags: { name: string; parent?: string }[]
    }

    expect(document.tags).toContainEqual(
      expect.objectContaining({ name: 'payments.manual', parent: 'payments' }),
    )
  })
})
