/** Le système de paiement : il garde la trace de l'argent, les prestataires l'encaissent. */
import type { Filler, MountOptions, SchemaOptions } from '../../core/index.js'
import { definePlugin } from '../../core/index.js'
import {
  checkReference,
  checkSignature,
  getPayment,
  listMethods,
  listOptions,
  listPayments,
  PaymentAttemptExpired,
  PaymentAttemptFailed,
  PaymentFailed,
  PaymentInitiated,
  PaymentProcessing,
  PaymentSucceeded,
  paymentProvider,
  paymentStatusCounts,
  paymentsApi,
  startAttempt,
} from './contract/index.js'
import * as collect from './internal/use-cases/collect.js'
import * as inbound from './internal/use-cases/inbound.js'
import { moveAttempt } from './internal/use-cases/move-attempt.js'
import { openAttempt } from './internal/use-cases/open-attempt.js'
import * as read from './internal/use-cases/read.js'
import { verify } from './internal/use-cases/verify.js'
import { attempts, payments as paymentsTable, transitions } from './repository/tables.js'

const READ = 'payments.read'

const contract = paymentsApi.define([
  getPayment,
  listPayments,
  paymentStatusCounts,
  listMethods,
  listOptions,
  checkSignature,
  checkReference,
  startAttempt,
  paymentProvider,
  PaymentInitiated,
  PaymentProcessing,
  PaymentAttemptExpired,
  PaymentAttemptFailed,
  PaymentSucceeded,
  PaymentFailed,
])

/** Ce que les paiements publient, à donner à `webhooks({ sends })`. */
export const events = contract.pieces.filter((piece) => piece.kind === 'event')

export const payments = <
  const Providers extends readonly Filler<'payments', 'provider'>[],
  const Schema extends SchemaOptions = Record<never, never>,
>({
  schema,
  basePath,
  relativePath,
  providers,
}: MountOptions & {
  readonly providers: Providers
  readonly schema?: Schema | undefined
}) => {
  const offering = () => collect.declared(providers)
  return definePlugin(contract, {
    basePath,
    relativePath,
    schema,
    // Sans règle d'accès : seule l'application, ou un plugin, lance un essai ainsi.
    commands: {
      checkReference: {
        target: ({ provider, reference }) => ({
          id: `${provider}/${reference}`,
          type: 'payment-reference',
        }),
        handler: async (ctx, input) => await inbound.check(ctx, offering(), input),
      },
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
      checkSignature: { handler: async (_ctx, input) => await inbound.signed(offering(), input) },
      listMethods: {
        access: { action: 'payments.listMethods' },
        handler: (ctx) =>
          collect.listMethods(offering()).map(({ logo, viaLogo, ...method }) => ({
            ...method,
            ...(logo && { logo: ctx.fileUrl(logo) }),
            ...(viaLogo && { viaLogo: ctx.fileUrl(viaLogo) }),
          })),
        http: true,
      },
      listOptions: {
        handler: (ctx, input) =>
          collect.listOptions(offering(), input).map(({ logo, viaLogo, ...option }) => ({
            ...option,
            ...(logo && { logo: ctx.fileUrl(logo) }),
            ...(viaLogo && { viaLogo: ctx.fileUrl(viaLogo) }),
          })),
      },
      get: {
        access: {
          action: READ,
          resource: async (ctx, { paymentId }) => await read.getPayment(ctx, paymentId),
        },
        handler: (ctx, { paymentId }) => read.getPayment(ctx, paymentId),
        http: true,
      },
      statusCounts: {
        access: { action: READ },
        handler: async (ctx) => await read.statusCounts(ctx),
      },
      list: {
        access: {
          action: READ,
          // Sans filtre, personne n'est concerné : à l'application de dire qui lit tout.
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
          await verify(ctx, offering())
        },
      },
    },
    tables: [paymentsTable, attempts, transitions],
  })
}
