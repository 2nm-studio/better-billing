/** Les formes d'entrée et de sortie des abonnements. */
import { z } from 'zod'
import { includedProduct, productInclusion, resetUnit } from '../../catalog/contract/index.js'

const text = z.string().min(1)

export const ref = z.object({ id: text, type: text })

export const money = z.object({
  amountMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  currency: z.string().regex(/^[A-Z]{3}$/u, 'three uppercase letters'),
})
export type Money = z.infer<typeof money>

export const every = z.object({ count: z.number().int().min(1), unit: resetUnit })
export type Every = z.infer<typeof every>

export const visibility = z.enum(['public', 'private'])
export const planStatus = z.enum(['active', 'archived'])
export const assignment = z.enum(['manual', 'automatic'])
export const reassignment = z.enum(['free', 'period-end'])
export const existingSubscribers = z.enum(['keep', 'move-at-renewal'])
export const periodKind = z.enum(['first', 'renewal', 'seats', 'change', 'overage'])
export const periodStatus = z.enum(['due', 'paid', 'void'])
export const offerStatus = z.enum(['open', 'accepted', 'replaced', 'withdrawn', 'expired'])

export const seatRules = z.object({
  assignment: assignment.default('manual'),
  reassignment: reassignment.default('free'),
})

const terms = {
  every,
  price: money,
  products: z.array(productInclusion).min(1),
}

export const planInput = z.object({
  ...terms,
  name: text,
  per: z.literal('seat').optional(),
  seats: seatRules.optional(),
  visibility,
})

export const versionInput = z.object({
  ...terms,
  existingSubscribers: existingSubscribers.default('keep'),
  planId: text,
})

export const planVersion = z.object({
  every,
  existingSubscribers,
  name: text,
  number: z.number(),
  per: z.literal('seat').nullable(),
  planId: text,
  planStatus,
  planVersionId: text,
  price: money,
  products: z.array(includedProduct),
  seats: z.object({ assignment, reassignment }).nullable(),
  visibility,
})
export type PlanVersion = z.infer<typeof planVersion>

export const period = z.object({
  amount: money,
  creditMinor: z.number(),
  endsAt: z.string().nullable(),
  id: text,
  kind: periodKind,
  paymentReference: z.string().nullable(),
  quantity: z.number(),
  startsAt: z.string().nullable(),
  status: periodStatus,
  subscriptionId: text,
})
export type Period = z.infer<typeof period>

export const subscription = z.object({
  cancelledAt: z.string().nullable(),
  duePeriod: period.nullable(),
  id: text,
  nextQuantity: z.number().nullable(),
  /** Les dépassements à régler : ils ne bloquent ni ne prolongent rien. */
  overagesDue: z.array(period),
  paidUntil: z.string().nullable(),
  planVersionId: text,
  quantity: z.number(),
  status: z.enum(['pending', 'active', 'expired']),
  subscriber: ref,
})
export type Subscription = z.infer<typeof subscription>

export const offer = z.object({
  id: text,
  plan: planVersion,
  status: offerStatus,
  subscriber: ref,
  subscriptionId: z.string().nullable(),
  validUntil: z.string(),
})
export type Offer = z.infer<typeof offer>

export const offerInput = z.object({
  every: every.optional(),
  from: text,
  name: text.optional(),
  price: money.optional(),
  products: z.array(productInclusion).optional(),
  subscriber: ref,
  validUntil: z.union([z.iso.datetime({ offset: true }), z.iso.date()]),
})

export const quantity = z.number().int().min(1).max(1_000_000)

const paging = {
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).default(0),
}

export const planPage = z.object(paging)
export const subscriptionPage = z.object({
  ...paging,
  paidBefore: z.iso.datetime({ offset: true }).optional(),
  subscriber: ref.optional(),
})

const page = <Row extends z.ZodType>(row: Row) =>
  z.object({ limit: z.number(), offset: z.number(), rows: z.array(row), total: z.number() })

export const planVersions = page(planVersion)
export const subscriptions = page(subscription)
