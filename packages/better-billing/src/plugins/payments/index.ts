/** Le système de paiement : il garde la trace de l'argent, les prestataires l'encaissent. */
import type { Filler } from '../../core/index.js'
import { definePlugin } from '../../core/index.js'
import {
  getPayment,
  listOptions,
  listPayments,
  listWebhooks,
  PaymentAttemptFailed,
  PaymentFailed,
  PaymentInitiated,
  PaymentProcessing,
  PaymentSucceeded,
  paymentProvider,
  paymentsApi,
  startAttempt,
} from './contract/index.js'
import * as collect from './internal/use-cases/collect.js'
import { moveAttempt } from './internal/use-cases/move-attempt.js'
import { openAttempt } from './internal/use-cases/open-attempt.js'
import * as read from './internal/use-cases/read.js'
import { verify } from './internal/use-cases/verify.js'
import * as inbound from './internal/use-cases/webhooks.js'
import { attempts, payments as paymentsTable, transitions, webhooks } from './repository/tables.js'

const READ = 'payments.read'

const contract = paymentsApi.define([
  getPayment,
  listPayments,
  listOptions,
  listWebhooks,
  startAttempt,
  paymentProvider,
  PaymentInitiated,
  PaymentProcessing,
  PaymentAttemptFailed,
  PaymentSucceeded,
  PaymentFailed,
])

export const payments = <const Providers extends readonly Filler<'payments', 'provider'>[]>({
  providers,
}: {
  readonly providers: Providers
}) => {
  const offering = () => collect.declared(providers)
  return definePlugin(contract, {
    // Sans règle d'accès : seule l'application, ou un plugin, lance un essai ainsi.
    commands: {
      startAttempt: {
        target: ({ target }) => target,
        handler: async (ctx, input) => await collect.start(offering(), ctx, input),
      },
    },
    lends: {
      provider: {
        getAttempt: (ctx, { attemptId }, instance) => read.getAttempt(ctx, attemptId, instance),
        moveAttempt,
        openAttempt,
      },
    },
    queries: {
      // Sans adresse : les corps reçus portent des données de payeurs.
      listWebhooks: { handler: inbound.list },
      listOptions: {
        handler: (_ctx, input) => collect.listOptions(offering(), input),
      },
      get: {
        access: {
          action: READ,
          resource: async (ctx, { paymentId }) => await read.getPayment(ctx, paymentId),
          concerns: async (ctx, { paymentId }) => {
            const found = await read.getPayment(ctx, paymentId)
            return found ? [{ as: 'payer', ref: found.payer }] : null
          },
        },
        handler: (ctx, { paymentId }) => read.getPayment(ctx, paymentId),
        http: true,
      },
      list: {
        access: {
          action: READ,
          // Sans filtre, personne n'est concerné : à l'application de dire qui lit tout.
          concerns: (_ctx, { payer, target }) => [
            ...(payer ? [{ as: 'payer', ref: payer }] : []),
            ...(target ? [{ as: 'target', ref: target }] : []),
          ],
        },
        handler: read.listPayments,
        http: { method: 'POST' },
      },
    },
    slots: { provider: providers },
    // Sans webhook, c'est en demandant qu'on apprend le sort d'un paiement à distance.
    tasks: {
      verify: {
        cron: '* * * * *',
        handler: async (ctx) => {
          await inbound.retry(ctx, offering())
          await verify(ctx, offering())
        },
      },
    },
    webhook: async (ctx, delivery) => await inbound.receive(ctx, offering(), delivery),
    tables: [paymentsTable, attempts, transitions, webhooks],
  })
}
