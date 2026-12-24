/** Le système de paiement : il garde la trace de l'argent, les prestataires l'encaissent. */
import type { Filler } from '../../core/index.js'
import { definePlugin } from '../../core/index.js'
import {
  getPayment,
  listPayments,
  PaymentAttemptFailed,
  PaymentFailed,
  PaymentInitiated,
  PaymentProcessing,
  PaymentSucceeded,
  paymentProvider,
  paymentsApi,
} from './contract/index.js'
import { moveAttempt } from './internal/use-cases/move-attempt.js'
import { openAttempt } from './internal/use-cases/open-attempt.js'
import * as read from './internal/use-cases/read.js'
import { attempts, payments as paymentsTable, transitions } from './repository/tables.js'

const READ = 'payments.read'

const contract = paymentsApi.define([
  getPayment,
  listPayments,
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
}) =>
  definePlugin(contract, {
    lends: {
      provider: {
        getAttempt: (ctx, { attemptId }, instance) => read.getAttempt(ctx, attemptId, instance),
        moveAttempt,
        openAttempt,
      },
    },
    queries: {
      get: {
        access: {
          action: READ,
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
    tables: [paymentsTable, attempts, transitions],
  })
