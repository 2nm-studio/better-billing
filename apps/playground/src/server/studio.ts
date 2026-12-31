// Le produit « Studio » et ses plans : posés au premier scénario qui en a besoin.
import { billing } from './billing.js'
import { readJson, writeJson } from './store.js'

export const FEATURES = [
  { key: 'export', label: 'Export PDF', type: 'boolean' },
  { key: 'projects', label: 'Projets (communs à l’entreprise)', type: 'capacity' },
  { key: 'storage', label: 'Stockage en Mo (pot des places)', type: 'capacity' },
  { key: 'credits', label: 'Crédits IA du mois (par place)', type: 'consumable' },
] as const

interface Plans {
  readonly team: string
  readonly trial: string
}

const create = async (): Promise<Plans> => {
  await billing.catalog.createProduct({ key: 'studio', kind: 'service', name: 'Studio' })
  await Promise.all(
    FEATURES.map(({ key, label, type }) =>
      billing.catalog.addFeature({ key, name: { fr: label }, productKey: 'studio', type }),
    ),
  )
  await billing.catalog.publishProduct({ key: 'studio' })
  const monthly = { every: { count: 1, unit: 'month' }, visibility: 'public' } as const
  const team = await billing.subscriptions.createPlan({
    ...monthly,
    name: 'Studio Pro',
    per: 'seat',
    price: { amountMinor: 20_000, currency: 'XAF' },
    products: [
      {
        includes: {
          credits: { allocation: 'per-seat', reset: 'month', value: 20_000 },
          export: { allocation: 'per-seat', value: true },
          projects: { allocation: 'per-customer', value: 5 },
          storage: { allocation: 'per-seat-pooled', value: 1024 },
        },
        key: 'studio',
      },
    ],
    seats: { assignment: 'manual', reassignment: 'free' },
  })
  const free = await billing.subscriptions.createPlan({
    ...monthly,
    default: true,
    name: 'Découverte',
    price: { amountMinor: 0, currency: 'XAF' },
    products: [{ includes: { projects: { value: 1 } }, key: 'studio' }],
  })
  const trial = await billing.subscriptions.createPlan({
    ...monthly,
    fallbackPlanId: free.planId,
    name: 'Studio Solo',
    price: { amountMinor: 15_000, currency: 'XAF' },
    products: [{ includes: { export: { value: true }, projects: { value: 5 } }, key: 'studio' }],
    trial: {
      every: { count: 14, unit: 'day' },
      overrides: { studio: { export: { value: false }, projects: { value: 2 } } },
    },
  })
  return { team: team.planVersionId, trial: trial.planVersionId }
}

let creating: Promise<Plans> | undefined

export const plans = async (): Promise<Plans> => {
  const known = readJson<Plans | null>('studio.json', null)
  if (known) {
    return known
  }
  creating ??= create()
  const made = await creating
  writeJson('studio.json', made)
  return made
}
