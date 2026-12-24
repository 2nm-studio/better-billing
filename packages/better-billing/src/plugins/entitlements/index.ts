/** Les droits : ce qu'un client peut faire maintenant, et ce qu'il lui reste. */
import type { QueryContext, Ref } from '../../core/index.js'
import { definePlugin, on } from '../../core/index.js'
import { getProduct } from '../catalog/contract/index.js'
import {
  SubscriptionPeriodActivated,
  SubscriptionSeatsAdded,
} from '../subscriptions/contract/events.js'
import {
  assignSeat,
  autoAssignSeat,
  check,
  confirm,
  consume,
  entitlementsApi,
  grant,
  list,
  listConsumptions,
  listSeatPools,
  release,
  releaseSeat,
  reserve,
  revoke,
} from './contract/index.js'
import type { Options } from './internal/grants.js'
import * as granting from './internal/grants.js'
import * as reading from './internal/read.js'
import * as seats from './internal/seats.js'
import * as usage from './internal/usage.js'
import {
  assignments,
  consumptions,
  counters,
  grants,
  grantValues,
  seatPools,
} from './repository/tables.js'

export type { Options as EntitlementsOptions } from './internal/grants.js'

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

const manage = { action: 'entitlements.manage', concerns: () => [] }

/** Les références sont des objets : elles ne s'écrivent pas dans une adresse. */
const post = { method: 'POST' } as const

const contract = entitlementsApi.define([
  check,
  list,
  listConsumptions,
  listSeatPools,
  consume,
  reserve,
  confirm,
  release,
  assignSeat,
  releaseSeat,
  autoAssignSeat,
  grant,
  revoke,
])

export const entitlements = (options: Options = {}) =>
  definePlugin(contract, {
    // `subscriptions` est facultatif : sans lui, les droits s'accordent à la main.
    on: [
      on(
        SubscriptionPeriodActivated,
        async (ctx, { data }) => await granting.periodActivated(options, ctx, data),
      ),
      on(
        SubscriptionSeatsAdded,
        async (ctx, { data }) => await granting.seatsAdded(options, ctx, data),
      ),
    ],
    optional: [SubscriptionPeriodActivated, SubscriptionSeatsAdded],
    requires: [getProduct],
    commands: {
      assignSeat: { access: seating, handler: seats.assignSeat, http: true },
      autoAssignSeat: {
        access: {
          action: 'entitlements.seats',
          concerns: (_ctx, { customer }) => asCustomer(customer),
        },
        handler: seats.autoAssignSeat,
        http: true,
      },
      confirm: { access: settling, handler: usage.confirm, http: true },
      consume: { access: taking, handler: usage.consume, http: true },
      grant: { access: manage, handler: granting.grant, http: true },
      release: { access: settling, handler: usage.release, http: true },
      releaseSeat: { access: seating, handler: seats.releaseSeat, http: true },
      reserve: { access: taking, handler: usage.reserve, http: true },
      revoke: { access: manage, handler: granting.revoke, http: true },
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
    tables: [seatPools, assignments, grants, grantValues, counters, consumptions],
  })
