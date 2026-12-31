/** Les pièces publiques des abonnements : plans, souscriptions, périodes et offres. */
import { z } from 'zod'
import { subscriptionsApi } from './api.js'
import {
  durationCount,
  installmentCount,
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
export * from './messages.js'
export * from './schemas.js'

const text = z.string().min(1)
const byPlanVersion = z.object({ planVersionId: text })
const bySubscription = z.object({ subscriptionId: text })
const byOffer = z.object({ offerId: text })
const subscribed = z.object({ period, subscription })
const subscriber = z.object({ id: text, type: text })

export const createPlan = subscriptionsApi.command('createPlan', {
  title: 'Créer un plan',
  tag: 'plans',
  input: planInput,
  output: planVersion,
})
export const publishPlanVersion = subscriptionsApi.command('publishPlanVersion', {
  title: 'Publier une version de plan',
  tag: 'plans',
  input: versionInput,
  output: planVersion,
})
export const archivePlan = subscriptionsApi.command('archivePlan', {
  title: 'Archiver un plan',
  tag: 'plans',
  input: z.object({ planId: text }),
  output: planVersion,
})
export const getPlanVersion = subscriptionsApi.query('getPlanVersion', {
  title: 'Lire une version de plan',
  tag: 'plans',
  input: byPlanVersion,
  output: planVersion.nullable(),
})
export const getPublicPlan = subscriptionsApi.query('getPublicPlan', {
  title: 'Lire un plan publié',
  tag: 'plans',
  input: z.object({ planId: text }),
  output: planVersion.nullable(),
})
export const listPublicPlans = subscriptionsApi.query('listPublicPlans', {
  title: 'Lister les plans publiés',
  tag: 'plans',
  input: planPage,
  output: planVersions,
})

export const listPlans = subscriptionsApi.query('listPlans', {
  title: 'Lister tous les plans',
  tag: 'plans',
  input: planPage,
  output: planVersions,
})

export const listOffers = subscriptionsApi.query('listOffers', {
  title: 'Lister les offres',
  tag: 'offers',
  input: planPage,
  output: z.object({
    limit: z.number(),
    offset: z.number(),
    rows: z.array(offer),
    total: z.number(),
  }),
})

export const getDefaultPlan = subscriptionsApi.query('getDefaultPlan', {
  title: 'Lire le plan d’un nouveau client',
  tag: 'plans',
  input: z.object({}),
  output: planVersion.nullable(),
})

export const subscribe = subscriptionsApi.command('subscribe', {
  effect: 'money',
  title: 'Souscrire',
  tag: 'contracts',
  input: z.object({
    duration: durationCount.optional(),
    installments: installmentCount.optional(),
    planVersionId: text,
    quantity: quantity.default(1),
    subscriber,
  }),
  output: subscribed,
})
export const get = subscriptionsApi.query('get', {
  title: 'Lire une souscription',
  tag: 'contracts',
  input: bySubscription,
  output: subscription.nullable(),
})
export const list = subscriptionsApi.query('list', {
  title: 'Lister les souscriptions',
  tag: 'contracts',
  input: subscriptionPage,
  output: subscriptions,
})
export const renew = subscriptionsApi.command('renew', {
  effect: 'money',
  title: 'Renouveler',
  tag: 'contracts',
  input: bySubscription,
  output: period,
})
export const cancel = subscriptionsApi.command('cancel', {
  effect: 'money',
  title: 'Résilier',
  tag: 'contracts',
  input: z.object({ fallbackPlanId: text.nullable().optional(), subscriptionId: text }),
  output: subscription,
})
export const endCommitment = subscriptionsApi.command('endCommitment', {
  effect: 'money',
  title: 'Abandonner un engagement',
  tag: 'contracts',
  input: bySubscription,
  output: subscription,
})
export const changePlan = subscriptionsApi.command('changePlan', {
  effect: 'money',
  title: 'Changer de plan',
  tag: 'contracts',
  input: z.object({
    at: z.enum(['now', 'period-end']).default('now'),
    duration: durationCount.optional(),
    installments: installmentCount.optional(),
    planVersionId: text,
    quantity: quantity.optional(),
    subscriptionId: text,
  }),
  output: period,
})
export const scheduleChange = subscriptionsApi.command('scheduleChange', {
  effect: 'money',
  title: 'Programmer la durée suivante',
  tag: 'contracts',
  input: z.object({
    duration: durationCount.optional(),
    installments: installmentCount.optional(),
    planVersionId: text,
    subscriptionId: text,
  }),
  output: subscription,
})
export const addSeats = subscriptionsApi.command('addSeats', {
  effect: 'money',
  title: 'Ajouter des places',
  tag: 'contracts',
  input: z.object({ quantity, subscriptionId: text }),
  output: period,
})
export const removeSeats = subscriptionsApi.command('removeSeats', {
  effect: 'money',
  title: 'Retirer des places',
  tag: 'contracts',
  input: z.object({ quantity, subscriptionId: text }),
  output: subscription,
})
export const activatePeriod = subscriptionsApi.command('activatePeriod', {
  effect: 'money',
  title: 'Activer une période',
  tag: 'contracts',
  input: z.object({ periodId: text, reference: text.optional() }),
  output: period,
})

export const createOffer = subscriptionsApi.command('createOffer', {
  title: 'Créer une offre',
  tag: 'offers',
  input: offerInput,
  output: offer,
})
export const getOffer = subscriptionsApi.query('getOffer', {
  title: 'Lire une offre',
  tag: 'offers',
  input: byOffer,
  output: offer.nullable(),
})
export const acceptOffer = subscriptionsApi.command('acceptOffer', {
  effect: 'money',
  title: 'Accepter une offre',
  tag: 'offers',
  input: z.object({
    duration: durationCount.optional(),
    installments: installmentCount.optional(),
    offerId: text,
    quantity: quantity.default(1),
  }),
  output: subscribed,
})
export const withdrawOffer = subscriptionsApi.command('withdrawOffer', {
  title: 'Retirer une offre',
  tag: 'offers',
  input: byOffer,
  output: offer,
})
