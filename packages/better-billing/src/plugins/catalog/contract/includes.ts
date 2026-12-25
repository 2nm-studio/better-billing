/** Ce qu'une feature peut recevoir : lu par tout plugin qui vend ou accorde un produit. */
import { z } from 'zod'
import { BillingError } from '../../../core/index.js'

export const featureType = z.enum(['boolean', 'capacity', 'consumable', 'value'])
export type FeatureType = z.infer<typeof featureType>

/** `per-seat` : chacun sa part ; `per-seat-pooled` : pot par place ; `per-customer` : pot fixe. */
export const allocation = z.enum(['per-seat', 'per-seat-pooled', 'per-customer'])
export type Allocation = z.infer<typeof allocation>

export const resetUnit = z.enum(['day', 'week', 'month', 'year'])
export type ResetUnit = z.infer<typeof resetUnit>

/** Le prix d'une unité au-delà de la quantité incluse : seulement pour un consommable. */
export const unitPrice = z.object({
  amountMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  currency: z.string().regex(/^[A-Z]{3}$/u, 'three uppercase letters'),
})

export const includedValue = z.union([z.boolean(), z.number().int().min(0), z.string().min(1)])

/** Ce que l'appelant écrit. */
export const productInclusion = z.object({
  includes: z
    .record(
      z.string().min(1),
      z.object({
        allocation: allocation.optional(),
        beyond: unitPrice.optional(),
        reset: resetUnit.optional(),
        value: includedValue,
      }),
    )
    .default({}),
  key: z.string().min(1),
})
export type ProductInclusion = z.infer<typeof productInclusion>

/** Ce qui est gardé : le type est recopié, le partage est toujours dit. */
export const includedFeature = z.object({
  allocation,
  beyond: unitPrice.nullable().default(null),
  reset: resetUnit.nullable(),
  type: featureType,
  value: includedValue,
})
export type IncludedFeature = z.infer<typeof includedFeature>

export const includedProduct = z.object({
  includes: z.record(z.string(), includedFeature),
  key: z.string(),
})
export type IncludedProduct = z.infer<typeof includedProduct>

interface Sold {
  readonly features: readonly { readonly key: string; readonly type: FeatureType }[]
  readonly key: string
  readonly status: string
}

const refusal = (code: string, detail: string): BillingError =>
  new BillingError(code, `${code}: ${detail}`)

const VALUE_CHECKS: Readonly<Record<FeatureType, (value: unknown) => boolean>> = {
  boolean: (value) => typeof value === 'boolean',
  capacity: (value) => typeof value === 'number',
  consumable: (value) => typeof value === 'number',
  value: (value) => typeof value === 'string',
}

const allocationOf = (
  asked: Allocation | undefined,
  type: FeatureType,
  perSeat: boolean,
  name: string,
): Allocation => {
  if (!perSeat) {
    if (asked && asked !== 'per-customer') {
      throw refusal('ALLOCATION_NOT_ALLOWED', `${name} has no seats`)
    }
    return 'per-customer'
  }
  if (!asked) {
    throw refusal('ALLOCATION_REQUIRED', name)
  }
  const pooled = asked === 'per-seat-pooled'
  if (pooled && (type === 'boolean' || type === 'value')) {
    throw refusal('ALLOCATION_NOT_ALLOWED', `${name} cannot be pooled`)
  }
  return asked
}

/** Vérifie les inclus d'un produit du catalogue. Une feature à `false` n'est pas incluse. */
export const includeProduct = (
  product: Sold | null,
  { includes, key }: ProductInclusion,
  perSeat: boolean,
): IncludedProduct => {
  if (!product) {
    throw refusal('PRODUCT_NOT_FOUND', key)
  }
  if (product.status !== 'published') {
    throw refusal('PRODUCT_NOT_PUBLISHED', key)
  }
  const types = new Map(product.features.map((feature) => [feature.key, feature.type]))
  const included: Record<string, IncludedFeature> = {}
  for (const [feature, { allocation: asked, beyond, reset, value }] of Object.entries(includes)) {
    const name = `${key}.${feature}`
    const type = types.get(feature)
    if (!type) {
      throw refusal('FEATURE_UNKNOWN', name)
    }
    if (!VALUE_CHECKS[type](value) || ((reset || beyond) && type !== 'consumable')) {
      throw refusal('VALUE_INVALID', name)
    }
    if (value !== false) {
      included[feature] = {
        allocation: allocationOf(asked, type, perSeat, name),
        beyond: beyond ?? null,
        reset: reset ?? null,
        type,
        value,
      }
    }
  }
  return { includes: included, key }
}
