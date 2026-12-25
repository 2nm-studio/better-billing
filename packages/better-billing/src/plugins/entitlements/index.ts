/** Les droits : ce qu'un client peut faire maintenant, et ce qu'il lui reste. */
import type { QueryContext, Ref } from '../../core/index.js'
import { definePlugin, on } from '../../core/index.js'
import { getProduct } from '../catalog/contract/index.js'
import {
  SubscriptionCancelled,
  SubscriptionPeriodActivated,
  SubscriptionPeriodOpened,
  SubscriptionSeatsAdded,
} from '../subscriptions/contract/index.js'
import {
  assignSeat,
  check,
  claimOverage,
  confirm,
  consume,
  entitlementsApi,
  grant,
  list,
  listConsumptions,
  listSeatPools,
  OverageClaimed,
  record,
  release,
  releaseSeat,
  removeBeneficiaries,
  removeBeneficiary,
  reserve,
  revoke,
  setBeneficiaries,
  setBeneficiary,
} from './contract/index.js'
import * as granting from './internal/grants.js'
import * as reading from './internal/read.js'
import * as seats from './internal/seats.js'
import * as usage from './internal/usage.js'
import {
  assignments,
  beneficiaries,
  consumptions,
  counters,
  grants,
  grantValues,
  seatPools,
} from './repository/tables.js'

const asCustomer = (ref: Ref | null) => (ref ? [{ as: 'customer', ref }] : null)

/** Le client, et la personne quand on en nomme une. */
const holding = {
  action: 'entitlements.read',
  concerns: (
    _ctx: QueryContext,
    { beneficiary, customer }: { beneficiary?: Ref | undefined; customer: Ref },
  ) => [
    { as: 'customer', ref: customer },
    ...(beneficiary ? [{ as: 'beneficiary', ref: beneficiary }] : []),
  ],
}

const taking = {
  action: 'entitlements.use',
  concerns: (_ctx: QueryContext, { customer }: { customer: Ref }) => asCustomer(customer),
}

const settling = {
  action: 'entitlements.use',
  concerns: async (ctx: QueryContext, { operationKey }: { operationKey: string }) =>
    asCustomer(await usage.customerOf(ctx, operationKey)),
}

const seating = {
  action: 'entitlements.seats',
  concerns: async (ctx: QueryContext, { poolId }: { poolId: string }) =>
    asCustomer(await reading.customerOfPool(ctx, poolId)),
}

const listing = {
  action: 'entitlements.seats',
  concerns: (_ctx: QueryContext, { customer }: { customer: Ref }) => asCustomer(customer),
}

const manage = { action: 'entitlements.manage', concerns: () => [] }

/** Les références sont des objets : elles ne s'écrivent pas dans une adresse. */
const post = { method: 'POST' } as const

const contract = entitlementsApi.define([
  check,
  list,
  listConsumptions,
  listSeatPools,
  consume,
  record,
  claimOverage,
  reserve,
  confirm,
  release,
  assignSeat,
  releaseSeat,
  removeBeneficiaries,
  removeBeneficiary,
  setBeneficiaries,
  setBeneficiary,
  grant,
  revoke,
  OverageClaimed,
])

export const entitlements = () =>
  definePlugin(contract, {
    // `subscriptions` est facultatif : sans lui, les droits s'accordent à la main.
    on: [
      // Les dépassements se réclament d'eux-mêmes au renouvellement et à la résiliation.
      on(SubscriptionPeriodOpened, async (ctx, { data }) => {
        if (data.kind === 'renewal') {
          await usage.claimOverage(ctx, data)
        }
      }),
      on(SubscriptionCancelled, async (ctx, { data }) => {
        await usage.claimOverage(ctx, data)
      }),
      on(
        SubscriptionPeriodActivated,
        async (ctx, { data }) => await granting.periodActivated(ctx, data),
      ),
      on(SubscriptionSeatsAdded, async (ctx, { data }) => await granting.seatsAdded(ctx, data)),
    ],
    optional: [
      SubscriptionCancelled,
      SubscriptionPeriodOpened,
      SubscriptionPeriodActivated,
      SubscriptionSeatsAdded,
    ],
    requires: [getProduct],
    commands: {
      assignSeat: {
        target: ({ poolId }) => ({ id: poolId, type: 'seat-pool' }),
        access: seating,
        handler: seats.assignSeat,
        http: true,
      },
      claimOverage: {
        target: ({ subscriptionId }) => ({ id: subscriptionId, type: 'subscription' }),
        access: manage,
        handler: usage.claimOverage,
        http: true,
      },
      confirm: {
        target: ({ operationKey }) => ({ id: operationKey, type: 'operation' }),
        access: settling,
        handler: usage.confirm,
        http: true,
      },
      consume: {
        target: ({ customer }) => customer,
        access: taking,
        handler: usage.consume,
        http: true,
      },
      record: {
        target: ({ customer }) => customer,
        access: taking,
        handler: usage.record,
        http: true,
      },
      grant: {
        target: ({ customer }) => customer,
        access: manage,
        handler: granting.grant,
        http: true,
      },
      release: {
        target: ({ operationKey }) => ({ id: operationKey, type: 'operation' }),
        access: settling,
        handler: usage.release,
        http: true,
      },
      releaseSeat: {
        target: ({ poolId }) => ({ id: poolId, type: 'seat-pool' }),
        access: seating,
        handler: seats.releaseSeat,
        http: true,
      },
      removeBeneficiaries: {
        target: ({ customer }) => customer,
        access: listing,
        handler: seats.removeBeneficiaries,
        http: true,
      },
      // Au singulier : la même fonction, avec une seule personne.
      removeBeneficiary: {
        target: ({ customer }) => customer,
        access: listing,
        handler: (ctx, { beneficiary, customer }) =>
          seats.removeBeneficiaries(ctx, { beneficiaries: [beneficiary], customer }),
        http: true,
      },
      reserve: {
        target: ({ customer }) => customer,
        access: taking,
        handler: usage.reserve,
        http: true,
      },
      revoke: {
        target: ({ grantId }) => ({ id: grantId, type: 'grant' }),
        access: manage,
        handler: granting.revoke,
        http: true,
      },
      setBeneficiaries: {
        target: ({ customer }) => customer,
        access: listing,
        handler: seats.setBeneficiaries,
        http: true,
      },
      setBeneficiary: {
        target: ({ customer }) => customer,
        access: listing,
        handler: (ctx, { beneficiary, customer }) =>
          seats.setBeneficiaries(ctx, { beneficiaries: [beneficiary], customer }),
        http: true,
      },
    },
    queries: {
      check: { access: holding, handler: reading.check, http: post },
      list: { access: holding, handler: reading.list, http: post },
      listConsumptions: { access: holding, handler: reading.listConsumptions, http: post },
      listSeatPools: {
        access: {
          action: 'entitlements.read',
          concerns: (_ctx, { customer }) => asCustomer(customer),
        },
        handler: reading.listSeatPools,
        http: post,
      },
    },
    tables: [seatPools, assignments, beneficiaries, grants, grantValues, counters, consumptions],
  })
