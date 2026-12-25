// L'application de la page Abonnements : sa propre base, son produit et son plan.
import { createBilling } from '@2nm-studio/better-billing'
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { catalog } from '@2nm-studio/better-billing/catalog'
import { entitlements } from '@2nm-studio/better-billing/entitlements'
import { payments } from '@2nm-studio/better-billing/payments'
import { manualProvider } from '@2nm-studio/better-billing/payments/manual'
import { subscriptions } from '@2nm-studio/better-billing/subscriptions'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { clock } from '../composition/clock.js'
import { ddl } from './ddl.js'
import * as schema from './schema.js'

const client = new PGlite()
await client.exec(ddl)

export const billing = createBilling({
  advanced: { clock },
  database: drizzleAdapter(drizzle(client, { schema }), { provider: 'pg', schema }),
  plugins: [
    catalog(),
    payments({ providers: [manualProvider()] }),
    subscriptions(),
    entitlements(),
  ],
})

/** Les quatre types de feature, dans l'ordre où la page les montre. */
export const FEATURES = [
  { key: 'export', label: 'Export PDF', type: 'boolean' },
  { key: 'quality', label: 'Qualité des exports', type: 'value' },
  { key: 'projects', label: 'Projets (communs à la clinique)', type: 'capacity' },
  { key: 'storage', label: 'Stockage en Mo (pot des places)', type: 'capacity' },
  { key: 'credits', label: 'Crédits IA du mois (par place)', type: 'consumable' },
] as const

await billing.catalog.createProduct({ key: 'studio', kind: 'service', name: 'Studio' })
await Promise.all(
  FEATURES.map(({ key, type }) => billing.catalog.addFeature({ key, productKey: 'studio', type })),
)
await billing.catalog.publishProduct({ key: 'studio' })

export const plan = await billing.subscriptions.createPlan({
  every: { count: 1, unit: 'month' },
  name: 'Studio Pro',
  per: 'seat',
  price: { amountMinor: 20_000, currency: 'XAF' },
  products: [
    {
      includes: {
        credits: { allocation: 'per-seat', reset: 'month', value: 20_000 },
        export: { allocation: 'per-seat', value: true },
        quality: { allocation: 'per-seat', value: '1080p' },
        projects: { allocation: 'per-customer', value: 5 },
        storage: { allocation: 'per-seat-pooled', value: 1024 },
      },
      key: 'studio',
    },
  ],
  seats: { assignment: 'manual', reassignment: 'free' },
  visibility: 'public',
})
