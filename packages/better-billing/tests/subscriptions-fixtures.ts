/** Un éditeur avec sa paie, son studio, et une application qui encaisse à la main. */
import { catalog } from '../src/plugins/catalog/index.js'
import { entitlements } from '../src/plugins/entitlements/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { subscriptions } from '../src/plugins/subscriptions/index.js'
import type { TestClock, TestEvent } from './kit/index.js'
import { testBilling, testClock } from './kit/index.js'

export const acme = { id: 'org-1', type: 'company' }
/** Les personnes que l'application installe d'elle-même sur les places automatiques. */
export const staff = ['awa', 'bruno'].map((id) => ({ id, type: 'user' }))
export const other = { id: 'org-2', type: 'company' }
export const month = { count: 1, unit: 'month' } as const
export const xaf = (amountMinor: number) => ({ amountMinor, currency: 'XAF' })

const PREFIX = /^billing\./u
const VERSION = /\.v1$/u
const closers: (() => Promise<void>)[] = []

export const closeAll = async (): Promise<void> => {
  await Promise.all(closers.splice(0).map((close) => close()))
}

export const eventNames = (events: readonly TestEvent[]) =>
  events
    .map(({ type }) => type.replace(PREFIX, '').replace(VERSION, ''))
    .filter((type) => type.startsWith('subscription.'))

const compose = async (clock: TestClock) =>
  await testBilling({
    authorize: ({ action, caller, concerned }) =>
      action === 'subscriptions.browse' ||
      (concerned.length > 0 &&
        concerned.every(({ ref }) => ref.id === caller.id && ref.type === caller.type)),
    clock,
    plugins: [
      catalog(),
      payments({ providers: [manualProvider()] }),
      subscriptions(),
      entitlements({ beneficiariesOf: () => Promise.resolve(staff) }),
    ],
  })

export type App = Awaited<ReturnType<typeof compose>>['billing']

const feature = async (
  billing: App,
  productKey: string,
  key: string,
  type: 'boolean' | 'capacity' | 'consumable' | 'value',
) => {
  await billing.catalog.addFeature({ key, productKey, type })
}

const seed = async (billing: App) => {
  await billing.catalog.createProduct({ key: 'payroll', kind: 'service', name: 'payroll' })
  await billing.catalog.createProduct({ key: 'studio', kind: 'service', name: 'studio' })
  await feature(billing, 'payroll', 'employees', 'capacity')
  await feature(billing, 'payroll', 'stamp', 'boolean')
  await feature(billing, 'studio', 'credits', 'consumable')
  await feature(billing, 'studio', 'storage', 'capacity')
  await feature(billing, 'studio', 'projects', 'capacity')
  await billing.catalog.publishProduct({ key: 'payroll' })
  await billing.catalog.publishProduct({ key: 'studio' })
}

export const start = async (at = '2027-01-01T00:00:00Z') => {
  const clock = testClock(at)
  const kit = await compose(clock)
  closers.push(kit.close)
  await seed(kit.billing)
  return { ...kit, clock }
}

export const payrollPlan = async (billing: App, amountMinor = 50_000, name = 'Suite Pro') =>
  await billing.subscriptions.createPlan({
    every: month,
    name,
    price: xaf(amountMinor),
    products: [{ includes: { employees: { value: 50 }, stamp: { value: true } }, key: 'payroll' }],
    visibility: 'public',
  })

export const studioPlan = async (
  billing: App,
  seats: { assignment: 'automatic' | 'manual'; reassignment: 'free' | 'period-end' } = {
    assignment: 'manual',
    reassignment: 'free',
  },
) =>
  await billing.subscriptions.createPlan({
    every: month,
    name: 'Studio Pro',
    per: 'seat',
    price: xaf(20_000),
    products: [
      {
        includes: {
          credits: { allocation: 'per-seat', reset: 'month', value: 20_000 },
          projects: { allocation: 'per-customer', value: 5 },
          storage: { allocation: 'per-seat-pooled', value: 1024 },
        },
        key: 'studio',
      },
    ],
    seats,
    visibility: 'public',
  })

/** Payer au guichet : déclaré puis confirmé, comme le ferait l'application. */
export const pay = async (
  { billing }: { readonly billing: App },
  period: { readonly amount: { amountMinor: number; currency: string }; readonly id: string },
) => {
  const { attemptId } = await billing.payments.manual.declare({
    ...period.amount,
    payer: acme,
    reference: `ref-${period.id}`,
    target: { id: period.id, type: 'subscription-period' },
  })
  await billing.payments.manual.confirm({ attemptId })
  await billing.$processEvents()
}
