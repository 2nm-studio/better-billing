/** Relire les lignes sous la forme que le contrat promet. */
import type { QueryContext, Row } from '../../../core/index.js'
import type { IncludedFeature, IncludedProduct } from '../../catalog/contract/index.js'
import { includedValue } from '../../catalog/contract/index.js'
import type { Offer, Period, PlanVersion, Subscription } from '../contract/schemas.js'
import type { offers, subscriptionRows } from '../repository/tables.js'
import { periods, plans, versionFeatures, versionProducts, versions } from '../repository/tables.js'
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

export const versionView = async (
  db: Db,
  plan: PlanRow,
  version: VersionRow,
): Promise<PlanVersion> => ({
  every: { count: version.everyCount, unit: version.everyUnit },
  existingSubscribers: version.existingSubscribers,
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
  visibility: plan.visibility,
})

export const periodView = (row: PeriodRow): Period => ({
  amount: { amountMinor: row.amountMinor, currency: row.currency },
  creditMinor: row.creditMinor,
  endsAt: row.endsAt,
  id: row.id,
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
    duePeriod: due ? periodView(due) : null,
    id: row.id,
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
    status: statusAt(row.paidUntil, at),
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
