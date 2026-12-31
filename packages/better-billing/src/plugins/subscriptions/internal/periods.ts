/** La vie d'une période : demandée, réglée une seule fois, ou annulée. */
import type { TransactionWriter } from '../../../core/index.js'
import {
  SubscriptionPeriodActivated,
  SubscriptionPeriodOpened,
  SubscriptionSeatsAdded,
} from '../contract/events.js'
import { periods, subscriptionRows } from '../repository/tables.js'
import { NO_COMMITMENT, NOTHING_SCHEDULED } from './commitment.js'
import { endFor, priceFor, prorate, pushedEnd } from './domain/money.js'
import { nextEnd } from './domain/period.js'
import { refusal } from './errors.js'
import type { PeriodRow, SubscriptionRow, VersionRow } from './views.js'
import { durationsOf, requireVersion, trialProducts, versionView } from './views.js'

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

/** La valeur payée et non consommée à cet instant. */
export const creditOf = async (
  tx: TransactionWriter,
  subscriptionId: string,
  at: string,
): Promise<number> => {
  const running = await runningPeriods(tx, subscriptionId, at)
  let credit = 0
  for (const { amountMinor, creditMinor, endsAt, startsAt } of running) {
    if (startsAt && endsAt) {
      credit += prorate(amountMinor + creditMinor, { from: startsAt, to: endsAt }, at)
    }
  }
  return credit
}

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
  set: {
    readonly creditMinor?: number
    readonly endsAt: string
    readonly paymentReference: string | null
    readonly startsAt: string
  },
): Promise<PeriodRow> => {
  const paid = { ...set, dueKey: null, status: 'paid' } as const
  await tx.updateMany(periods, { set: paid, where: { id: period.id } })
  return { ...period, ...paid }
}

/** L'ancre du mois ne change que si l'échéance change de jour. */
const anchorFor = (anchorDay: number | null, before: string, after: string): number =>
  anchorDay && before.slice(0, 10) === after.slice(0, 10) ? anchorDay : new Date(after).getUTCDate()

/** Les places d'un engagement : le supplément est payé, les échéances à venir grossissent. */
const commitmentWithSeats = async (
  tx: TransactionWriter,
  subscription: SubscriptionRow,
  period: PeriodRow,
) => {
  const { commitmentPaid, commitmentPaidMinor, commitmentTotalMinor, installments } = subscription
  if (commitmentTotalMinor === null) {
    return {}
  }
  const { version } = await requireVersion(tx, period.planVersionId)
  const sold = (await durationsOf(tx, version.id)).find(({ count }) => count === period.duration)
  if (!sold) {
    return {}
  }
  const of = installments ?? 1
  const each = Math.floor(
    (priceFor(version, period.quantity, sold).totalMinor -
      priceFor(version, subscription.quantity, sold).totalMinor) /
      of,
  )
  // Le crédit reconduit par le supplément n'est pas un nouveau paiement.
  const settled = period.amountMinor
  return {
    commitmentPaidMinor: (commitmentPaidMinor ?? 0) + settled,
    commitmentTotalMinor: commitmentTotalMinor + settled + each * (of - (commitmentPaid ?? 0)),
  }
}

/** Des places confirmées : ce qui reste payé et le supplément courent jusqu'à la nouvelle échéance. */
const settleSeats = async (
  tx: TransactionWriter,
  subscription: SubscriptionRow,
  period: PeriodRow,
  { at, reference }: Settled,
): Promise<PeriodRow> => {
  const previousEndsAt = subscription.paidUntil ?? at
  const added = period.quantity - subscription.quantity
  const { nextQuantity } = subscription
  const creditMinor = await creditOf(tx, subscription.id, at)
  await endRunning(tx, subscription.id, at)
  const endsAt = pushedEnd(
    { added, quantity: period.quantity },
    { confirmedAt: at, paidUntil: previousEndsAt, requestedAt: period.createdAt },
  )
  const paid = await markPaid(tx, period, {
    creditMinor,
    endsAt,
    paymentReference: reference,
    startsAt: at,
  })
  const seats = await commitmentWithSeats(tx, subscription, period)
  await tx.updateMany(subscriptionRows, {
    set: {
      ...seats,
      anchorDay: anchorFor(subscription.anchorDay, previousEndsAt, endsAt),
      nextQuantity: nextQuantity === null ? null : nextQuantity + added,
      paidUntil: endsAt,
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
      previousEndsAt,
      quantity: period.quantity,
      startsAt: at,
      subscriber: subscription.subscriber,
      subscriptionId: subscription.id,
    },
    subjectOf(subscription.id),
  )
  return paid
}

/** Arrête ce qui courait et rend la période remplacée. */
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
  const current = running.find(({ startsAt }) => startsAt !== null && startsAt <= at)
  return current?.id ?? null
}

/** Les rythmes que couvre la période : toute la durée, ou la part d'une échéance. */
const rhythmsOf = ({ duration, installmentCount }: PeriodRow): number =>
  (duration ?? 1) / (installmentCount ?? 1)

/** Payée avant le terme, la suite commence au terme ; sinon le jour du règlement. */
const datesOf = (
  subscription: SubscriptionRow,
  period: PeriodRow,
  version: VersionRow,
  at: string,
) => {
  const { anchorDay, paidUntil } = subscription
  if (period.kind === 'trial') {
    const unit = version.trialUnit ?? 'day'
    const every = { count: version.trialCount ?? 1, unit }
    const endsAt = nextEnd(at, every, new Date(at).getUTCDate())
    // La suite reprend le jour où l'essai finit, pas celui où il a commencé.
    return { anchorDay: new Date(endsAt).getUTCDate(), endsAt, startsAt: at }
  }
  const continuing = period.kind === 'renewal' && paidUntil !== null && paidUntil >= at
  const startsAt = continuing ? paidUntil : at
  const day = (continuing && anchorDay) || new Date(startsAt).getUTCDate()
  const every = { count: version.everyCount * rhythmsOf(period), unit: version.everyUnit }
  return { anchorDay: day, endsAt: nextEnd(startsAt, every, day), startsAt }
}

/** L'engagement après le règlement d'une période de terme. */
const commitmentAfter = (subscription: SubscriptionRow, period: PeriodRow, creditMinor: number) => {
  if (period.kind === 'trial') {
    return {}
  }
  const { commitmentCreditMinor, commitmentTotalMinor, installmentCount } = period
  if (!installmentCount) {
    return { ...NO_COMMITMENT, ...NOTHING_SCHEDULED, installments: 1 }
  }
  const first = period.installmentIndex === 1
  const scheduled = first ? NOTHING_SCHEDULED : {}
  const settled = period.amountMinor + creditMinor
  return {
    ...scheduled,
    commitmentCreditMinor,
    commitmentPaid: first ? 1 : (subscription.commitmentPaid ?? 0) + 1,
    commitmentPaidMinor: first ? settled : (subscription.commitmentPaidMinor ?? 0) + settled,
    commitmentTotalMinor,
    installments: installmentCount,
  }
}

const settleTerm = async (
  tx: TransactionWriter,
  subscription: SubscriptionRow,
  period: PeriodRow,
  { at, reference }: Settled,
): Promise<PeriodRow> => {
  const { plan, version } = await requireVersion(tx, period.planVersionId)
  const dates = datesOf(subscription, period, version, at)
  const { startsAt } = dates
  let { anchorDay, endsAt } = dates
  let replacesPeriodId: string | null = null
  let { creditMinor } = period
  if (period.kind === 'change') {
    const durations = await durationsOf(tx, version.id)
    const sold = durations.find(({ count }) => count === (period.duration ?? 1))
    const whole = sold ? priceFor(version, period.quantity, sold).totalMinor : 0
    // Une échéance se convertit à sa part, sans le crédit reporté sur les suivantes.
    const price = period.installmentCount ? period.amountMinor + period.creditMinor : whole
    // Un plan gratuit ne convertit rien en jours : ce qui restait est abandonné.
    const unused = price > 0 ? await creditOf(tx, subscription.id, at) : 0
    creditMinor = period.installmentCount ? Math.min(unused, period.creditMinor) : unused
    const value = creditMinor + period.amountMinor
    if (price > 0 && value !== price) {
      const end = endFor(value, price, { from: startsAt, to: endsAt })
      anchorDay = anchorFor(anchorDay, endsAt, end)
      endsAt = end
    }
    replacesPeriodId = await endRunning(tx, subscription.id, at)
  }
  const paid = await markPaid(tx, period, {
    creditMinor,
    endsAt,
    paymentReference: reference,
    startsAt,
  })
  await tx.updateMany(subscriptionRows, {
    set: {
      anchorDay,
      duration: period.duration ?? 1,
      ...commitmentAfter(subscription, period, creditMinor),
      endedAt: null,
      // Une échéance d'un engagement résilié garde la suite prévue.
      nextPlanId: (period.installmentIndex ?? 1) > 1 ? subscription.nextPlanId : null,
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
      duration: period.kind === 'trial' ? 1 : rhythmsOf(period),
      endsAt,
      every: { count: version.everyCount, unit: version.everyUnit },
      kind: period.kind,
      periodId: period.id,
      perSeat: version.per === 'seat',
      planVersionId: version.id,
      products: period.kind === 'trial' ? await trialProducts(tx, version.id, products) : products,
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
  // Un dépassement réglé n'ouvre ni ne prolonge aucun droit.
  if (period.kind === 'overage') {
    const { at, reference } = settled
    return await markPaid(tx, period, {
      endsAt: at,
      paymentReference: reference,
      startsAt: at,
    })
  }
  const subscription = await requireSubscription(tx, period.subscriptionId)
  const settle = period.kind === 'seats' ? settleSeats : settleTerm
  return await settle(tx, subscription, period, settled)
}

interface Opening {
  readonly amountMinor: number
  readonly commitmentCreditMinor?: number | null
  readonly commitmentTotalMinor?: number | null
  readonly creditMinor: number
  readonly discountMinor: number
  readonly duration: number
  readonly installmentCount?: number | null
  readonly installmentIndex?: number | null
  readonly kind: PeriodRow['kind']
  readonly quantity: number
  readonly subscription: SubscriptionRow
  readonly version: VersionRow
}

/** Une période à 0 est réglée tout de suite. */
export const openPeriod = async (
  tx: TransactionWriter,
  {
    amountMinor,
    commitmentCreditMinor = null,
    commitmentTotalMinor = null,
    creditMinor,
    discountMinor,
    duration,
    installmentCount = null,
    installmentIndex = null,
    kind,
    quantity,
    subscription,
    version,
  }: Opening,
  at: string,
): Promise<PeriodRow> => {
  const row = await tx.create(periods, {
    amountMinor,
    claimId: null,
    commitmentCreditMinor,
    commitmentTotalMinor,
    createdAt: at,
    creditMinor,
    currency: version.currency,
    discountMinor,
    dueKey: subscription.id,
    duration,
    endsAt: null,
    installmentCount,
    installmentIndex,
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
      discountMinor,
      duration,
      installment:
        installmentIndex && installmentCount
          ? { index: installmentIndex, of: installmentCount }
          : null,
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

interface Overage {
  readonly amount: { readonly amountMinor: number; readonly currency: string }
  readonly claimId: string
  readonly subscriptionId: string
}

/** Un montant dû de plus, une seule fois par réclamation. */
export const openOverage = async (
  tx: TransactionWriter,
  { amount, claimId, subscriptionId }: Overage,
  at: string,
): Promise<void> => {
  if (await tx.find(periods, { claimId })) {
    return
  }
  const { planVersionId, quantity, subscriber } = await requireSubscription(tx, subscriptionId)
  const row = await tx.create(periods, {
    ...amount,
    claimId,
    commitmentCreditMinor: null,
    commitmentTotalMinor: null,
    createdAt: at,
    creditMinor: 0,
    discountMinor: 0,
    dueKey: null,
    duration: null,
    endsAt: null,
    installmentCount: null,
    installmentIndex: null,
    kind: 'overage',
    paymentReference: null,
    planVersionId,
    quantity,
    startsAt: null,
    status: 'due',
    subscriptionId,
  })
  await tx.publish(
    SubscriptionPeriodOpened,
    {
      amount,
      discountMinor: 0,
      duration: 1,
      installment: null,
      kind: 'overage',
      periodId: row.id,
      planVersionId,
      quantity,
      subscriber,
      subscriptionId,
    },
    subjectOf(subscriptionId),
  )
}
