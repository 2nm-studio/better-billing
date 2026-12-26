/** Le portail de paiement : il compose les paiements et, s'il est là, la facturation. */

import type { MountOptions, Policy, SchemaOptions } from '../../core/index.js'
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
import * as sessions from './internal/sessions.js'
import { sessions as sessionsTable } from './repository/tables.js'

export type { Brand, PartialPayment, SessionView } from './contract/index.js'
export { invoiceTarget } from './contract/index.js'

const SESSION = 'checkout-session'

/** Le porteur d'un lien n'agit que sur sa session. */
const ownSession: Policy = ({ caller, input }) =>
  caller.type === SESSION && input.sessionId === caller.id

/** À étaler dans `policies` : ce que la page de paiement a le droit de faire. */
export const checkoutPolicies = () => ({
  'checkout.document': ownSession,
  'checkout.get': ownSession,
  'checkout.pay': ownSession,
})

/** L'appelant d'une requête qui porte le jeton d'un lien. */
export const sessionCaller = (sessionId: string) => ({ id: sessionId, type: SESSION })

const contract = contracts.checkoutApi.define([
  contracts.createSession,
  contracts.cancelSession,
  contracts.resolve,
  contracts.get,
  contracts.pay,
  contracts.document,
  contracts.regenerateDocument,
])

const own = (action: string) => ({
  action,
  resource: async (ctx: sessions.Reading, { sessionId }: { sessionId: string }) =>
    await sessions.find(ctx, sessionId),
})

export interface CheckoutOptions extends MountOptions {
  /** Ordonne, renomme ou masque les boutons de la page. */
  readonly options?: sessions.ArrangeOptions
  /** Le chemin de votre page de paiement, par exemple `/paiement` : le jeton y est ajouté. */
  readonly page: string
  /** Le nom de domaine de cette page, s'il diffère du `publicUrl` de `createBilling`. */
  readonly publicUrl?: string | undefined
}

export const checkout = <const Schema extends SchemaOptions = Record<never, never>>({
  schema,
  basePath,
  relativePath,
  options: arrange = (offered) => offered,
  page,
  publicUrl,
}: CheckoutOptions & {
  readonly schema?: Schema | undefined
}) =>
  definePlugin(contract, {
    basePath,
    relativePath,
    schema,
    commands: {
      cancelSession: {
        target: ({ sessionId }) => ({ id: sessionId, type: 'checkout-session' }),
        handler: async (ctx, { sessionId }) => await sessions.cancelSession(ctx, sessionId),
      },
      createSession: {
        target: ({ target }) => target,
        handler: async (ctx, input) =>
          await sessions.createSession({ page, publicUrl }, ctx, input),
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
        handler: async (ctx, { token }) => await sessions.resolveToken(ctx, token),
      },
    },
    requires: [listOptions, listPayments, startAttempt],
    tables: [sessionsTable],
  })
