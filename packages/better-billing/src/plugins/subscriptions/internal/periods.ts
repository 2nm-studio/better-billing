/** La vie d'une période : demandée, réglée une seule fois, ou annulée. */
import type { TransactionWriter } from '../../../core/index.js'
import {
  SubscriptionPeriodActivated,
  SubscriptionPeriodOpened,
  SubscriptionSeatsAdded,
} from '../contract/events.js'
import { periods, subscriptionRows } from '../repository/tables.js'
import { nextEnd } from './domain/period.js'
import { refusal } from './errors.js'
import type { PeriodRow, SubscriptionRow, VersionRow } from './views.js'
import { requireVersion, versionView } from './views.js'

/** Les périodes réglées qui courent encore : bien moins en pratique. */
const RUNNING = 100

export const subjectOf = (id: string) => ({ subject: `subscription/${id}` })

export const requireSubscription = async (
  tx: TransactionWriter,
  id: string,
): Promise<SubscriptionRow> => {
  const row = await tx.find(subscriptionRows, { id })
  if (!row) {
    throw refusal('SUBSCRIPTION_NOT_FOUND', id)
  }
  return row
}

export const runningPeriods = async (tx: TransactionWriter, subscriptionId: string, at: string) =>
  await tx.list(periods, {
    limit: RUNNING,
    where: { endsAt: { gt: at }, status: 'paid', subscriptionId },
  })

export const voidDue = async (tx: TransactionWriter, subscriptionId: string): Promise<void> => {
  await tx.updateMany(periods, {
    set: { dueKey: null, status: 'void' },
    where: { dueKey: subscriptionId },
  })
}

interface Settled {
  readonly at: string
  readonly reference: string | null
}

const markPaid = async (
  tx: TransactionWriter,
  period: PeriodRow,
  set: { readonly endsAt: string; readonly paymentReference: string | null; startsAt: string },
): Promise<PeriodRow> => {
  const paid = { ...set, dueKey: null, status: 'paid' } as const
  await tx.updateMany(periods, { set: paid, where: { id: period.id } })
  return { ...period, ...paid }
}

/** Le supplément de places : la date de fin ne bouge pas. */
const settleSeats = async (
  tx: TransactionWriter,
  subscription: SubscriptionRow,
  period: PeriodRow,
  { at, reference }: Settled,
): Promise<PeriodRow> => {
  const endsAt = subscription.paidUntil ?? at
  const added = period.quantity - subscription.quantity
  const { nextQuantity } = subscription
  const paid = await markPaid(tx, period, { endsAt, paymentReference: reference, startsAt: at })
  await tx.updateMany(subscriptionRows, {
    set: {
      nextQuantity: nextQuantity === null ? null : nextQuantity + added,
      quantity: period.quantity,
    },
    where: { id: subscription.id },
  })
  await tx.publish(
    SubscriptionSeatsAdded,
    {
      added,
      endsAt,
      periodId: period.id,
      quantity: period.quantity,
      startsAt: at,
      subscriber: subscription.subscriber,
      subscriptionId: subscription.id,
    },
    subjectOf(subscription.id),
  )
  return paid
}

/** Un changement de plan arrête ce qui courait et rend la période remplacée. */
const endRunning = async (
  tx: TransactionWriter,
  subscriptionId: string,
  at: string,
): Promise<string | null> => {
  const running = await runningPeriods(tx, subscriptionId, at)
  if (running.length === 0) {
    return null
  }
  await tx.updateMany(periods, {
    set: { endsAt: at },
    where: { id: { in: running.map(({ id }) => id) } },
  })
  const current = running.find(
    ({ kind, startsAt }) => kind !== 'seats' && startsAt !== null && startsAt <= at,
  )
  return current?.id ?? null
}

/** Payée avant le terme, la suite commence au terme ; sinon le jour du règlement. */
const datesOf = (
  subscription: SubscriptionRow,
  period: PeriodRow,
  version: VersionRow,
  at: string,
) => {
  const { anchorDay, paidUntil } = subscription
  const continuing = period.kind === 'renewal' && paidUntil !== null && paidUntil > at
  const startsAt = continuing ? paidUntil : at
  const day = (continuing && anchorDay) || new Date(startsAt).getUTCDate()
  const every = { count: version.everyCount, unit: version.everyUnit }
  return { anchorDay: day, endsAt: nextEnd(startsAt, every, day), startsAt }
}

const settleTerm = async (
  tx: TransactionWriter,
  subscription: SubscriptionRow,
  period: PeriodRow,
  { at, reference }: Settled,
): Promise<PeriodRow> => {
  const { plan, version } = await requireVersion(tx, period.planVersionId)
  const { anchorDay, endsAt, startsAt } = datesOf(subscription, period, version, at)
  const replacesPeriodId =
    period.kind === 'change' ? await endRunning(tx, subscription.id, at) : null
  const paid = await markPaid(tx, period, { endsAt, paymentReference: reference, startsAt })
  await tx.updateMany(subscriptionRows, {
    set: {
      anchorDay,
      nextQuantity: null,
      paidUntil: endsAt,
      planVersionId: version.id,
      quantity: period.quantity,
    },
    where: { id: subscription.id },
  })
  const { products } = await versionView(tx, plan, version)
  await tx.publish(
    SubscriptionPeriodActivated,
    {
      assignment: version.assignment,
      endsAt,
      kind: period.kind,
      periodId: period.id,
      perSeat: version.per === 'seat',
      planVersionId: version.id,
      products,
      quantity: period.quantity,
      reassignment: version.reassignment,
      replacesPeriodId,
      startsAt,
      subscriber: subscription.subscriber,
      subscriptionId: subscription.id,
    },
    subjectOf(subscription.id),
  )
  return paid
}

/** Ne s'applique qu'une fois : une période réglée est rendue telle quelle. */
export const settlePeriod = async (
  tx: TransactionWriter,
  period: PeriodRow,
  settled: Settled,
): Promise<PeriodRow> => {
  if (period.status === 'paid') {
    return period
  }
  if (period.status === 'void') {
    throw refusal('PERIOD_NOT_DUE', period.id)
  }
  const subscription = await requireSubscription(tx, period.subscriptionId)
  const settle = period.kind === 'seats' ? settleSeats : settleTerm
  return await settle(tx, subscription, period, settled)
}

interface Opening {
  readonly amountMinor: number
  readonly creditMinor: number
  readonly kind: PeriodRow['kind']
  readonly quantity: number
  readonly subscription: SubscriptionRow
  readonly version: VersionRow
}

/** Une période à 0 est réglée tout de suite. */
export const openPeriod = async (
  tx: TransactionWriter,
  { amountMinor, creditMinor, kind, quantity, subscription, version }: Opening,
  at: string,
): Promise<PeriodRow> => {
  const row = await tx.create(periods, {
    amountMinor,
    createdAt: at,
    creditMinor,
    currency: version.currency,
    dueKey: subscription.id,
    endsAt: null,
    kind,
    paymentReference: null,
    planVersionId: version.id,
    quantity,
    startsAt: null,
    status: 'due',
    subscriptionId: subscription.id,
  })
  await tx.publish(
    SubscriptionPeriodOpened,
    {
      amount: { amountMinor, currency: version.currency },
      kind,
      periodId: row.id,
      planVersionId: version.id,
      quantity,
      subscriber: subscription.subscriber,
      subscriptionId: subscription.id,
    },
    subjectOf(subscription.id),
  )
  return amountMinor === 0 ? await settlePeriod(tx, row, { at, reference: null }) : row
}
