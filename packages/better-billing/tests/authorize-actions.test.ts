/** Aucune action ne doit disparaître des types de `authorize` (BB-47). */
import { afterAll, describe, expect, it } from 'vitest'
import type { AuthorizeRequest } from '../src/core/index.js'
import { asyncapi } from '../src/plugins/api-reference/asyncapi.js'
import { openapi } from '../src/plugins/api-reference/openapi.js'
import { reference } from '../src/plugins/api-reference/reference.js'
import { auditor } from '../src/plugins/auditor/index.js'
import { catalog } from '../src/plugins/catalog/index.js'
import { checkoutPortal } from '../src/plugins/checkout-portal/index.js'
import { directory } from '../src/plugins/directory/index.js'
import { entitlements } from '../src/plugins/entitlements/index.js'
import { invoicing } from '../src/plugins/invoicing/index.js'
import { drizzleInvoicing } from '../src/plugins/invoicing/repository/drizzle/index.js'
import { notifications } from '../src/plugins/notifications/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { subscriptions } from '../src/plugins/subscriptions/index.js'
import { webhooks } from '../src/plugins/webhooks/index.js'
import { testBilling } from './kit/index.js'

const plugins = () =>
  [
    auditor(),
    catalog(),
    checkoutPortal({ page: '/pay', publicUrl: 'https://pay.example.com' }),
    directory({ user: { get: () => Promise.resolve(null) } }),
    entitlements(),
    invoicing({
      currencies: ['XAF'],
      defaultCurrency: 'XAF',
      issuer: { details: { name: 'Clinique' }, ref: { id: 'akwa', type: 'company' } },
      repository: { drizzle: drizzleInvoicing },
    }),
    notifications({ channels: [] }),
    payments({ providers: [manualProvider()] }),
    subscriptions(),
    webhooks(),
    openapi(),
    asyncapi(),
    reference(),
  ] as const

type Action = AuthorizeRequest<ReturnType<typeof plugins>>['action']

/** Une ligne manquante ou en trop est une erreur de type. */
const typed: Record<Action, true> = {
  'asyncapi.document': true,
  'auditor.read': true,
  'catalog.browse': true,
  'catalog.manage': true,
  'checkout.cancel': true,
  'checkout.create': true,
  'checkout.document': true,
  'checkout.get': true,
  'checkout.list': true,
  'checkout.pay': true,
  'checkout.renew': true,
  'directory.read': true,
  'directory.search': true,
  'entitlements.manage': true,
  'entitlements.read': true,
  'entitlements.seats': true,
  'entitlements.use': true,
  'invoicing.cancelQuote': true,
  'invoicing.convertQuote': true,
  'invoicing.createDraft': true,
  'invoicing.createQuoteDraft': true,
  'invoicing.discardDraft': true,
  'invoicing.discardQuote': true,
  'invoicing.get': true,
  'invoicing.getDocument': true,
  'invoicing.getQuote': true,
  'invoicing.issue': true,
  'invoicing.issueCreditNote': true,
  'invoicing.issueDebitNote': true,
  'invoicing.issueQuote': true,
  'invoicing.list': true,
  'invoicing.listQuotes': true,
  'invoicing.listRefunds': true,
  'invoicing.listSettlements': true,
  'invoicing.produceDocument': true,
  'invoicing.receivables': true,
  'invoicing.recordAdvance': true,
  'invoicing.recordPayment': true,
  'invoicing.recordRefund': true,
  'invoicing.replace': true,
  'invoicing.updateDraft': true,
  'invoicing.updateQuoteDraft': true,
  'invoicing.void': true,
  'openapi.document': true,
  'payments.declare': true,
  'payments.listMethods': true,
  'payments.read': true,
  'payments.record': true,
  'payments.validate': true,
  'reference.page': true,
  'subscriptions.browse': true,
  'subscriptions.change': true,
  'subscriptions.manage': true,
  'subscriptions.read': true,
  'subscriptions.subscribe': true,
  'webhooks.manage': true,
  'webhooks.read': true,
}

const closers: (() => Promise<void>)[] = []
afterAll(async () => await Promise.all(closers.map(async (close) => await close())))

describe('the actions of authorize', () => {
  it('are the same for TypeScript and for the running application', async () => {
    const kit = await testBilling({ plugins: plugins() })
    closers.push(kit.close)
    const published = new Set(kit.billing.$registry.actions.map(({ action }) => action))

    expect(new Set(Object.keys(typed))).toEqual(
      new Set([...published, 'asyncapi.document', 'openapi.document', 'reference.page']),
    )
  })
})
