/** Les formes d'entrée et de sortie des abonnements. */
import { z } from 'zod'
import {
  allocation,
  includedProduct,
  includedValue,
  productInclusion,
  resetUnit,
} from '../../catalog/contract/index.js'

const text = z.string().min(1)

export const ref = z.object({ id: text, type: text })

export const money = z.object({
  amountMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  currency: z.string().regex(/^[A-Z]{3}$/u, 'three uppercase letters'),
})
export type Money = z.infer<typeof money>

export const every = z.object({ count: z.number().int().min(1), unit: resetUnit })
export type Every = z.infer<typeof every>

/** Le nombre de rythmes payés d'un coup. */
export const durationCount = z.number().int().min(1).max(120)

export const discount = z.discriminatedUnion('type', [
  z.object({
    amountMinor: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    type: z.literal('fixed'),
  }),
  z.object({ percent: z.number().int().min(1).max(100), type: z.literal('percentage') }),
])
export type Discount = z.infer<typeof discount>

/** En combien d'échéances une durée peut se régler. */
export const installmentCount = durationCount

export const durationInput = z.object({
  count: durationCount,
  discount: discount.optional(),
  installments: z.array(installmentCount).min(1).max(12).optional(),
})
export type DurationInput = z.infer<typeof durationInput>

/** Une durée en vente, avec le calcul de son montant pour une place. */
export const duration = z.object({
  baseMinor: z.number(),
  count: z.number(),
  discount: discount.nullable(),
  discountMinor: z.number(),
  installments: z.array(z.number()),
  perEveryMinor: z.number(),
  totalMinor: z.number(),
})

export const visibility = z.enum(['public', 'private'])
export const planStatus = z.enum(['active', 'archived'])
export const assignment = z.enum(['manual', 'automatic'])
export const reassignment = z.enum(['free', 'period-end'])
export const existingSubscribers = z.enum(['keep', 'move-at-renewal'])
export const periodKind = z.enum(['trial', 'first', 'renewal', 'seats', 'change', 'overage'])
export const periodStatus = z.enum(['due', 'paid', 'void'])
export const offerStatus = z.enum(['open', 'accepted', 'replaced', 'withdrawn', 'expired'])

export const seatRules = z.object({
  assignment: assignment.default('manual'),
  reassignment: reassignment.default('free'),
})

export const trialUnit = z.enum(['day', 'week', 'month'])
export const trialEnd = z.enum(['charge', 'end'])

/** Seulement ce qui change pendant l'essai ; `value: false` retire la feature. */
export const trialOverride = z.object({
  allocation: allocation.optional(),
  reset: resetUnit.optional(),
  value: includedValue,
})
const overrides = z.record(text, z.record(text, trialOverride))

export const trial = z.object({
  every: z.object({ count: z.number().int().min(1), unit: trialUnit }),
  overrides: overrides.default({}),
  atEnd: trialEnd.default('charge'),
})
export type Trial = z.infer<typeof trial>

const terms = {
  /** Toutes les durées en vente ; absente : un seul rythme. */
  durations: z.array(durationInput).min(1).max(24).optional(),
  every,
  /** Le plan gratuit pris quand l'abonnement se termine. */
  fallbackPlanId: text.optional(),
  price: money,
  products: z.array(productInclusion).min(1),
  trial: trial.optional(),
}

export const planInput = z.object({
  ...terms,
  default: z.boolean().optional(),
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
  durations: z.array(duration),
  every,
  existingSubscribers,
  fallbackPlanId: z.string().nullable(),
  name: text,
  number: z.number(),
  per: z.literal('seat').nullable(),
  planId: text,
  planStatus,
  planVersionId: text,
  price: money,
  products: z.array(includedProduct),
  seats: z.object({ assignment, reassignment }).nullable(),
  trial: trial.nullable(),
  visibility,
})
export type PlanVersion = z.infer<typeof planVersion>

export const installment = z.object({ index: z.number(), of: z.number() })

export const commitment = z.object({
  of: z.number(),
  paid: z.number(),
  paidMinor: z.number(),
  remainingMinor: z.number(),
})

export const scheduled = z.object({
  duration: z.number(),
  installments: z.number(),
  planVersionId: z.string(),
})

export const period = z.object({
  amount: money,
  creditMinor: z.number(),
  discountMinor: z.number(),
  duration: z.number(),
  endsAt: z.string().nullable(),
  id: text,
  installment: installment.nullable(),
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
  commitment: commitment.nullable(),
  duePeriod: period.nullable(),
  duration: z.number(),
  id: text,
  /** Le plan qui suivra une résiliation. */
  nextPlanId: z.string().nullable(),
  nextQuantity: z.number().nullable(),
  /** Les dépassements à régler : ils ne bloquent ni ne prolongent rien. */
  overagesDue: z.array(period),
  paidUntil: z.string().nullable(),
  planVersionId: text,
  quantity: z.number(),
  /** La durée suivante, si elle change. */
  scheduled: scheduled.nullable(),
  status: z.enum(['pending', 'trialing', 'active', 'expired']),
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
  durations: z.array(durationInput).min(1).max(24).optional(),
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
