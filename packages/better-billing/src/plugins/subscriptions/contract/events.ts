/** Ce que les abonnements annoncent aux autres plugins et à l'application. */
import { z } from 'zod'
import { includedProduct } from '../../catalog/contract/index.js'
import { subscriptionsApi } from './api.js'
import { assignment, every, installment, money, periodKind, reassignment, ref } from './schemas.js'

const id = z.string()
const held = { subscriber: ref, subscriptionId: id }

export const SubscriptionPeriodOpened = subscriptionsApi.event('SubscriptionPeriodOpened', {
  title: 'Période ouverte',
  tag: 'contracts',
  data: z.object({
    ...held,
    amount: money,
    discountMinor: z.number(),
    duration: z.number(),
    installment: installment.nullable(),
    kind: periodKind,
    periodId: id,
    planVersionId: id,
    quantity: z.number(),
  }),
  type: 'billing.subscription.period-opened',
  version: 1,
})

export const SubscriptionPeriodActivated = subscriptionsApi.event('SubscriptionPeriodActivated', {
  title: 'Période activée',
  tag: 'contracts',
  data: z.object({
    ...held,
    assignment,
    /** Les rythmes payés d'un coup, et le rythme : les quotas se rechargent à chacun. */
    duration: z.number(),
    endsAt: z.string(),
    every,
    kind: periodKind,
    periodId: id,
    perSeat: z.boolean(),
    planVersionId: id,
    products: z.array(includedProduct),
    quantity: z.number(),
    reassignment,
    replacesPeriodId: id.nullable(),
    startsAt: z.string(),
  }),
  type: 'billing.subscription.period-activated',
  version: 1,
})

export const SubscriptionSeatsAdded = subscriptionsApi.event('SubscriptionSeatsAdded', {
  title: 'Places ajoutées',
  tag: 'contracts',
  data: z.object({
    ...held,
    added: z.number(),
    endsAt: z.string(),
    periodId: id,
    previousEndsAt: z.string(),
    quantity: z.number(),
    startsAt: z.string(),
  }),
  type: 'billing.subscription.seats-added',
  version: 1,
})

export const SubscriptionCancelled = subscriptionsApi.event('SubscriptionCancelled', {
  title: 'Souscription résiliée',
  tag: 'contracts',
  data: z.object({ ...held, paidUntil: z.string().nullable() }),
  type: 'billing.subscription.cancelled',
  version: 1,
})

export const SubscriptionInstallmentOverdue = subscriptionsApi.event(
  'SubscriptionInstallmentOverdue',
  {
    title: 'Échéance en retard',
    tag: 'contracts',
    data: z.object({ ...held, of: z.number(), paid: z.number(), remaining: money }),
    type: 'billing.subscription.installment-overdue',
    version: 1,
  },
)

export const OfferCreated = subscriptionsApi.event('OfferCreated', {
  title: 'Offre créée',
  tag: 'offers',
  data: z.object({ offerId: id, planVersionId: id, subscriber: ref, validUntil: z.string() }),
  type: 'billing.subscription.offer-created',
  version: 1,
})

export const SubscriptionPaymentUnmatched = subscriptionsApi.event('SubscriptionPaymentUnmatched', {
  title: 'Paiement sans période',
  tag: 'contracts',
  data: z.object({
    ...held,
    expected: money,
    paymentReference: z.string(),
    periodId: id,
    received: money,
  }),
  type: 'billing.subscription.payment-unmatched',
  version: 1,
})
