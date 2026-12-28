/** Souscrire, renouveler, changer, résilier. */

import type { Context, QueryContext, Ref, TransactionWriter } from '../../../core/index.js'
import { SubscriptionCancelled, SubscriptionInstallmentOverdue } from '../contract/events.js'
import { periods, subscriptionRows, trials, versions } from '../repository/tables.js'
import {
  committed,
  firstOf,
  installmentsSold,
  NO_COMMITMENT,
  NOTHING_SCHEDULED,
  slice,
} from './commitment.js'
import { periodAt, priceFor, supplementFor } from './domain/money.js'
import { statusAt } from './domain/period.js'
import { refusal } from './errors.js'
import { inOrder } from './in-order.js'
import {
  creditOf,
  openPeriod,
  requireSubscription,
  runningPeriods,
  subjectOf,
  voidDue,
} from './periods.js'
import { requireFallback } from './plans.js'
import type { SubscriptionRow, VersionRow } from './views.js'
import {
  durationsOf,
  latestVersion,
  periodView,
  requireVersion,
  runningTrial,
  subscriptionView,
} from './views.js'

/** Les versions d'un plan : bien moins en pratique. */
const VERSIONS = 200

/** Les souscriptions arrivées au terme, traitées par passage. */
const DUE = 100

/** Seule la dernière version d'un plan public et actif se souscrit directement. */
const available = async (tx: TransactionWriter, planVersionId: string): Promise<VersionRow> => {
  const { plan, version } = await requireVersion(tx, planVersionId)
  const latest = await latestVersion(tx, plan.id)
  if (plan.visibility !== 'public' || plan.status !== 'active' || latest?.id !== version.id) {
    throw refusal('PLAN_NOT_AVAILABLE', planVersionId)
  }
  return version
}

/** La durée demandée, ou la seule en vente, ou un rythme. */
const soldBy = async (tx: TransactionWriter, version: VersionRow, wanted?: number) => {
  const durations = await durationsOf(tx, version.id)
  const [only] = durations
  const count = wanted ?? (durations.length === 1 ? only?.count : 1)
  const found = durations.find((sold) => sold.count === count)
  if (!found) {
    throw refusal('DURATION_NOT_SOLD', `${count}`)
  }
  return found
}

/** La durée tenue si la version la vend encore. */
const stillSold = async (tx: TransactionWriter, version: VersionRow, held: number) =>
  (await durationsOf(tx, version.id)).some(({ count }) => count === held) ? held : undefined

const checkQuantity = (version: VersionRow, quantity: number): void => {
  if (!version.per && quantity !== 1) {
    throw refusal('QUANTITY_NOT_SUPPORTED', 'the plan has no seats')
  }
}

/** Vrai la première fois seulement pour ce souscripteur et ce plan. */
const takeTrial = async (
  tx: TransactionWriter,
  { planId }: VersionRow,
  { id, subscriber }: SubscriptionRow,
  at: string,
): Promise<boolean> => {
  const key = JSON.stringify([subscriber.type, subscriber.id, planId])
  if (await tx.find(trials, { key })) {
    return false
  }
  await tx.create(trials, { createdAt: at, key, subscriptionId: id })
  return true
}

export const start = async (
  tx: TransactionWriter,
  version: VersionRow,
  {
    duration,
    installments: wanted,
    quantity,
    subscriber,
  }: {
    readonly duration?: number | undefined
    readonly installments?: number | undefined
    readonly quantity: number
    readonly subscriber: Ref
  },
  at: Date,
) => {
  checkQuantity(version, quantity)
  const now = at.toISOString()
  const sold = await soldBy(tx, version, duration)
  const installments = installmentsSold(sold, wanted)
  const subscription = await tx.create(subscriptionRows, {
    anchorDay: null,
    cancelledAt: null,
    createdAt: now,
    duration: sold.count,
    endedAt: null,
    installments,
    ...NO_COMMITMENT,
    ...NOTHING_SCHEDULED,
    nextPlanId: null,
    nextQuantity: null,
    paidUntil: null,
    planVersionId: version.id,
    quantity,
    subscriber,
  })
  const trial = Boolean(version.trialCount) && (await takeTrial(tx, version, subscription, now))
  const free = firstOf(version, quantity, { ...sold, discount: null }, 1)
  const opening = {
    ...(trial ? { ...free, amountMinor: 0 } : firstOf(version, quantity, sold, installments)),
    kind: trial ? 'trial' : 'first',
    quantity,
    subscription,
    version,
  } as const
  const period = await openPeriod(tx, opening, now)
  const current = await requireSubscription(tx, subscription.id)
  return { period: periodView(period), subscription: await subscriptionView(tx, current, at) }
}

export const subscribe = async (
  ctx: Context,
  input: {
    readonly duration?: number | undefined
    readonly installments?: number | undefined
    readonly planVersionId: string
    readonly quantity: number
    readonly subscriber: Ref
  },
) =>
  await ctx.transaction(async (tx) => {
    const version = await available(tx, input.planVersionId)
    return await start(tx, version, input, ctx.now())
  })

const stillOpen = async (tx: TransactionWriter, id: string): Promise<SubscriptionRow> => {
  const subscription = await requireSubscription(tx, id)
  if (subscription.cancelledAt) {
    throw refusal('SUBSCRIPTION_CANCELLED', id)
  }
  return subscription
}

/** Un supplément ou un changement jamais payé ne bloque plus une fois le terme passé. */
const freeToOpen = async (
  tx: TransactionWriter,
  { id, paidUntil }: SubscriptionRow,
  at: string,
): Promise<void> => {
  const due = await tx.find(periods, { dueKey: id })
  if (!due) {
    return
  }
  const stale = (due.kind === 'seats' || due.kind === 'change') && paidUntil && paidUntil <= at
  if (!stale) {
    throw refusal('PERIOD_ALREADY_DUE', id)
  }
  await voidDue(tx, id)
}

/** La version la plus récente qui déplace ses abonnés, sinon la leur. */
const renewalVersion = async (tx: TransactionWriter, planVersionId: string) => {
  const { plan, version } = await requireVersion(tx, planVersionId)
  const newer = await tx.list(versions, {
    limit: VERSIONS,
    sortBy: { direction: 'desc', field: 'number' },
    where: { number: { gt: version.number }, planId: plan.id },
  })
  return newer.find((next) => next.existingSubscribers === 'move-at-renewal') ?? version
}

/** Le nombre d'échéances tenu, s'il est encore en vente. */
const keptFrom = (
  sold: { readonly installments: readonly number[] },
  { installments }: SubscriptionRow,
): number | undefined =>
  sold.installments.includes(installments ?? 1) ? (installments ?? 1) : undefined

/** Un engagement en cours ne se quitte que pour un engagement qui vaut au moins autant. */
const mayLeave = (subscription: SubscriptionRow, totalMinor: number, later: boolean): void => {
  if (committed(subscription) && (later || totalMinor < (subscription.commitmentTotalMinor ?? 0))) {
    throw refusal('COMMITMENT_RUNNING', subscription.id)
  }
}

/** L'échéance qui suit, au prix et sur la version de l'engagement. */
const openInstallment = async (
  tx: TransactionWriter,
  subscription: SubscriptionRow,
  at: string,
) => {
  const { commitmentCreditMinor, commitmentPaid, commitmentPaidMinor, commitmentTotalMinor } =
    subscription
  const { version } = await requireVersion(tx, subscription.planVersionId)
  const terms = {
    creditMinor: commitmentCreditMinor ?? 0,
    of: subscription.installments ?? 1,
    paid: commitmentPaid ?? 0,
    paidMinor: commitmentPaidMinor ?? 0,
    totalMinor: commitmentTotalMinor ?? 0,
  }
  const due = slice(terms, subscription.duration ?? 1)
  const { quantity } = subscription
  const opening = { ...due, kind: 'renewal', quantity, subscription, version } as const
  return await openPeriod(tx, opening, at)
}

/** Une durée de plus, au nombre d'échéances tenu s'il est encore en vente. */
const openTerm = async (tx: TransactionWriter, subscription: SubscriptionRow, at: string) => {
  const { nextDuration, nextInstallments, nextVersionId } = subscription
  const version = nextVersionId
    ? (await requireVersion(tx, nextVersionId)).version
    : await renewalVersion(tx, subscription.planVersionId)
  const quantity = version.per ? (subscription.nextQuantity ?? subscription.quantity) : 1
  const sold = await soldBy(tx, version, nextDuration ?? subscription.duration ?? 1)
  const installments = installmentsSold(sold, nextInstallments ?? keptFrom(sold, subscription))
  const due = firstOf(version, quantity, sold, installments)
  const opening = { ...due, kind: 'renewal', quantity, subscription, version } as const
  return await openPeriod(tx, opening, at)
}

/** Ce que sera la durée suivante : `renew` l'ouvrira à la place de l'actuelle. */
export const scheduleChange = async (
  ctx: Context,
  input: {
    readonly duration?: number | undefined
    readonly installments?: number | undefined
    readonly planVersionId: string
    readonly subscriptionId: string
  },
) =>
  await ctx.transaction(async (tx) => {
    const subscription = await stillOpen(tx, input.subscriptionId)
    const version = await available(tx, input.planVersionId)
    const current = await requireVersion(tx, subscription.planVersionId)
    if (current.version.currency !== version.currency) {
      throw refusal('CURRENCY_MISMATCH', `${version.currency} on ${current.version.currency}`)
    }
    const held = subscription.duration ?? 1
    const sold = await soldBy(tx, version, input.duration ?? (await stillSold(tx, version, held)))
    const set = {
      nextDuration: sold.count,
      nextInstallments: installmentsSold(sold, input.installments ?? keptFrom(sold, subscription)),
      nextVersionId: version.id,
    }
    // La prochaine durée déjà demandée au prix d'avant n'a plus cours.
    const due = await tx.find(periods, { dueKey: subscription.id })
    if (due?.kind === 'renewal' && (due.installmentIndex ?? 1) === 1) {
      await voidDue(tx, subscription.id)
    }
    await tx.updateMany(subscriptionRows, { set, where: { id: subscription.id } })
    return await subscriptionView(tx, { ...subscription, ...set }, ctx.now())
  })

export const renew = async (
  ctx: Context,
  { subscriptionId }: { readonly subscriptionId: string },
) => {
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    const subscription = await requireSubscription(tx, subscriptionId)
    // Résiliée, elle doit encore ses échéances.
    const owes = committed(subscription)
    if (subscription.cancelledAt && !owes) {
      throw refusal('SUBSCRIPTION_CANCELLED', subscriptionId)
    }
    await freeToOpen(tx, subscription, at)
    if (!subscription.paidUntil) {
      throw refusal('SUBSCRIPTION_NOT_ACTIVE', subscriptionId)
    }
    const current = await requireVersion(tx, subscription.planVersionId)
    if (current.version.trialAtEnd === 'end' && (await runningTrial(tx, subscriptionId, at))) {
      throw refusal('TRIAL_ENDS', subscriptionId)
    }
    const open = owes ? openInstallment : openTerm
    return periodView(await open(tx, subscription, at))
  })
}

export const changePlan = async (
  ctx: Context,
  input: {
    readonly at: 'now' | 'period-end'
    readonly duration?: number | undefined
    readonly installments?: number | undefined
    readonly planVersionId: string
    readonly quantity?: number | undefined
    readonly subscriptionId: string
  },
) => {
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    const subscription = await stillOpen(tx, input.subscriptionId)
    if (!subscription.paidUntil) {
      throw refusal('SUBSCRIPTION_NOT_ACTIVE', subscription.id)
    }
    const version = await available(tx, input.planVersionId)
    const current = await requireVersion(tx, subscription.planVersionId)
    if (current.version.currency !== version.currency) {
      throw refusal('CURRENCY_MISMATCH', `${version.currency} on ${current.version.currency}`)
    }
    const quantity = input.quantity ?? (version.per ? subscription.quantity : 1)
    checkQuantity(version, quantity)
    const held = subscription.duration ?? 1
    const wanted = input.duration ?? (await stillSold(tx, version, held))
    const sold = await soldBy(tx, version, wanted ?? held).catch(async (error: unknown) => {
      if (wanted === undefined) {
        return await soldBy(tx, version)
      }
      throw error
    })
    const later = input.at === 'period-end'
    const installments = installmentsSold(sold, input.installments ?? keptFrom(sold, subscription))
    mayLeave(subscription, priceFor(version, quantity, sold).totalMinor, later)
    await voidDue(tx, subscription.id)
    // La suite d'un renouvellement : elle commence au terme, sans rien convertir.
    const credit = later ? 0 : await creditOf(tx, subscription.id, at)
    const due = firstOf(version, quantity, sold, installments, credit)
    const kind = later ? 'renewal' : 'change'
    return periodView(await openPeriod(tx, { ...due, kind, quantity, subscription, version }, at))
  })
}

const seatsOf = async (tx: TransactionWriter, id: string) => {
  const subscription = await stillOpen(tx, id)
  const { version } = await requireVersion(tx, subscription.planVersionId)
  if (!version.per) {
    throw refusal('QUANTITY_NOT_SUPPORTED', 'the plan has no seats')
  }
  return { subscription, version }
}

export const addSeats = async (
  ctx: Context,
  input: { readonly quantity: number; readonly subscriptionId: string },
) => {
  const now = ctx.now()
  const at = now.toISOString()
  return await ctx.transaction(async (tx) => {
    const { subscription, version } = await seatsOf(tx, input.subscriptionId)
    const { id, paidUntil } = subscription
    if (await runningTrial(tx, id, at)) {
      throw refusal('SUBSCRIPTION_IN_TRIAL', id)
    }
    const running = await runningPeriods(tx, id, at)
    const current = running.find(({ startsAt }) => startsAt !== null && startsAt <= at)
    if (
      !(paidUntil && current?.startsAt && current.endsAt) ||
      statusAt(paidUntil, now) !== 'active'
    ) {
      throw refusal('SUBSCRIPTION_NOT_ACTIVE', id)
    }
    if (await tx.find(periods, { dueKey: id })) {
      throw refusal('PERIOD_ALREADY_DUE', id)
    }
    const held = await requireVersion(tx, current.planVersionId)
    const sold = await soldBy(tx, version, subscription.duration ?? 1)
    const quantity = subscription.quantity + input.quantity
    const price = priceFor(version, quantity, sold)
    const before = priceFor(version, subscription.quantity, sold)
    // Sur un engagement, le supplément de la période en cours est celui d'une échéance.
    const added = Math.floor(
      (price.totalMinor - before.totalMinor) / (current.installmentCount ?? 1),
    )
    const window = current.installmentCount
      ? { from: current.startsAt, to: current.endsAt }
      : periodAt(
          { from: current.startsAt, to: current.endsAt },
          current.amountMinor + current.creditMinor,
          priceFor(
            held.version,
            current.quantity,
            await soldBy(tx, held.version, current.duration ?? 1),
          ).totalMinor,
        )
    const amountMinor = supplementFor(added, window, at, paidUntil)
    const opening = {
      amountMinor,
      creditMinor: 0,
      discountMinor: 0,
      duration: sold.count,
      kind: 'seats',
    } as const
    return periodView(await openPeriod(tx, { ...opening, quantity, subscription, version }, at))
  })
}

/** Prend effet au renouvellement, sans remboursement. */
export const removeSeats = async (
  ctx: Context,
  input: { readonly quantity: number; readonly subscriptionId: string },
) =>
  await ctx.transaction(async (tx) => {
    const { subscription } = await seatsOf(tx, input.subscriptionId)
    const { id, nextQuantity, quantity } = subscription
    const next = (nextQuantity ?? quantity) - input.quantity
    if (next < 1) {
      throw refusal('QUANTITY_NOT_SUPPORTED', `${next} seats`)
    }
    const due = await tx.find(periods, { dueKey: id })
    if (due?.kind === 'renewal') {
      await voidDue(tx, id)
    }
    await tx.updateMany(subscriptionRows, { set: { nextQuantity: next }, where: { id } })
    return await subscriptionView(tx, { ...subscription, nextQuantity: next }, ctx.now())
  })

/** La suite d'une résiliation : le repli du plan, sauf choix contraire. */
const chosenNext = async (
  tx: TransactionWriter,
  { paidUntil, planVersionId }: SubscriptionRow,
  chosen: string | null | undefined,
): Promise<string | null> => {
  const { version } = await requireVersion(tx, planVersionId)
  const next = chosen === undefined ? version.fallbackPlanId : chosen
  if (!next) {
    return null
  }
  if (next !== version.fallbackPlanId) {
    const { plan } = await requireFallback(tx, next, version.currency)
    if (plan.visibility !== 'public') {
      throw refusal('FALLBACK_NOT_ALLOWED', next)
    }
  }
  // Une souscription jamais réglée n'a pas de terme : rien ne la suivra.
  return paidUntil ? next : null
}

export const cancel = async (
  ctx: Context,
  {
    fallbackPlanId,
    subscriptionId,
  }: { readonly fallbackPlanId?: string | null | undefined; readonly subscriptionId: string },
) => {
  const now = ctx.now()
  const at = now.toISOString()
  return await ctx.transaction(async (tx) => {
    const subscription = await requireSubscription(tx, subscriptionId)
    if (subscription.cancelledAt) {
      return await subscriptionView(tx, subscription, now)
    }
    const nextPlanId = await chosenNext(tx, subscription, fallbackPlanId)
    // Une échéance d'un engagement reste due.
    const due = await tx.find(periods, { dueKey: subscriptionId })
    if ((due?.installmentIndex ?? 1) === 1) {
      await voidDue(tx, subscriptionId)
    }
    const set = { ...NOTHING_SCHEDULED, cancelledAt: at, endedAt: null, nextPlanId }
    await tx.updateMany(subscriptionRows, { set, where: { id: subscriptionId } })
    const { paidUntil, subscriber } = subscription
    await tx.publish(
      SubscriptionCancelled,
      { paidUntil, subscriber, subscriptionId },
      subjectOf(subscriptionId),
    )
    return await subscriptionView(tx, { ...subscription, ...set }, now)
  })
}

/** Ouvre au terme la période d'un plan : à 0, elle est réglée aussitôt. */
const follow = async (
  tx: TransactionWriter,
  subscription: SubscriptionRow,
  version: VersionRow,
  at: string,
): Promise<void> => {
  const { id, nextQuantity, quantity: held } = subscription
  const quantity = version.per ? (nextQuantity ?? held) : 1
  await voidDue(tx, id)
  await tx.updateMany(subscriptionRows, { set: { cancelledAt: null }, where: { id } })
  const durations = await durationsOf(tx, version.id)
  const sold = durations.find(({ count }) => count === (subscription.duration ?? 1)) ?? durations[0]
  if (!sold) {
    return
  }
  const opening = { ...firstOf(version, quantity, sold, 1), kind: 'renewal', quantity } as const
  await openPeriod(tx, { ...opening, subscription, version }, at)
}

/** La dernière version d'un plan de repli ; `null` s'il a été archivé. */
const fallbackVersion = async (tx: TransactionWriter, planId: string | null) => {
  const latest = planId ? await latestVersion(tx, planId) : null
  if (!latest) {
    return null
  }
  const { plan } = await requireVersion(tx, latest.id)
  return plan.status === 'active' ? latest : null
}

/** L'accès s'arrête ; l'échéance attend et le reste dû s'annonce. */
const overdue = async (tx: TransactionWriter, subscription: SubscriptionRow, at: string) => {
  const { commitmentPaid, commitmentPaidMinor, commitmentTotalMinor, id } = subscription
  const due = await tx.find(periods, { dueKey: id })
  if (due && due.kind !== 'renewal') {
    await voidDue(tx, id)
  }
  if (due?.kind !== 'renewal') {
    await openInstallment(tx, subscription, at)
  }
  const { version } = await requireVersion(tx, subscription.planVersionId)
  await tx.publish(
    SubscriptionInstallmentOverdue,
    {
      of: subscription.installments ?? 1,
      paid: commitmentPaid ?? 0,
      remaining: {
        amountMinor: (commitmentTotalMinor ?? 0) - (commitmentPaidMinor ?? 0),
        currency: version.currency,
      },
      subscriber: subscription.subscriber,
      subscriptionId: id,
    },
    subjectOf(id),
  )
}

/**
 * La règle de fin d'une souscription arrivée au terme : suite d'une résiliation,
 * plan de repli, renouvellement d'un plan gratuit ou période à payer après un essai.
 */
const endTerm = async (tx: TransactionWriter, id: string, at: string): Promise<void> => {
  const subscription = await requireSubscription(tx, id)
  const { cancelledAt, endedAt, nextPlanId, paidUntil, planVersionId } = subscription
  if (!paidUntil || paidUntil > at || endedAt) {
    return
  }
  const stop = async () => {
    await tx.updateMany(subscriptionRows, { set: { endedAt: at }, where: { id } })
  }
  if (committed(subscription)) {
    await stop()
    await overdue(tx, subscription, at)
    return
  }
  const { version } = await requireVersion(tx, planVersionId)
  const trial = await tx.find(periods, { endsAt: paidUntil, kind: 'trial', subscriptionId: id })
  const ends = Boolean(cancelledAt) || (Boolean(trial) && version.trialAtEnd === 'end')
  if (!ends && version.amountMinor === 0) {
    await follow(tx, subscription, await renewalVersion(tx, version.id), paidUntil)
    return
  }
  const next = await fallbackVersion(tx, cancelledAt ? nextPlanId : version.fallbackPlanId)
  if (next) {
    await follow(tx, subscription, next, paidUntil)
    return
  }
  // Un essai à faire payer laisse une période à régler.
  if (!ends && trial && !(await tx.find(periods, { dueKey: id }))) {
    await openTerm(tx, subscription, at)
  }
  await stop()
}

/** Une transaction par souscription : l'échec de l'une n'arrête pas les autres. */
export const endTerms = async (ctx: Context): Promise<void> => {
  const at = ctx.now().toISOString()
  const due = await ctx.db.list(subscriptionRows, {
    limit: DUE,
    sortBy: { direction: 'asc', field: 'paidUntil' },
    where: { endedAt: null, paidUntil: { lte: at } },
  })
  await inOrder(due, ({ id }) => ctx.transaction(async (tx) => await endTerm(tx, id, at)))
}

/** L'administration abandonne ce qui restait dû. */
export const endCommitment = async (
  ctx: Context,
  { subscriptionId }: { readonly subscriptionId: string },
) =>
  await ctx.transaction(async (tx) => {
    const subscription = await requireSubscription(tx, subscriptionId)
    if (!committed(subscription)) {
      return await subscriptionView(tx, subscription, ctx.now())
    }
    const due = await tx.find(periods, { dueKey: subscriptionId })
    if (due?.installmentIndex) {
      await voidDue(tx, subscriptionId)
    }
    // La règle de fin repasse, sans engagement.
    const set = { ...NO_COMMITMENT, endedAt: null, installments: 1 }
    await tx.updateMany(subscriptionRows, { set, where: { id: subscriptionId } })
    return await subscriptionView(tx, { ...subscription, ...set }, ctx.now())
  })

export const get = async (
  ctx: QueryContext,
  { subscriptionId }: { readonly subscriptionId: string },
) => {
  const row = await ctx.db.find(subscriptionRows, { id: subscriptionId })
  return row ? await subscriptionView(ctx.db, row, ctx.now()) : null
}

export const list = async (
  ctx: QueryContext,
  input: {
    readonly limit: number
    readonly offset: number
    readonly paidBefore?: string | undefined
    readonly subscriber?: Ref | undefined
  },
) => {
  const { limit, offset, paidBefore, subscriber } = input
  const where = {
    ...(subscriber && { subscriber }),
    ...(paidBefore && { paidUntil: { lte: paidBefore } }),
  }
  const found = await ctx.db.list(subscriptionRows, {
    limit,
    offset,
    sortBy: { direction: 'asc', field: 'createdAt' },
    where,
  })
  const now = ctx.now()
  return {
    limit,
    offset,
    rows: await Promise.all(found.map((row) => subscriptionView(ctx.db, row, now))),
    total: await ctx.db.count(subscriptionRows, where),
  }
}
