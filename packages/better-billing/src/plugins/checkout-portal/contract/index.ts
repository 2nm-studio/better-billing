/** Les pièces publiques du portail de paiement. */

import { z } from 'zod'
import { contract } from '../../../core/index.js'
import { brand } from '../../branding/contract/index.js'
import { attemptStatus, paymentOption, paymentStatus } from '../../payments/contract/index.js'

export type { Brand } from '../../branding/contract/index.js'

export const checkoutApi = contract('checkout', 1, {
  title: 'Portail de paiement',
  description: 'Un lien, une page, un paiement.',
})

const amount = z.number().int().positive()
const currency = z.string().regex(/^[A-Z]{3}$/u, 'three uppercase letters')
const session = z.object({ sessionId: z.string().min(1) })

/** Absent : tout se paie en une fois. */
export const partialPayment = z.discriminatedUnion('mode', [
  z.object({ minimumMinor: amount.optional(), mode: z.literal('free') }),
  z.object({ amountsMinor: z.array(amount).min(2).max(24), mode: z.literal('installments') }),
])
export type PartialPayment = z.infer<typeof partialPayment>

/** Le type est vérifié à la compilation ; un type non déclaré a sa propre erreur. */
function typeName<Type extends string>(): z.ZodType<Type, Type>
function typeName() {
  return z.string().min(1)
}
const targetOf = <Type extends string>() =>
  z.object({ id: z.string().min(1), type: typeName<Type>() })

const sessionInput = <Type extends string>() => ({
  expiresInDays: z.number().int().min(1).max(365).default(7),
  partial: partialPayment.optional(),
  target: targetOf<Type>(),
})

export const sessionState = z.enum([
  'open',
  'processing',
  'partially_paid',
  'paid',
  'expired',
  'cancelled',
])

export const sessionView = z.object({
  brand: brand.nullable(),
  amountMinor: z.number(),
  currency,
  dueMinor: z.number(),
  expiresAt: z.string(),
  invoice: z
    .object({ invoiceId: z.string(), number: z.string().nullable(), totalMinor: z.number() })
    .nullable(),
  /** Ce que le prochain paiement doit être, ou son minimum quand le montant est libre. */
  nextMinor: z.number(),
  options: z.array(paymentOption.extend({ provider: z.string() })),
  paidMinor: z.number(),
  partial: partialPayment.nullable(),
  /** Ce qu'on peut payer maintenant : le reste dû, moins ce qui est en vérification. */
  payableMinor: z.number(),
  pendingMinor: z.number(),
  payments: z.array(
    z.object({
      amountMinor: z.number(),
      decidedAt: z.string().nullable(),
      paymentId: z.string(),
      receipt: z.object({ number: z.string().nullable(), settlementId: z.string() }).nullable(),
      status: paymentStatus,
    }),
  ),
  returnUrl: z.string().nullable(),
  state: sessionState,
})
export type SessionView = z.infer<typeof sessionView>

const documentInput = session.extend({
  id: z.string().min(1),
  type: z.enum(['invoice', 'receipt']),
})
const documentOutput = z.object({
  base64: z.string().optional(),
  contentType: z.string().optional(),
  fileName: z.string().optional(),
  status: z.enum(['pending', 'ready']),
})

export const hostedSession = <Type extends string>() =>
  checkoutApi.command('createHostedSession', {
    title: 'Créer un lien de paiement',
    input: z.object({
      ...sessionInput<Type>(),
      /** Où renvoyer le payeur. Ce retour ne prouve rien. */
      returnUrl: z.url().optional(),
    }),
    output: z.object({ sessionId: z.string(), url: z.string() }),
  })
export const headlessSession = <Type extends string>() =>
  checkoutApi.command('createHeadlessSession', {
    title: 'Ouvrir une session de paiement',
    input: z.object(sessionInput<Type>()),
    output: z.object({ sessionId: z.string(), token: z.string() }),
  })
export const cancelSession = checkoutApi.command('cancelSession', {
  title: 'Annuler un lien',
  input: session,
  output: session,
})
export const renewSession = checkoutApi.command('renewSession', {
  title: 'Renouveler un lien',
  input: session,
  output: z.object({ sessionId: z.string(), url: z.string() }),
})
export const resolve = checkoutApi.query('resolve', {
  title: 'Retrouver un lien par son jeton',
  input: z.object({ token: z.string().min(1) }),
  output: session.nullable(),
})
export const get = checkoutApi.query('get', {
  title: 'Afficher la page de paiement',
  input: session,
  output: sessionView,
})
export const listSessions = checkoutApi.query('listSessions', {
  title: 'Lister les liens de paiement',
  input: z.object({
    limit: z.number().int().min(1).max(100).default(50),
    offset: z.number().int().min(0).default(0),
  }),
  output: z.array(
    z.object({
      amountMinor: z.number(),
      cancelledAt: z.string().nullable(),
      createdAt: z.string(),
      currency,
      expiresAt: z.string(),
      partial: z.boolean(),
      payer: z.object({ id: z.string(), type: z.string() }),
      sessionId: z.string(),
      target: z.object({ id: z.string(), type: z.string() }),
    }),
  ),
})
export const pay = checkoutApi.command('pay', {
  effect: 'money',
  title: 'Payer',
  input: session.extend({
    amountMinor: amount,
    fields: z.record(z.string(), z.string()).default({}),
    method: z.string().min(1),
    provider: z.string().min(1),
  }),
  output: z.object({
    attemptId: z.string(),
    paymentId: z.string(),
    redirectUrl: z.string().optional(),
    status: attemptStatus,
  }),
})
export const document = checkoutApi.query('document', {
  title: 'Télécharger le document',
  input: documentInput,
  output: documentOutput,
})
export const regenerateDocument = checkoutApi.command('regenerateDocument', {
  title: 'Régénérer le document',
  input: documentInput,
  output: documentOutput,
})
