/** Les plans et leurs versions : une version publiée ne change jamais. */

import type { Context, QueryContext, TransactionWriter } from '../../../core/index.js'
import type {
  IncludedFeature,
  IncludedProduct,
  ProductInclusion,
} from '../../catalog/contract/index.js'
import { getProduct, includeProduct } from '../../catalog/contract/index.js'
import type { DurationInput, Every, Money, Trial } from '../contract/schemas.js'
import {
  plans,
  subscriptionRows,
  trialFeatures,
  versionDurations,
  versionFeatures,
  versionProducts,
  versions,
} from '../repository/tables.js'
import { refusal } from './errors.js'
import type { PlanRow, VersionRow } from './views.js'
import { durationsOf, latestVersion, requireVersion, versionView } from './views.js'

export type Catalog = Context<typeof getProduct>

export interface Terms {
  readonly durations?: readonly DurationInput[] | undefined
  readonly every: Every
  readonly existingSubscribers: VersionRow['existingSubscribers']
  readonly fallbackPlanId?: string | null | undefined
  readonly per: VersionRow['per']
  readonly price: Money
  readonly products: readonly IncludedProduct[]
  readonly seats: Pick<VersionRow, 'assignment' | 'reassignment'>
  readonly trial?: ResolvedTrial | null | undefined
}

interface TrialFeature extends Omit<IncludedFeature, 'beyond'> {
  readonly featureKey: string
  readonly productKey: string
}

type ResolvedTrial = Pick<Trial, 'atEnd' | 'every'> & { readonly features: readonly TrialFeature[] }

export const checkCurrency = ({ currency }: Money): void => {
  if (!Intl.supportedValuesOf('currency').includes(currency)) {
    throw refusal('CURRENCY_UNKNOWN', currency)
  }
}

/** Les clés et les valeurs sont vérifiées au catalogue, avant toute écriture. */
export const include = async (
  ctx: Catalog,
  products: readonly ProductInclusion[],
  perSeat: boolean,
): Promise<IncludedProduct[]> => {
  if (new Set(products.map(({ key }) => key)).size !== products.length) {
    throw refusal('VALUE_INVALID', 'a product is listed twice')
  }
  const read = ctx.use(getProduct)
  return await Promise.all(
    products.map(async (sold) => includeProduct(await read({ key: sold.key }), sold, perSeat)),
  )
}

interface Change {
  readonly change: Trial['overrides'][string][string]
  readonly featureKey: string
  readonly found: Parameters<typeof includeProduct>[0]
  readonly perSeat: boolean
  readonly sold: IncludedProduct
}

/** Retirer ne demande que la feature ; le reste passe par la règle des inclus. */
const resolveChange = ({ change, featureKey, found, perSeat, sold }: Change): TrialFeature => {
  const productKey = sold.key
  const held = sold.includes[featureKey]
  const type = found?.features.find(({ key }) => key === featureKey)?.type
  if (change.value === false && type) {
    const allocation = held?.allocation ?? 'per-customer'
    return { allocation, featureKey, productKey, reset: null, type, value: false }
  }
  const asked = {
    allocation: change.allocation ?? held?.allocation,
    reset: change.reset ?? held?.reset ?? undefined,
    value: change.value,
  }
  const { includes } = includeProduct(
    found,
    { includes: { [featureKey]: asked }, key: productKey },
    perSeat,
  )
  const kept = includes[featureKey]
  if (!kept) {
    throw refusal('VALUE_INVALID', `${productKey}.${featureKey}`)
  }
  const { allocation, reset, type: kind, value } = kept
  return { allocation, featureKey, productKey, reset, type: kind, value }
}

/** Une différence se vérifie comme un inclus ; la répartition du plan reste. */
const resolveTrial = async (
  ctx: Catalog,
  trial: Trial | undefined,
  products: readonly IncludedProduct[],
  perSeat: boolean,
): Promise<ResolvedTrial | null> => {
  if (!trial) {
    return null
  }
  const read = ctx.use(getProduct)
  const resolved = await Promise.all(
    Object.entries(trial.overrides).map(async ([productKey, changes]) => {
      const sold = products.find(({ key }) => key === productKey)
      if (!sold) {
        throw refusal('VALUE_INVALID', `${productKey} is not sold by the plan`)
      }
      const found = await read({ key: productKey })
      return Object.entries(changes).map(([featureKey, change]) =>
        resolveChange({ change, featureKey, found, perSeat, sold }),
      )
    }),
  )
  return { atEnd: trial.atEnd, every: trial.every, features: resolved.flat() }
}

/** Un plan de repli est gratuit, sans essai et dans la même monnaie. */
export const requireFallback = async (db: QueryContext['db'], planId: string, currency: string) => {
  const plan = await db.find(plans, { id: planId })
  const version = plan ? await latestVersion(db, planId) : null
  const free = version?.amountMinor === 0 && version.currency === currency && !version.trialCount
  if (!(plan && version && free && plan.status === 'active')) {
    throw refusal('FALLBACK_NOT_ALLOWED', planId)
  }
  return { plan, version }
}

export const writeVersion = async (
  tx: TransactionWriter,
  plan: PlanRow,
  number: number,
  {
    durations,
    every,
    existingSubscribers,
    fallbackPlanId,
    per,
    price,
    products,
    seats,
    trial,
  }: Terms,
  at: string,
): Promise<VersionRow> => {
  const foreign = products
    .flatMap(({ includes }) => Object.values(includes))
    .some(({ beyond }) => beyond && beyond.currency !== price.currency)
  if (foreign) {
    throw refusal('VALUE_INVALID', 'a price beyond is in another currency than the plan')
  }
  const sold = durations ?? []
  if (new Set(sold.map(({ count }) => count)).size !== sold.length) {
    throw refusal('VALUE_INVALID', 'a duration is listed twice')
  }
  if (sold.some(({ count, installments }) => installments?.some((of) => count % of !== 0))) {
    throw refusal('VALUE_INVALID', 'installments must cover whole rhythms')
  }
  const version = await tx.create(versions, {
    ...seats,
    amountMinor: price.amountMinor,
    createdAt: at,
    currency: price.currency,
    everyCount: every.count,
    everyUnit: every.unit,
    existingSubscribers,
    fallbackPlanId: fallbackPlanId ?? null,
    number,
    per,
    planId: plan.id,
    trialCount: trial?.every.count ?? null,
    trialAtEnd: trial?.atEnd ?? null,
    trialUnit: trial?.every.unit ?? null,
  })
  if (trial && trial.features.length > 0) {
    await tx.createMany(
      trialFeatures,
      trial.features.map(({ value, ...feature }) => ({
        ...feature,
        planVersionId: version.id,
        value: JSON.stringify(value),
      })),
    )
  }
  if (sold.length > 0) {
    await tx.createMany(
      versionDurations,
      sold.map(({ count, discount, installments }) => ({
        count,
        discountType: discount?.type ?? null,
        discountValue:
          (discount?.type === 'fixed' ? discount.amountMinor : discount?.percent) ?? null,
        installments: installments ? JSON.stringify(installments) : null,
        planVersionId: version.id,
      })),
    )
  }
  await tx.createMany(
    versionProducts,
    products.map(({ key }) => ({ planVersionId: version.id, productKey: key })),
  )
  const features = products.flatMap(({ includes, key }) =>
    Object.entries(includes).map(([featureKey, { allocation, beyond, reset, type, value }]) => ({
      allocation,
      beyondMinor: beyond?.amountMinor ?? null,
      featureKey,
      planVersionId: version.id,
      productKey: key,
      reset,
      type,
      value: JSON.stringify(value),
    })),
  )
  if (features.length > 0) {
    await tx.createMany(versionFeatures, features)
  }
  return version
}

export const createPlan = async (
  ctx: Catalog,
  input: {
    readonly default?: boolean | undefined
    readonly durations?: readonly DurationInput[] | undefined
    readonly every: Every
    readonly fallbackPlanId?: string | undefined
    readonly name: string
    readonly per?: 'seat' | undefined
    readonly price: Money
    readonly products: readonly ProductInclusion[]
    readonly seats?: Terms['seats'] | undefined
    readonly trial?: Trial | undefined
    readonly visibility: PlanRow['visibility']
  },
) => {
  const { durations, every, fallbackPlanId, name, price, seats, visibility } = input
  checkCurrency(price)
  const per = input.per ?? null
  const products = await include(ctx, input.products, per === 'seat')
  const trial = await resolveTrial(ctx, input.trial, products, per === 'seat')
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    if (fallbackPlanId) {
      await requireFallback(tx, fallbackPlanId, price.currency)
    }
    if (input.default) {
      await tx.updateMany(plans, { set: { isDefault: false }, where: { isDefault: true } })
    }
    const plan = await tx.create(plans, {
      archivedAt: null,
      createdAt: at,
      isDefault: input.default ?? false,
      name,
      status: 'active',
      visibility,
    })
    const terms: Terms = {
      durations,
      every,
      existingSubscribers: 'keep',
      fallbackPlanId,
      per,
      price,
      products,
      seats: seats ?? { assignment: 'manual', reassignment: 'free' },
      trial,
    }
    return await versionView(tx, plan, await writeVersion(tx, plan, 1, terms, at))
  })
}

/** Les versions d'un plan : bien moins en pratique. */
const VERSIONS = 200

const requirePlan = async (db: QueryContext['db'], planId: string) => {
  const plan = await db.find(plans, { id: planId })
  const version = plan ? await latestVersion(db, planId) : null
  if (!(plan && version)) {
    throw refusal('PLAN_NOT_FOUND', planId)
  }
  return { plan, version }
}

/** On ne change pas la durée d'un abonné à sa place. */
const requireDurations = async (
  tx: TransactionWriter,
  planId: string,
  sold: readonly number[],
): Promise<void> => {
  const known = await tx.list(versions, { limit: VERSIONS, where: { planId } })
  const before = await Promise.all(known.map(({ id }) => durationsOf(tx, id)))
  const dropped = [...new Set(before.flat().map(({ count }) => count))].filter(
    (count) => !sold.includes(count),
  )
  const held = {
    cancelledAt: null,
    endedAt: null,
    planVersionId: { in: known.map(({ id }) => id) },
  }
  const used = await Promise.all(
    dropped.map(
      async (count) =>
        (await tx.find(subscriptionRows, { ...held, duration: count })) ??
        (count === 1 ? await tx.find(subscriptionRows, { ...held, duration: null }) : null),
    ),
  )
  const found = dropped.find((_, index) => used[index])
  if (found) {
    throw refusal('DURATION_IN_USE', `${found} is paid for by a subscriber`)
  }
}

/** La nouvelle version garde la façon de vendre : les places et leur règle. */
export const publishPlanVersion = async (
  ctx: Catalog,
  input: {
    readonly durations?: readonly DurationInput[] | undefined
    readonly every: Every
    readonly existingSubscribers: VersionRow['existingSubscribers']
    readonly fallbackPlanId?: string | undefined
    readonly planId: string
    readonly price: Money
    readonly products: readonly ProductInclusion[]
    readonly trial?: Trial | undefined
  },
) => {
  const { durations, every, existingSubscribers, fallbackPlanId, planId, price } = input
  checkCurrency(price)
  const known = await requirePlan(ctx.db, planId)
  if (known.version.currency !== price.currency) {
    throw refusal('CURRENCY_MISMATCH', `${price.currency} on ${known.version.currency}`)
  }
  const perSeat = known.version.per === 'seat'
  const products = await include(ctx, input.products, perSeat)
  const trial = await resolveTrial(ctx, input.trial, products, perSeat)
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    const { plan, version } = await requirePlan(tx, planId)
    const { assignment, per, reassignment } = version
    if (fallbackPlanId) {
      await requireFallback(tx, fallbackPlanId, price.currency)
    }
    if (existingSubscribers === 'move-at-renewal') {
      await requireDurations(tx, planId, durations?.map(({ count }) => count) ?? [1])
    }
    const terms: Terms = {
      durations,
      every,
      existingSubscribers,
      fallbackPlanId,
      per,
      price,
      products,
      seats: { assignment, reassignment },
      trial,
    }
    const next = await writeVersion(tx, plan, version.number + 1, terms, at)
    return await versionView(tx, plan, next)
  })
}

export const archivePlan = async (ctx: Context, { planId }: { readonly planId: string }) => {
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    const { plan, version } = await requirePlan(tx, planId)
    if (plan.status === 'active') {
      await tx.updateMany(plans, {
        set: { archivedAt: at, status: 'archived' },
        where: { id: planId },
      })
    }
    return await versionView(tx, { ...plan, status: 'archived' }, version)
  })
}

export const getPlanVersion = async (
  ctx: QueryContext,
  { planVersionId }: { readonly planVersionId: string },
) => {
  const found = await ctx.db.find(versions, { id: planVersionId })
  if (!found) {
    return null
  }
  const { plan, version } = await requireVersion(ctx.db, planVersionId)
  return await versionView(ctx.db, plan, version)
}

export const getDefaultPlan = async (ctx: QueryContext) => {
  const plan = await ctx.db.find(plans, { isDefault: true, status: 'active' })
  const version = plan ? await latestVersion(ctx.db, plan.id) : null
  return plan && version ? await versionView(ctx.db, plan, version) : null
}

const onSale = { status: 'active', visibility: 'public' } as const

export const getPublicPlan = async (ctx: QueryContext, { planId }: { readonly planId: string }) => {
  const plan = await ctx.db.find(plans, { ...onSale, id: planId })
  const version = plan ? await latestVersion(ctx.db, planId) : null
  return plan && version ? await versionView(ctx.db, plan, version) : null
}

export const listPublicPlans = async (
  ctx: QueryContext,
  { limit, offset }: { readonly limit: number; readonly offset: number },
) => {
  const found = await ctx.db.list(plans, {
    limit,
    offset,
    sortBy: { direction: 'asc', field: 'createdAt' },
    where: onSale,
  })
  const rows = await Promise.all(
    found.map(async (plan) => {
      const { version } = await requirePlan(ctx.db, plan.id)
      return await versionView(ctx.db, plan, version)
    }),
  )
  return { limit, offset, rows, total: await ctx.db.count(plans, onSale) }
}

/** Tous les plans, archivés et privés compris : pour l'équipe. */
export const listPlans = async (
  ctx: QueryContext,
  { limit, offset }: { readonly limit: number; readonly offset: number },
) => {
  const found = await ctx.db.list(plans, {
    limit,
    offset,
    sortBy: { direction: 'asc', field: 'createdAt' },
  })
  const versioned = await Promise.all(
    found.map(async (plan) => {
      const version = await latestVersion(ctx.db, plan.id)
      return version ? [await versionView(ctx.db, plan, version)] : []
    }),
  )
  return { limit, offset, rows: versioned.flat(), total: await ctx.db.count(plans) }
}
