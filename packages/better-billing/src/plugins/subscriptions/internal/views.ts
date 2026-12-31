/** Relire les lignes sous la forme que le contrat promet. */

import type { QueryContext, Row } from '../../../core/index.js'
import type { IncludedFeature, IncludedProduct } from '../../catalog/contract/index.js'
import { includedValue } from '../../catalog/contract/index.js'
import type { Discount, Offer, Period, PlanVersion, Subscription } from '../contract/schemas.js'
import type { offers, subscriptionRows } from '../repository/tables.js'
import {
  periods,
  plans,
  trialFeatures,
  versionDurations,
  versionFeatures,
  versionProducts,
  versions,
} from '../repository/tables.js'
import { commitmentView } from './commitment.js'
import type { Sold } from './domain/money.js'
import { priceFor } from './domain/money.js'
import { statusAt } from './domain/period.js'
import { refusal } from './errors.js'

export type Db = QueryContext['db']
export type PlanRow = Row<(typeof plans)['fields']>
export type VersionRow = Row<(typeof versions)['fields']>
export type PeriodRow = Row<(typeof periods)['fields']>
export type SubscriptionRow = Row<(typeof subscriptionRows)['fields']>
export type OfferRow = Row<(typeof offers)['fields']>

/** Au-delà, une version ne se lit plus. */
const INCLUDED = 500

export const requireVersion = async (db: Db, planVersionId: string) => {
  const version = await db.find(versions, { id: planVersionId })
  const plan = version ? await db.find(plans, { id: version.planId }) : null
  if (!(version && plan)) {
    throw refusal('PLAN_NOT_FOUND', planVersionId)
  }
  return { plan, version }
}

export const latestVersion = async (db: Db, planId: string): Promise<VersionRow | null> => {
  const [latest] = await db.list(versions, {
    limit: 1,
    sortBy: { direction: 'desc', field: 'number' },
    where: { planId },
  })
  return latest ?? null
}

/** Les durées en vente d'une version ; aucune ligne : un seul rythme. */
export const durationsOf = async (db: Db, planVersionId: string): Promise<readonly Sold[]> => {
  const rows = await db.list(versionDurations, {
    limit: INCLUDED,
    sortBy: { direction: 'asc', field: 'count' },
    where: { planVersionId },
  })
  if (rows.length === 0) {
    return [{ count: 1, discount: null, installments: [1] }]
  }
  return rows.map(({ count, discountType, discountValue, installments: split }) => {
    const installments = split ? (JSON.parse(split) as number[]) : [1]
    if (discountValue === null || !discountType) {
      return { count, discount: null, installments }
    }
    const discount: Discount =
      discountType === 'fixed'
        ? { amountMinor: discountValue, type: discountType }
        : { percent: discountValue, type: discountType }
    return { count, discount, installments }
  })
}

const pricedDurations = async (db: Db, version: VersionRow) =>
  (await durationsOf(db, version.id)).map((sold) => {
    const amounts = priceFor(version, 1, sold)
    const perEveryMinor = Math.floor(amounts.totalMinor / sold.count)
    return { ...amounts, ...sold, installments: [...sold.installments], perEveryMinor }
  })

const productsOf = async (db: Db, planVersionId: string): Promise<IncludedProduct[]> => {
  const where = { planVersionId }
  const sold = await db.list(versionProducts, {
    limit: INCLUDED,
    sortBy: { direction: 'asc', field: 'productKey' },
    where,
  })
  const features = await db.list(versionFeatures, { limit: INCLUDED, where })
  const version = await db.find(versions, { id: planVersionId })
  const currency = version?.currency ?? ''
  return sold.map(({ productKey }) => {
    const includes: Record<string, IncludedFeature> = {}
    for (const row of features.filter((feature) => feature.productKey === productKey)) {
      includes[row.featureKey] = {
        beyond: row.beyondMinor === null ? null : { amountMinor: row.beyondMinor, currency },
        allocation: row.allocation,
        reset: row.reset,
        type: row.type,
        value: includedValue.parse(JSON.parse(row.value)),
      }
    }
    return { includes, key: productKey }
  })
}

const overridesOf = async (db: Db, planVersionId: string) => {
  const rows = await db.list(trialFeatures, { limit: INCLUDED, where: { planVersionId } })
  const overrides: NonNullable<PlanVersion['trial']>['overrides'] = {}
  for (const row of rows) {
    const product = overrides[row.productKey] ?? {}
    product[row.featureKey] = { value: includedValue.parse(JSON.parse(row.value)) }
    overrides[row.productKey] = product
  }
  return overrides
}

const trialOf = async (db: Db, version: VersionRow): Promise<PlanVersion['trial']> => {
  const { id, trialAtEnd, trialCount, trialUnit } = version
  return trialCount && trialAtEnd && trialUnit
    ? {
        atEnd: trialAtEnd,
        every: { count: trialCount, unit: trialUnit },
        overrides: await overridesOf(db, id),
      }
    : null
}

/** Les inclus du plan, corrigés par l'essai ; un essai ne facture aucun dépassement. */
export const trialProducts = async (
  db: Db,
  planVersionId: string,
  products: readonly IncludedProduct[],
): Promise<IncludedProduct[]> => {
  const rows = await db.list(trialFeatures, { limit: INCLUDED, where: { planVersionId } })
  return products.map(({ includes, key }) => {
    const merged = new Map(
      Object.entries(includes).map(([name, feature]) => [name, { ...feature, beyond: null }]),
    )
    for (const row of rows.filter(({ productKey }) => productKey === key)) {
      const value = includedValue.parse(JSON.parse(row.value))
      if (value === false) {
        merged.delete(row.featureKey)
      } else {
        const { allocation, reset, type } = row
        merged.set(row.featureKey, { allocation, beyond: null, reset, type, value })
      }
    }
    return { includes: Object.fromEntries(merged), key }
  })
}

/** La période d'essai qui court à cet instant. */
export const runningTrial = async (db: Db, subscriptionId: string, at: string) => {
  const found = await db.list(periods, {
    limit: 1,
    where: { endsAt: { gt: at }, kind: 'trial', startsAt: { lte: at }, subscriptionId },
  })
  return found[0] ?? null
}

export const versionView = async (
  db: Db,
  plan: PlanRow,
  version: VersionRow,
): Promise<PlanVersion> => ({
  durations: await pricedDurations(db, version),
  every: { count: version.everyCount, unit: version.everyUnit },
  existingSubscribers: version.existingSubscribers,
  fallbackPlanId: version.fallbackPlanId,
  name: plan.name,
  number: version.number,
  per: version.per,
  planId: plan.id,
  planStatus: plan.status,
  planVersionId: version.id,
  price: { amountMinor: version.amountMinor, currency: version.currency },
  products: await productsOf(db, version.id),
  seats: version.per
    ? { assignment: version.assignment, reassignment: version.reassignment }
    : null,
  trial: await trialOf(db, version),
  visibility: plan.visibility,
})

export const periodView = (row: PeriodRow): Period => ({
  amount: { amountMinor: row.amountMinor, currency: row.currency },
  creditMinor: row.creditMinor,
  discountMinor: row.discountMinor ?? 0,
  duration: row.duration ?? 1,
  endsAt: row.endsAt,
  id: row.id,
  installment:
    row.installmentIndex && row.installmentCount
      ? { index: row.installmentIndex, of: row.installmentCount }
      : null,
  kind: row.kind,
  paymentReference: row.paymentReference,
  quantity: row.quantity,
  startsAt: row.startsAt,
  status: row.status,
  subscriptionId: row.subscriptionId,
})

export const subscriptionView = async (
  db: Db,
  row: SubscriptionRow,
  at: Date,
): Promise<Subscription> => {
  const due = await db.find(periods, { dueKey: row.id })
  return {
    cancelledAt: row.cancelledAt,
    commitment: commitmentView(row),
    duePeriod: due ? periodView(due) : null,
    duration: row.duration ?? 1,
    id: row.id,
    nextPlanId: row.nextPlanId,
    nextQuantity: row.nextQuantity,
    overagesDue: (
      await db.list(periods, {
        limit: INCLUDED,
        sortBy: { direction: 'asc', field: 'createdAt' },
        where: { kind: 'overage', status: 'due', subscriptionId: row.id },
      })
    ).map(periodView),
    paidUntil: row.paidUntil,
    planVersionId: row.planVersionId,
    quantity: row.quantity,
    scheduled: row.nextVersionId
      ? {
          duration: row.nextDuration ?? 1,
          installments: row.nextInstallments ?? 1,
          planVersionId: row.nextVersionId,
        }
      : null,
    status: (await runningTrial(db, row.id, at.toISOString()))
      ? 'trialing'
      : statusAt(row.paidUntil, at),
    subscriber: row.subscriber,
  }
}

export const offerView = async (db: Db, row: OfferRow, at: Date): Promise<Offer> => {
  const { plan, version } = await requireVersion(db, row.planVersionId)
  const expired = row.status === 'open' && Date.parse(row.validUntil) <= at.getTime()
  return {
    id: row.id,
    plan: await versionView(db, plan, version),
    status: expired ? 'expired' : row.status,
    subscriber: row.subscriber,
    subscriptionId: row.subscriptionId,
    validUntil: row.validUntil,
  }
}
