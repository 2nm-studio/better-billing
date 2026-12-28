/** Ce qu'un client reçoit : à la main, ou quand une période est réglée. */
import type { Context, Ref, TransactionWriter } from '../../../core/index.js'
import type { IncludedProduct, ProductInclusion, ResetUnit } from '../../catalog/contract/index.js'
import { getProduct, includeProduct } from '../../catalog/contract/index.js'
import { grants, grantValues, seatPools } from '../repository/tables.js'
import { refusal } from './errors.js'
import { valuesOf } from './rows.js'
import { prune, seatListed } from './seats.js'

/** Une ligne d'accès par produit, puis une par feature. */
const writeValues = async (
  tx: TransactionWriter,
  grantId: string,
  products: readonly IncludedProduct[],
  renewing?: { readonly count: number; readonly unit: ResetUnit } | null,
): Promise<void> => {
  const rows = products.flatMap(({ includes, key }) => [
    {
      allocation: null,
      beyondCurrency: null,
      beyondMinor: null,
      featureKey: null,
      grantId,
      productKey: key,
      reset: null,
      resetCount: null,
      type: null,
      value: null,
    },
    ...Object.entries(includes).map(([featureKey, { allocation, beyond, reset, type, value }]) => ({
      allocation,
      beyondCurrency: beyond?.currency ?? null,
      beyondMinor: beyond?.amountMinor ?? null,
      featureKey,
      grantId,
      productKey: key,
      reset: reset ?? (type === 'consumable' ? (renewing?.unit ?? null) : null),
      resetCount: reset || type !== 'consumable' ? null : (renewing?.count ?? null),
      type,
      value: JSON.stringify(value),
    })),
  ])
  if (rows.length > 0) {
    await tx.createMany(grantValues, rows)
  }
}

export const grant = async (
  ctx: Context<typeof getProduct>,
  input: {
    readonly beneficiary?: Ref | undefined
    readonly customer: Ref
    readonly endsAt?: string | undefined
    readonly feature?: string | undefined
    readonly key: string
    readonly product: string
    readonly value?: boolean | number | string | undefined
  },
) => {
  const { beneficiary, customer, endsAt, feature, key, product, value = true } = input
  const inclusion: ProductInclusion = {
    includes: feature ? { [feature]: { value } } : {},
    key: product,
  }
  const found = await ctx.use(getProduct)({ key: product })
  const included = includeProduct(found, inclusion, false)
  const at = ctx.now().toISOString()
  const sourceKey = `manual|${key}`
  return await ctx.transaction(async (tx) => {
    const known = await tx.find(grants, { sourceKey })
    if (known) {
      return { grantId: known.id }
    }
    const row = await tx.create(grants, {
      anchorAt: at,
      beneficiary: beneficiary ?? null,
      createdAt: at,
      customer,
      endsAt: endsAt ? new Date(endsAt).toISOString() : null,
      firstSeat: 1,
      poolId: null,
      seats: 1,
      source: 'manual',
      sourceKey,
      startsAt: at,
    })
    await writeValues(tx, row.id, [included])
    return { grantId: row.id }
  })
}

export const revoke = async (ctx: Context, { grantId }: { readonly grantId: string }) => {
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    const found = await tx.find(grants, { id: grantId })
    if (!found) {
      throw refusal('GRANT_NOT_FOUND', grantId)
    }
    if (!found.endsAt || found.endsAt > at) {
      await tx.updateMany(grants, { set: { endsAt: at }, where: { id: grantId } })
    }
    return { grantId }
  })
}

interface Activated {
  readonly assignment: 'automatic' | 'manual'
  readonly duration: number
  readonly endsAt: string
  readonly every: { readonly count: number; readonly unit: ResetUnit }
  readonly kind: 'change' | 'first' | 'overage' | 'renewal' | 'seats' | 'trial'
  readonly periodId: string
  readonly perSeat: boolean
  readonly products: readonly IncludedProduct[]
  readonly quantity: number
  readonly reassignment: 'free' | 'period-end'
  readonly startsAt: string
  readonly subscriber: Ref
  readonly subscriptionId: string
}

const poolFor = async (
  tx: TransactionWriter,
  { assignment, reassignment, subscriber, subscriptionId }: Activated,
  at: string,
): Promise<string> => {
  const found = await tx.find(seatPools, { source: subscriptionId })
  if (found) {
    await tx.updateMany(seatPools, {
      set: { assignment, reassignment },
      where: { id: found.id },
    })
    return found.id
  }
  const row = await tx.create(seatPools, {
    assignment,
    createdAt: at,
    customer: subscriber,
    reassignment,
    source: subscriptionId,
  })
  return row.id
}

export const periodActivated = async (ctx: Context, data: Activated): Promise<void> => {
  const { endsAt, periodId, perSeat, products, quantity, startsAt, subscriber } = data
  const at = ctx.now().toISOString()
  await ctx.transaction(async (tx) => {
    if (await tx.find(grants, { sourceKey: periodId })) {
      return
    }
    // Un changement de plan arrête ce que l'ancien donnait.
    if (data.kind === 'change') {
      await tx.updateMany(grants, {
        set: { endsAt: startsAt },
        where: { endsAt: { gt: startsAt }, source: data.subscriptionId },
      })
    }
    const poolId = perSeat ? await poolFor(tx, data, at) : null
    const row = await tx.create(grants, {
      anchorAt: startsAt,
      beneficiary: null,
      createdAt: at,
      customer: subscriber,
      endsAt,
      firstSeat: 1,
      poolId,
      seats: quantity,
      source: data.subscriptionId,
      sourceKey: periodId,
      startsAt,
    })
    // Payé pour plusieurs rythmes, un quota se recharge quand même à chacun.
    await writeValues(tx, row.id, products, data.duration > 1 ? data.every : null)
    if (poolId) {
      await prune(tx, poolId, at)
      if (data.assignment === 'automatic') {
        await seatListed(tx, poolId, subscriber, at)
      }
    }
  })
}

interface SeatsAdded {
  readonly added: number
  readonly endsAt: string
  readonly periodId: string
  readonly previousEndsAt: string
  readonly quantity: number
  readonly startsAt: string
  readonly subscriber: Ref
  readonly subscriptionId: string
}

const termOf = async (tx: TransactionWriter, subscriptionId: string, at: string) => {
  const found = await tx.list(grants, {
    limit: 1,
    sortBy: { direction: 'desc', field: 'startsAt' },
    where: { firstSeat: 1, source: subscriptionId, startsAt: { lte: at } },
  })
  return found[0] ?? null
}

/**
 * Les places ajoutées reçoivent les inclus du terme en cours, et ce qui courait est
 * prolongé jusqu'à la nouvelle échéance. Le terme passé, toutes les places repartent.
 */
export const seatsAdded = async (ctx: Context, data: SeatsAdded): Promise<void> => {
  const { endsAt, periodId, previousEndsAt, quantity, startsAt, subscriber, subscriptionId } = data
  const running = previousEndsAt > startsAt
  const added = running ? data.added : quantity
  const at = ctx.now().toISOString()
  await ctx.transaction(async (tx) => {
    const term = await termOf(tx, subscriptionId, startsAt)
    if (!term?.poolId || (await tx.find(grants, { sourceKey: periodId }))) {
      return
    }
    if (running) {
      await tx.updateMany(grants, {
        set: { endsAt },
        where: { endsAt: previousEndsAt, source: subscriptionId },
      })
    }
    const row = await tx.create(grants, {
      anchorAt: running ? term.anchorAt : startsAt,
      beneficiary: null,
      createdAt: at,
      customer: subscriber,
      endsAt,
      firstSeat: quantity - added + 1,
      poolId: term.poolId,
      seats: added,
      source: subscriptionId,
      sourceKey: periodId,
      startsAt,
    })
    // Le pot fixe ne grandit pas avec les places : le terme le porte déjà.
    const values = await valuesOf(tx, [term])
    const perSeat = values.filter(({ allocation }) => !running || allocation !== 'per-customer')
    await tx.createMany(
      grantValues,
      perSeat.map(({ id: _id, grantId: _grantId, ...value }) => ({ ...value, grantId: row.id })),
    )
    if (!running) {
      await prune(tx, term.poolId, at)
    }
    const pool = await tx.find(seatPools, { id: term.poolId })
    if (pool?.assignment === 'automatic') {
      await seatListed(tx, term.poolId, subscriber, at)
    }
  })
}
