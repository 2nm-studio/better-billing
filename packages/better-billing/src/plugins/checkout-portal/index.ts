/** Le portail de paiement : il compose les paiements et, s'il est là, la facturation. */

import type { MountOptions, SchemaOptions } from '../../core/index.js'
import { definePlugin } from '../../core/index.js'
import { getBrand } from '../branding/contract/index.js'
import {
  getDocument,
  get as getInvoice,
  produceDocument,
  settlementOfPayment,
} from '../invoicing/contract/index.js'
import { listOptions, listPayments, startAttempt } from '../payments/contract/index.js'
import * as contracts from './contract/index.js'
import { hostedPage } from './hosted-page.js'
import * as sessions from './internal/sessions.js'
import { sessions as sessionsTable } from './repository/tables.js'

export type { Brand, PartialPayment, SessionView } from './contract/index.js'
export type { Payable, Payables, PayableType } from './internal/sessions.js'

/** Le jeton du lien ouvre sa session, et elle seule. */
const holderOf = async (ctx: sessions.Reading, token: string, input: unknown) => {
  const found = await sessions.resolveToken(ctx, token)
  const asked = typeof input === 'object' && input && 'sessionId' in input && input.sessionId
  return found && found.sessionId === asked
    ? { id: found.sessionId, type: sessions.SESSION }
    : undefined
}

const own = <const Action extends string>(action: Action) => ({
  action,
  resource: async (ctx: sessions.Reading, { sessionId }: { sessionId: string }) =>
    await sessions.find(ctx, sessionId),
  token: { header: 'x-billing-token', verify: holderOf },
})

export interface CheckoutOptions extends MountOptions {
  /** Ordonne, renomme ou masque les boutons de la page. */
  readonly options?: sessions.ArrangeOptions
  /** Le chemin de votre page de paiement ; absent, le lien mène à la page de Billing. */
  readonly page?: string | undefined
  /** Le nom de domaine de cette page, s'il diffère du `publicUrl` de `createBilling`. */
  readonly publicUrl?: string | undefined
}

/** `billing.$as` et le navigateur passent ici ; votre serveur, non. */
const creating = <Type extends string>(payables: sessions.Payables, fromBrowser: boolean) => ({
  action: 'checkout.create' as const,
  resource: async (
    ctx: sessions.Reading,
    { partial, target }: { partial?: unknown; target: { id: string; type: Type } },
  ) =>
    // Le payeur ne s'accorde pas lui-même des tranches.
    fromBrowser && partial ? null : await sessions.itemOf(ctx, payables, target),
})

export const checkoutPortal = <
  const Schema extends SchemaOptions = Record<never, never>,
  const Declared extends sessions.Payables = Record<never, never>,
>({
  schema,
  basePath,
  relativePath,
  options: arrange = (offered) => offered,
  page,
  payables,
  publicUrl,
}: CheckoutOptions & {
  /** Vos types de cibles ; `invoice` est fourni quand `invoicing` est là. */
  readonly payables?: Declared | undefined
  readonly schema?: Schema | undefined
} = {}) => {
  type Type = (keyof Declared & string) | 'invoice'
  const declared: sessions.Payables = payables ?? {}
  const createHostedSession = contracts.hostedSession<Type>()
  const createHeadlessSession = contracts.headlessSession<Type>()
  const contract = contracts.checkoutApi.define([
    createHostedSession,
    createHeadlessSession,
    contracts.cancelSession,
    contracts.renewSession,
    contracts.resolve,
    contracts.get,
    contracts.listSessions,
    contracts.pay,
    contracts.document,
    contracts.regenerateDocument,
  ])

  return definePlugin(contract, {
    basePath,
    relativePath,
    schema,
    commands: {
      cancelSession: {
        access: { action: 'checkout.cancel' },
        target: ({ sessionId }) => ({ id: sessionId, type: 'checkout-session' }),
        handler: async (ctx, { sessionId }) => await sessions.cancelSession(ctx, sessionId),
      },
      renewSession: {
        access: { action: 'checkout.renew' },
        target: ({ sessionId }) => ({ id: sessionId, type: 'checkout-session' }),
        handler: async (ctx, { sessionId }) =>
          await sessions.renewSession(ctx, { page, publicUrl }, sessionId),
      },
      createHeadlessSession: {
        access: creating<Type>(declared, true),
        target: ({ target }) => target,
        handler: async (ctx, input) => await sessions.createSession(ctx, declared, input),
        http: true,
      },
      createHostedSession: {
        access: creating<Type>(declared, false),
        target: ({ target }) => target,
        handler: async (ctx, input) =>
          await sessions.createHosted(
            ctx,
            { payables: declared, where: { page, publicUrl } },
            input,
          ),
      },
      pay: {
        target: ({ sessionId }) => ({ id: sessionId, type: 'checkout-session' }),
        access: own('checkout.pay'),
        handler: async (ctx, input) => await sessions.pay(ctx, input),
        http: true,
      },
      regenerateDocument: {
        target: ({ sessionId }) => ({ id: sessionId, type: 'checkout-session' }),
        access: own('checkout.document'),
        handler: async (ctx, input) => {
          const owned = await sessions.documentOfSession(ctx, input)
          const produce = ctx.use(produceDocument)
          if (!produce) {
            throw sessions.refusal('DOCUMENT_NOT_IN_SESSION', 'invoicing is not installed')
          }
          return await produce(owned)
        },
        http: true,
      },
    },
    optional: [getInvoice, settlementOfPayment, getDocument, produceDocument, getBrand],
    queries: {
      listSessions: {
        access: { action: 'checkout.list' },
        handler: async (ctx, input) => await sessions.listSessions(ctx, input),
      },
      document: {
        access: own('checkout.document'),
        handler: async (ctx, input) => {
          const owned = await sessions.documentOfSession(ctx, input)
          const read = ctx.use(getDocument)
          if (!read) {
            throw sessions.refusal('DOCUMENT_NOT_IN_SESSION', 'invoicing is not installed')
          }
          return await read(owned)
        },
        http: true,
      },
      get: {
        access: own('checkout.get'),
        handler: async (ctx, { sessionId }) => await sessions.view(ctx, sessionId, { arrange }),
        http: true,
      },
      resolve: {
        // La page de Billing ne connaît que son jeton : il suffit à retrouver la session.
        access: {
          action: 'checkout.get',
          resource: async (ctx: sessions.Reading, { token }: { token: string }) =>
            await sessions.resolveToken(ctx, token),
          token: {
            header: 'x-billing-token',
            verify: async (ctx: sessions.Reading, token: string, input: unknown) => {
              const asked = typeof input === 'object' && input && 'token' in input && input.token
              const found = token === asked ? await sessions.resolveToken(ctx, token) : null
              return found ? { id: found.sessionId, type: sessions.SESSION } : undefined
            },
          },
        },
        handler: async (ctx, { token }) => await sessions.resolveToken(ctx, token),
        // Le jeton voyage dans le corps et l'en-tête, jamais dans une adresse journalisée.
        http: { method: 'POST' },
      },
    },
    pages: { payment: hostedPage },
    requires: [listOptions, listPayments, startAttempt],
    tables: [sessionsTable],
  })
}

export type { Reading } from './internal/sessions.js'
