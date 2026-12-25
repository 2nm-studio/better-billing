/** Les plans et leurs versions : une version publiée ne change jamais. */
import type { Context, QueryContext, TransactionWriter } from '../../../core/index.js'
import type { IncludedProduct, ProductInclusion } from '../../catalog/contract/index.js'
import { getProduct, includeProduct } from '../../catalog/contract/index.js'
import type { Every, Money } from '../contract/schemas.js'
import { plans, versionFeatures, versionProducts, versions } from '../repository/tables.js'
import { refusal } from './errors.js'
import type { PlanRow, VersionRow } from './views.js'
import { latestVersion, requireVersion, versionView } from './views.js'

export type Catalog = Context<typeof getProduct>

export interface Terms {
  readonly every: Every
  readonly existingSubscribers: VersionRow['existingSubscribers']
  readonly per: VersionRow['per']
  readonly price: Money
  readonly products: readonly IncludedProduct[]
  readonly seats: Pick<VersionRow, 'assignment' | 'reassignment'>
}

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

export const writeVersion = async (
  tx: TransactionWriter,
  plan: PlanRow,
  number: number,
  { every, existingSubscribers, per, price, products, seats }: Terms,
  at: string,
): Promise<VersionRow> => {
  const foreign = products
    .flatMap(({ includes }) => Object.values(includes))
    .some(({ beyond }) => beyond && beyond.currency !== price.currency)
  if (foreign) {
    throw refusal('VALUE_INVALID', 'a price beyond is in another currency than the plan')
  }
  const version = await tx.create(versions, {
    ...seats,
    amountMinor: price.amountMinor,
    createdAt: at,
    currency: price.currency,
    everyCount: every.count,
    everyUnit: every.unit,
    existingSubscribers,
    number,
    per,
    planId: plan.id,
  })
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
    readonly every: Every
    readonly name: string
    readonly per?: 'seat' | undefined
    readonly price: Money
    readonly products: readonly ProductInclusion[]
    readonly seats?: Terms['seats'] | undefined
    readonly visibility: PlanRow['visibility']
  },
) => {
  const { every, name, price, seats, visibility } = input
  checkCurrency(price)
  const per = input.per ?? null
  const products = await include(ctx, input.products, per === 'seat')
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    const plan = await tx.create(plans, {
      archivedAt: null,
      createdAt: at,
      name,
      status: 'active',
      visibility,
    })
    const terms: Terms = {
      every,
      existingSubscribers: 'keep',
      per,
      price,
      products,
      seats: seats ?? { assignment: 'manual', reassignment: 'free' },
    }
    return await versionView(tx, plan, await writeVersion(tx, plan, 1, terms, at))
  })
}

const requirePlan = async (db: QueryContext['db'], planId: string) => {
  const plan = await db.find(plans, { id: planId })
  const version = plan ? await latestVersion(db, planId) : null
  if (!(plan && version)) {
    throw refusal('PLAN_NOT_FOUND', planId)
  }
  return { plan, version }
}

/** La nouvelle version garde la façon de vendre : les places et leur règle. */
export const publishPlanVersion = async (
  ctx: Catalog,
  input: {
    readonly every: Every
    readonly existingSubscribers: VersionRow['existingSubscribers']
    readonly planId: string
    readonly price: Money
    readonly products: readonly ProductInclusion[]
  },
) => {
  const { every, existingSubscribers, planId, price } = input
  checkCurrency(price)
  const known = await requirePlan(ctx.db, planId)
  if (known.version.currency !== price.currency) {
    throw refusal('CURRENCY_MISMATCH', `${price.currency} on ${known.version.currency}`)
  }
  const products = await include(ctx, input.products, known.version.per === 'seat')
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    const { plan, version } = await requirePlan(tx, planId)
    const { assignment, per, reassignment } = version
    const terms: Terms = {
      every,
      existingSubscribers,
      per,
      price,
      products,
      seats: { assignment, reassignment },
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
