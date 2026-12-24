/** Les pièces publiques des abonnements : plans, souscriptions, périodes et offres. */
import { z } from 'zod'
import { subscriptionsApi } from './api.js'
import {
  offer,
  offerInput,
  period,
  planInput,
  planPage,
  planVersion,
  planVersions,
  quantity,
  subscription,
  subscriptionPage,
  subscriptions,
  versionInput,
} from './schemas.js'

export { subscriptionsApi } from './api.js'
export * from './events.js'
export * from './schemas.js'

const text = z.string().min(1)
const byPlanVersion = z.object({ planVersionId: text })
const bySubscription = z.object({ subscriptionId: text })
const byOffer = z.object({ offerId: text })
const subscribed = z.object({ period, subscription })
const subscriber = z.object({ id: text, type: text })

export const createPlan = subscriptionsApi.command('createPlan', {
  input: planInput,
  output: planVersion,
})
export const publishPlanVersion = subscriptionsApi.command('publishPlanVersion', {
  input: versionInput,
  output: planVersion,
})
export const archivePlan = subscriptionsApi.command('archivePlan', {
  input: z.object({ planId: text }),
  output: planVersion,
})
export const getPlanVersion = subscriptionsApi.query('getPlanVersion', {
  input: byPlanVersion,
  output: planVersion.nullable(),
})
export const getPublicPlan = subscriptionsApi.query('getPublicPlan', {
  input: z.object({ planId: text }),
  output: planVersion.nullable(),
})
export const listPublicPlans = subscriptionsApi.query('listPublicPlans', {
  input: planPage,
  output: planVersions,
})

export const subscribe = subscriptionsApi.command('subscribe', {
  input: z.object({ planVersionId: text, quantity: quantity.default(1), subscriber }),
  output: subscribed,
})
export const get = subscriptionsApi.query('get', {
  input: bySubscription,
  output: subscription.nullable(),
})
export const list = subscriptionsApi.query('list', {
  input: subscriptionPage,
  output: subscriptions,
})
export const renew = subscriptionsApi.command('renew', { input: bySubscription, output: period })
export const cancel = subscriptionsApi.command('cancel', {
  input: bySubscription,
  output: subscription,
})
export const changePlan = subscriptionsApi.command('changePlan', {
  input: z.object({ planVersionId: text, quantity: quantity.optional(), subscriptionId: text }),
  output: period,
})
export const addSeats = subscriptionsApi.command('addSeats', {
  input: z.object({ quantity, subscriptionId: text }),
  output: period,
})
export const removeSeats = subscriptionsApi.command('removeSeats', {
  input: z.object({ quantity, subscriptionId: text }),
  output: subscription,
})
export const activatePeriod = subscriptionsApi.command('activatePeriod', {
  input: z.object({ periodId: text, reference: text.optional() }),
  output: period,
})

export const createOffer = subscriptionsApi.command('createOffer', {
  input: offerInput,
  output: offer,
})
export const getOffer = subscriptionsApi.query('getOffer', {
  input: byOffer,
  output: offer.nullable(),
})
export const acceptOffer = subscriptionsApi.command('acceptOffer', {
  input: z.object({ offerId: text, quantity: quantity.default(1) }),
  output: subscribed,
})
export const withdrawOffer = subscriptionsApi.command('withdrawOffer', {
  input: byOffer,
  output: offer,
})
