/** Une offre privée : un plan privé proposé à un souscripteur, avec une date limite. */
import type { Context, QueryContext, Ref } from '../../../core/index.js'
import type { IncludedProduct, ProductInclusion } from '../../catalog/contract/index.js'
import { OfferCreated } from '../contract/events.js'
import type { DurationInput, Every, Money } from '../contract/schemas.js'
import { offers, periods, plans, subscriptionRows } from '../repository/tables.js'
import { refusal } from './errors.js'
import { start } from './lifecycle.js'
import { requireSubscription, subjectOf } from './periods.js'
import type { Catalog, Terms } from './plans.js'
import { checkCurrency, include, writeVersion } from './plans.js'
import { offerView, periodView, requireVersion, subscriptionView, versionView } from './views.js'

/** Une date seule vaut jusqu'à la fin de ce jour. */
const instant = (value: string): string =>
  new Date(value.includes('T') ? value : `${value}T23:59:59.999Z`).toISOString()

const inclusionOf = ({ includes, key }: IncludedProduct): ProductInclusion => ({
  includes: Object.fromEntries(
    Object.entries(includes).map(([feature, { allocation, reset, value }]) => [
      feature,
      { allocation, reset: reset ?? undefined, value },
    ]),
  ),
  key,
})

/** Tout est recopié, puis corrigé feature par feature. */
const corrected = (
  source: readonly IncludedProduct[],
  changes: readonly ProductInclusion[],
): ProductInclusion[] => {
  const products = new Map(source.map((sold) => [sold.key, inclusionOf(sold)]))
  for (const { includes, key } of changes) {
    const merged = { ...products.get(key)?.includes }
    for (const [feature, given] of Object.entries(includes)) {
      merged[feature] = { ...merged[feature], ...given }
    }
    products.set(key, { includes: merged, key })
  }
  return [...products.values()]
}

interface OfferInput {
  readonly durations?: readonly DurationInput[] | undefined
  readonly every?: Every | undefined
  readonly from: string
  readonly name?: string | undefined
  readonly price?: Money | undefined
  readonly products?: readonly ProductInclusion[] | undefined
  readonly subscriber: Ref
  readonly validUntil: string
}

const termsFrom = async (ctx: Catalog, input: OfferInput) => {
  const { plan, version } = await requireVersion(ctx.db, input.from)
  const source = await versionView(ctx.db, plan, version)
  const price = input.price ?? source.price
  checkCurrency(price)
  const sold = corrected(source.products, input.products ?? [])
  const copied = source.durations.map(({ count, discount, installments }) => ({
    count,
    discount: discount ?? undefined,
    installments,
  }))
  const terms: Terms = {
    durations: input.durations ?? copied,
    every: input.every ?? source.every,
    existingSubscribers: 'keep',
    fallbackPlanId: version.fallbackPlanId,
    per: version.per,
    price,
    products: await include(ctx, sold, version.per === 'seat'),
    seats: { assignment: version.assignment, reassignment: version.reassignment },
  }
  return { name: input.name ?? plan.name, terms }
}

export const createOffer = async (ctx: Catalog, input: OfferInput) => {
  const { subscriber } = input
  const { name, terms } = await termsFrom(ctx, input)
  const now = ctx.now()
  const at = now.toISOString()
  const validUntil = instant(input.validUntil)
  if (validUntil <= at) {
    throw refusal('OFFER_EXPIRED', validUntil)
  }
  return await ctx.transaction(async (tx) => {
    await tx.updateMany(offers, {
      set: { status: 'replaced' },
      where: { status: 'open', subscriber },
    })
    const plan = await tx.create(plans, {
      archivedAt: null,
      createdAt: at,
      name,
      status: 'active',
      visibility: 'private',
    })
    const version = await writeVersion(tx, plan, 1, terms, at)
    const row = await tx.create(offers, {
      createdAt: at,
      planVersionId: version.id,
      status: 'open',
      subscriber,
      subscriptionId: null,
      validUntil,
    })
    await tx.publish(
      OfferCreated,
      { offerId: row.id, planVersionId: version.id, subscriber, validUntil },
      subjectOf(row.id),
    )
    return await offerView(tx, row, now)
  })
}

export const getOffer = async (ctx: QueryContext, { offerId }: { readonly offerId: string }) => {
  const row = await ctx.db.find(offers, { id: offerId })
  return row ? await offerView(ctx.db, row, ctx.now()) : null
}

/** Accepter deux fois rend la même souscription. */
export const acceptOffer = async (
  ctx: Context,
  {
    duration,
    installments,
    offerId,
    quantity,
  }: {
    readonly duration?: number | undefined
    readonly installments?: number | undefined
    readonly offerId: string
    readonly quantity: number
  },
) =>
  await ctx.transaction(async (tx) => {
    const now = ctx.now()
    const offer = await tx.find(offers, { id: offerId })
    if (!offer) {
      throw refusal('OFFER_NOT_FOUND', offerId)
    }
    if (offer.subscriptionId) {
      const subscription = await requireSubscription(tx, offer.subscriptionId)
      const first = await tx.find(periods, { kind: 'first', subscriptionId: subscription.id })
      if (!first) {
        throw refusal('PERIOD_NOT_FOUND', subscription.id)
      }
      return {
        period: periodView(first),
        subscription: await subscriptionView(tx, subscription, now),
      }
    }
    if (offer.status !== 'open') {
      throw refusal('OFFER_NOT_OPEN', offerId)
    }
    if (offer.validUntil <= now.toISOString()) {
      throw refusal('OFFER_EXPIRED', offerId)
    }
    const { version } = await requireVersion(tx, offer.planVersionId)
    const started = await start(
      tx,
      version,
      { duration, installments, quantity, subscriber: offer.subscriber },
      now,
    )
    await tx.updateMany(offers, {
      set: { status: 'accepted', subscriptionId: started.subscription.id },
      where: { id: offerId },
    })
    return started
  })

export const withdrawOffer = async (ctx: Context, { offerId }: { readonly offerId: string }) =>
  await ctx.transaction(async (tx) => {
    const offer = await tx.find(offers, { id: offerId })
    if (!offer) {
      throw refusal('OFFER_NOT_FOUND', offerId)
    }
    if (offer.status !== 'open') {
      throw refusal('OFFER_NOT_OPEN', offerId)
    }
    await tx.updateMany(offers, { set: { status: 'withdrawn' }, where: { id: offerId } })
    return await offerView(tx, { ...offer, status: 'withdrawn' }, ctx.now())
  })

export const subscriberOfOffer = async (ctx: QueryContext, offerId: string) =>
  (await ctx.db.find(offers, { id: offerId }))?.subscriber ?? null

export const subscriberOf = async (ctx: QueryContext, subscriptionId: string) =>
  (await ctx.db.find(subscriptionRows, { id: subscriptionId }))?.subscriber ?? null

export const listOffers = async (
  ctx: QueryContext,
  { limit, offset }: { readonly limit: number; readonly offset: number },
) => {
  const found = await ctx.db.list(offers, { limit, offset })
  const rows = await Promise.all(found.map(async (row) => await offerView(ctx.db, row, ctx.now())))
  return { limit, offset, rows, total: await ctx.db.count(offers) }
}
