/** Souscrire, renouveler, changer, résilier. */
import type { Context, QueryContext, Ref, TransactionWriter } from '../../../core/index.js'
import { SubscriptionCancelled } from '../contract/events.js'
import { periods, subscriptionRows, versions } from '../repository/tables.js'
import { prorate, supplementFor } from './domain/money.js'
import { statusAt } from './domain/period.js'
import { refusal } from './errors.js'
import { openPeriod, requireSubscription, runningPeriods, subjectOf, voidDue } from './periods.js'
import type { SubscriptionRow, VersionRow } from './views.js'
import { latestVersion, periodView, requireVersion, subscriptionView } from './views.js'

/** Les versions d'un plan : bien moins en pratique. */
const VERSIONS = 200

/** Seule la dernière version d'un plan public et actif se souscrit directement. */
const available = async (tx: TransactionWriter, planVersionId: string): Promise<VersionRow> => {
  const { plan, version } = await requireVersion(tx, planVersionId)
  const latest = await latestVersion(tx, plan.id)
  if (plan.visibility !== 'public' || plan.status !== 'active' || latest?.id !== version.id) {
    throw refusal('PLAN_NOT_AVAILABLE', planVersionId)
  }
  return version
}

const checkQuantity = (version: VersionRow, quantity: number): void => {
  if (!version.per && quantity !== 1) {
    throw refusal('QUANTITY_NOT_SUPPORTED', 'the plan has no seats')
  }
}

const priceOf = ({ amountMinor, per }: VersionRow, quantity: number): number =>
  per ? amountMinor * quantity : amountMinor

export const start = async (
  tx: TransactionWriter,
  version: VersionRow,
  { quantity, subscriber }: { readonly quantity: number; readonly subscriber: Ref },
  at: Date,
) => {
  checkQuantity(version, quantity)
  const now = at.toISOString()
  const subscription = await tx.create(subscriptionRows, {
    anchorDay: null,
    cancelledAt: null,
    createdAt: now,
    nextQuantity: null,
    paidUntil: null,
    planVersionId: version.id,
    quantity,
    subscriber,
  })
  const period = await openPeriod(
    tx,
    {
      amountMinor: priceOf(version, quantity),
      creditMinor: 0,
      kind: 'first',
      quantity,
      subscription,
      version,
    },
    now,
  )
  const current = await requireSubscription(tx, subscription.id)
  return { period: periodView(period), subscription: await subscriptionView(tx, current, at) }
}

export const subscribe = async (
  ctx: Context,
  input: {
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

export const renew = async (
  ctx: Context,
  { subscriptionId }: { readonly subscriptionId: string },
) => {
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    const subscription = await stillOpen(tx, subscriptionId)
    await freeToOpen(tx, subscription, at)
    if (!subscription.paidUntil) {
      throw refusal('SUBSCRIPTION_NOT_ACTIVE', subscriptionId)
    }
    const version = await renewalVersion(tx, subscription.planVersionId)
    const quantity = version.per ? (subscription.nextQuantity ?? subscription.quantity) : 1
    const amountMinor = priceOf(version, quantity)
    const opening = { amountMinor, creditMinor: 0, kind: 'renewal' } as const
    return periodView(await openPeriod(tx, { ...opening, quantity, subscription, version }, at))
  })
}

/** La valeur non consommée de ce qui est payé. */
const creditOf = async (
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

export const changePlan = async (
  ctx: Context,
  input: {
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
    await voidDue(tx, subscription.id)
    const price = priceOf(version, quantity)
    const creditMinor = Math.min(await creditOf(tx, subscription.id, at), price)
    const amountMinor = price - creditMinor
    const opening = { amountMinor, creditMinor, kind: 'change', quantity } as const
    return periodView(await openPeriod(tx, { ...opening, subscription, version }, at))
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
    const running = await runningPeriods(tx, id, at)
    const current = running.find(
      ({ kind, startsAt }) => kind !== 'seats' && startsAt !== null && startsAt <= at,
    )
    if (
      !(paidUntil && current?.startsAt && current.endsAt) ||
      statusAt(paidUntil, now) !== 'active'
    ) {
      throw refusal('SUBSCRIPTION_NOT_ACTIVE', id)
    }
    if (await tx.find(periods, { dueKey: id })) {
      throw refusal('PERIOD_ALREADY_DUE', id)
    }
    const window = { from: current.startsAt, to: current.endsAt }
    const amountMinor = supplementFor(version.amountMinor * input.quantity, window, at, paidUntil)
    const opening = { amountMinor, creditMinor: 0, kind: 'seats' } as const
    const quantity = subscription.quantity + input.quantity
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

export const cancel = async (
  ctx: Context,
  { subscriptionId }: { readonly subscriptionId: string },
) => {
  const now = ctx.now()
  const at = now.toISOString()
  return await ctx.transaction(async (tx) => {
    const subscription = await requireSubscription(tx, subscriptionId)
    if (subscription.cancelledAt) {
      return await subscriptionView(tx, subscription, now)
    }
    await voidDue(tx, subscriptionId)
    await tx.updateMany(subscriptionRows, {
      set: { cancelledAt: at },
      where: { id: subscriptionId },
    })
    const { paidUntil, subscriber } = subscription
    await tx.publish(
      SubscriptionCancelled,
      { paidUntil, subscriber, subscriptionId },
      subjectOf(subscriptionId),
    )
    return await subscriptionView(tx, { ...subscription, cancelledAt: at }, now)
  })
}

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
