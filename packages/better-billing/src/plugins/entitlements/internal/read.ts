/** Vérifier un droit, dire ce qui est acquis et ce qui a été consommé. */
import type { QueryContext, Ref } from '../../../core/index.js'
import type { Answer, Right } from '../contract/index.js'
import { consumptions, seatPools } from '../repository/tables.js'
import type { Asked, Standing } from './holdings.js'
import { standing } from './holdings.js'
import { activeGrants, same, valuesOf } from './rows.js'
import { poolView } from './views.js'

const answerOf = ({ allowed, limit, remaining, used, value }: Standing): Answer => ({
  allowed,
  limit,
  remaining,
  used,
  value,
})

export const check = async (ctx: QueryContext, asked: Asked) =>
  answerOf(await standing(ctx.db, asked, ctx.now().toISOString()))

export const list = async (
  ctx: QueryContext,
  {
    beneficiary,
    customer,
    subscriptionId,
  }: {
    readonly beneficiary: Ref
    readonly customer: Ref
    readonly subscriptionId?: string | undefined
  },
) => {
  const at = ctx.now().toISOString()
  const active = await activeGrants(ctx.db, customer, at)
  const values = await valuesOf(
    ctx.db,
    active.filter(({ source }) => !subscriptionId || source === subscriptionId),
  )
  const listed = new Map(
    values.map(({ featureKey, productKey }) => [
      `${productKey}.${featureKey ?? ''}`,
      { feature: featureKey, product: productKey },
    ]),
  )
  const sorted = [...listed].sort(([first], [second]) => first.localeCompare(second))
  const standings = await Promise.all(
    sorted.map(async ([, { feature, product }]) => {
      const asked = {
        beneficiary,
        customer,
        feature: feature ?? undefined,
        product,
        subscriptionId,
      }
      return { feature, found: await standing(ctx.db, asked, at), product }
    }),
  )
  const rows: Right[] = standings
    .filter(({ found }) => found.allowed || found.type)
    .map(({ feature, found, product }) => {
      const { allocation, type } = found
      return { ...answerOf(found), allocation, feature, product, type }
    })
  return { rows }
}

export const listConsumptions = async (
  ctx: QueryContext,
  input: {
    readonly beneficiary: Ref
    readonly customer: Ref
    readonly limit: number
    readonly offset: number
    readonly subscriptionId?: string | undefined
  },
) => {
  const { beneficiary, customer, limit, offset, subscriptionId } = input
  // Le client qui se nomme lui-même lit les consommations de tout le monde.
  const where = {
    customer,
    ...(!same(beneficiary, customer) && { beneficiary }),
    ...(subscriptionId && { source: subscriptionId }),
  }
  const found = await ctx.db.list(consumptions, {
    limit,
    offset,
    sortBy: { direction: 'desc', field: 'createdAt' },
    where,
  })
  return {
    limit,
    offset,
    rows: found.map((line) => ({
      amount: line.amount,
      at: line.createdAt,
      beneficiary: line.beneficiary,
      feature: line.featureKey,
      operationKey: line.operationKey,
      product: line.productKey,
      status: line.status,
      subscriptionId: line.source && line.source !== 'manual' ? line.source : null,
    })),
    total: await ctx.db.count(consumptions, where),
  }
}

export const listSeatPools = async (
  ctx: QueryContext,
  { customer }: { readonly customer: Ref },
) => {
  const at = ctx.now().toISOString()
  const pools = await ctx.db.list(seatPools, {
    limit: 100,
    sortBy: { direction: 'asc', field: 'createdAt' },
    where: { customer },
  })
  return await Promise.all(pools.map((pool) => poolView(ctx.db, pool, at)))
}

export const customerOfPool = async (ctx: QueryContext, poolId: string) =>
  (await ctx.db.find(seatPools, { id: poolId }))?.customer ?? null
