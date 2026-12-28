/** Les abonnements : ce qu'on vend de façon répétée, et qui l'a pris. */
import type { MountOptions, QueryContext, Ref, SchemaOptions } from '../../core/index.js'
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
  endCommitment,
  get,
  getDefaultPlan,
  getOffer,
  getPlanVersion,
  getPublicPlan,
  list,
  listOffers,
  listPlans,
  listPublicPlans,
  OfferCreated,
  publishPlanVersion,
  removeSeats,
  renew,
  SubscriptionCancelled,
  SubscriptionInstallmentOverdue,
  SubscriptionPaymentUnmatched,
  SubscriptionPeriodActivated,
  SubscriptionPeriodOpened,
  SubscriptionSeatsAdded,
  scheduleChange,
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
  trialFeatures,
  trials,
  versionDurations,
  versionFeatures,
  versionProducts,
  versions,
} from './repository/tables.js'

const asSubscriber = (ref: Ref | null) => (ref ? { subscriber: ref } : null)

const onSubscription = <const Action extends string>(action: Action) => ({
  action,
  resource: async (ctx: QueryContext, { subscriptionId }: { subscriptionId: string }) =>
    asSubscriber(await offering.subscriberOf(ctx, subscriptionId)),
})

const onOffer = <const Action extends string>(action: Action) => ({
  action,
  resource: async (ctx: QueryContext, { offerId }: { offerId: string }) =>
    asSubscriber(await offering.subscriberOfOffer(ctx, offerId)),
})

const manage = { action: 'subscriptions.manage' } as const
const browse = { action: 'subscriptions.browse' } as const

const contract = subscriptionsApi.define([
  createPlan,
  publishPlanVersion,
  archivePlan,
  getPlanVersion,
  getPublicPlan,
  getDefaultPlan,
  listPublicPlans,
  listPlans,
  listOffers,
  subscribe,
  get,
  list,
  renew,
  scheduleChange,
  cancel,
  changePlan,
  endCommitment,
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
  SubscriptionInstallmentOverdue,
  OfferCreated,
  SubscriptionPaymentUnmatched,
])

export const subscriptions = <const Schema extends SchemaOptions = Record<never, never>>(
  options: MountOptions & {
    readonly schema?: Schema | undefined
  } = {},
) =>
  definePlugin(contract, {
    basePath: options.basePath,
    relativePath: options.relativePath,
    schema: options.schema,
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
      endCommitment: {
        target: ({ subscriptionId }) => ({ id: subscriptionId, type: 'subscription' }),
        access: manage,
        handler: lifecycle.endCommitment,
        http: true,
      },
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
      scheduleChange: {
        target: ({ subscriptionId }) => ({ id: subscriptionId, type: 'subscription' }),
        access: onSubscription('subscriptions.change'),
        handler: lifecycle.scheduleChange,
        http: true,
      },
      subscribe: {
        access: {
          action: 'subscriptions.subscribe',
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
      getDefaultPlan: { access: browse, handler: planning.getDefaultPlan, http: true },
      getOffer: { access: onOffer('subscriptions.read'), handler: offering.getOffer, http: true },
      getPlanVersion: { access: manage, handler: planning.getPlanVersion, http: true },
      getPublicPlan: { access: browse, handler: planning.getPublicPlan, http: true },
      list: {
        access: {
          action: 'subscriptions.read',
        },
        handler: lifecycle.list,
        // Le souscripteur est un objet : il ne s'écrit pas dans une adresse.
        http: { method: 'POST' },
      },
      listOffers: {
        access: manage,
        handler: offering.listOffers,
      },
      listPlans: { access: manage, handler: planning.listPlans },
      listPublicPlans: { access: browse, handler: planning.listPublicPlans, http: true },
    },
    tasks: {
      // Rien d'autre n'agit à l'échéance.
      endTerms: { cron: '* * * * *', handler: lifecycle.endTerms },
    },
    tables: [
      plans,
      versions,
      versionProducts,
      versionDurations,
      versionFeatures,
      trialFeatures,
      trials,
      subscriptionRows,
      periods,
      offers,
    ],
  })
