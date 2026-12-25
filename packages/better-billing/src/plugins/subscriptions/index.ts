/** Les abonnements : ce qu'on vend de façon répétée, et qui l'a pris. */
import type { QueryContext, Ref } from '../../core/index.js'
import { definePlugin, on } from '../../core/index.js'
import { getProduct } from '../catalog/contract/index.js'
import { OverageClaimed } from '../entitlements/contract/index.js'
import { InvoiceSettled } from '../invoicing/contract/index.js'
import { PaymentSucceeded } from '../payments/contract/index.js'
import {
  acceptOffer,
  activatePeriod,
  addSeats,
  archivePlan,
  cancel,
  changePlan,
  createOffer,
  createPlan,
  get,
  getOffer,
  getPlanVersion,
  getPublicPlan,
  list,
  listPublicPlans,
  OfferCreated,
  publishPlanVersion,
  removeSeats,
  renew,
  SubscriptionCancelled,
  SubscriptionPaymentUnmatched,
  SubscriptionPeriodActivated,
  SubscriptionPeriodOpened,
  SubscriptionSeatsAdded,
  subscribe,
  subscriptionsApi,
  withdrawOffer,
} from './contract/index.js'
import * as activation from './internal/activation.js'
import * as lifecycle from './internal/lifecycle.js'
import * as offering from './internal/offers.js'
import { openOverage } from './internal/periods.js'
import * as planning from './internal/plans.js'
import {
  offers,
  periods,
  plans,
  subscriptionRows,
  versionFeatures,
  versionProducts,
  versions,
} from './repository/tables.js'

const asSubscriber = (ref: Ref | null) => (ref ? [{ as: 'subscriber', ref }] : null)

const onSubscription = (action: string) => ({
  action,
  concerns: async (ctx: QueryContext, { subscriptionId }: { subscriptionId: string }) =>
    asSubscriber(await offering.subscriberOf(ctx, subscriptionId)),
})

const onOffer = (action: string) => ({
  action,
  concerns: async (ctx: QueryContext, { offerId }: { offerId: string }) =>
    asSubscriber(await offering.subscriberOfOffer(ctx, offerId)),
})

const manage = { action: 'subscriptions.manage', concerns: () => [] }
const browse = { action: 'subscriptions.browse', concerns: () => [] }

const contract = subscriptionsApi.define([
  createPlan,
  publishPlanVersion,
  archivePlan,
  getPlanVersion,
  getPublicPlan,
  listPublicPlans,
  subscribe,
  get,
  list,
  renew,
  cancel,
  changePlan,
  addSeats,
  removeSeats,
  activatePeriod,
  createOffer,
  getOffer,
  acceptOffer,
  withdrawOffer,
  SubscriptionPeriodOpened,
  SubscriptionPeriodActivated,
  SubscriptionSeatsAdded,
  SubscriptionCancelled,
  OfferCreated,
  SubscriptionPaymentUnmatched,
])

export const subscriptions = () =>
  definePlugin(contract, {
    // `payments` et `invoicing` sont facultatifs : sans eux, `activatePeriod` suffit.
    on: [
      on(PaymentSucceeded, async (ctx, { data }) => await activation.paymentReceived(ctx, data), {
        effect: 'money',
      }),
      on(
        OverageClaimed,
        async (ctx, { data }) => {
          const at = ctx.now().toISOString()
          await ctx.transaction(async (tx) => await openOverage(tx, data, at))
        },
        { effect: 'money' },
      ),
      on(InvoiceSettled, async (ctx, { data }) => await activation.invoiceSettled(ctx, data), {
        effect: 'money',
      }),
    ],
    optional: [PaymentSucceeded, InvoiceSettled, OverageClaimed],
    requires: [getProduct],
    commands: {
      acceptOffer: {
        target: ({ offerId }) => ({ id: offerId, type: 'offer' }),
        access: onOffer('subscriptions.subscribe'),
        handler: offering.acceptOffer,
        http: true,
      },
      activatePeriod: {
        target: ({ periodId }) => ({ id: periodId, type: 'period' }),
        access: manage,
        handler: activation.activatePeriod,
        http: true,
      },
      addSeats: {
        target: ({ subscriptionId }) => ({ id: subscriptionId, type: 'subscription' }),
        access: onSubscription('subscriptions.change'),
        handler: lifecycle.addSeats,
        http: true,
      },
      archivePlan: {
        target: ({ planId }) => ({ id: planId, type: 'plan' }),
        access: manage,
        handler: planning.archivePlan,
        http: true,
      },
      cancel: {
        target: ({ subscriptionId }) => ({ id: subscriptionId, type: 'subscription' }),
        access: onSubscription('subscriptions.change'),
        handler: lifecycle.cancel,
        http: true,
      },
      changePlan: {
        target: ({ subscriptionId }) => ({ id: subscriptionId, type: 'subscription' }),
        access: onSubscription('subscriptions.change'),
        handler: lifecycle.changePlan,
        http: true,
      },
      createOffer: {
        target: ({ subscriber }) => subscriber,
        access: manage,
        handler: offering.createOffer,
        http: true,
      },
      createPlan: { access: manage, handler: planning.createPlan, http: true },
      publishPlanVersion: {
        target: ({ planId }) => ({ id: planId, type: 'plan' }),
        access: manage,
        handler: planning.publishPlanVersion,
        http: true,
      },
      removeSeats: {
        target: ({ subscriptionId }) => ({ id: subscriptionId, type: 'subscription' }),
        access: onSubscription('subscriptions.change'),
        handler: lifecycle.removeSeats,
        http: true,
      },
      renew: {
        target: ({ subscriptionId }) => ({ id: subscriptionId, type: 'subscription' }),
        access: onSubscription('subscriptions.change'),
        handler: lifecycle.renew,
        http: true,
      },
      subscribe: {
        access: {
          action: 'subscriptions.subscribe',
          concerns: (_ctx, { subscriber }) => asSubscriber(subscriber),
        },
        handler: lifecycle.subscribe,
        http: true,
      },
      withdrawOffer: {
        target: ({ offerId }) => ({ id: offerId, type: 'offer' }),
        access: manage,
        handler: offering.withdrawOffer,
        http: true,
      },
    },
    queries: {
      get: { access: onSubscription('subscriptions.read'), handler: lifecycle.get, http: true },
      getOffer: { access: onOffer('subscriptions.read'), handler: offering.getOffer, http: true },
      getPlanVersion: { access: manage, handler: planning.getPlanVersion, http: true },
      getPublicPlan: { access: browse, handler: planning.getPublicPlan, http: true },
      list: {
        access: {
          action: 'subscriptions.read',
          concerns: (_ctx, { subscriber }) => (subscriber ? asSubscriber(subscriber) : []),
        },
        handler: lifecycle.list,
        // Le souscripteur est un objet : il ne s'écrit pas dans une adresse.
        http: { method: 'POST' },
      },
      listPublicPlans: { access: browse, handler: planning.listPublicPlans, http: true },
    },
    tables: [plans, versions, versionProducts, versionFeatures, subscriptionRows, periods, offers],
  })
