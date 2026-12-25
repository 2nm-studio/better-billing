/** Les pièces publiques du portail de paiement. */
import { z } from 'zod'
import { contract } from '../../../core/index.js'
import { paymentOption, paymentStatus, ref } from '../../payments/contract/index.js'

export const checkoutApi = contract('checkout', 1, {
  title: 'Portail de paiement',
  description: 'Un lien, une page, un paiement.',
})

/** La cible d'une facture : le mot ne s'écrit pas à la main. */
export const invoiceTarget = (invoiceId: string) => ({ id: invoiceId, type: 'invoice' })

const amount = z.number().int().positive()
const currency = z.string().regex(/^[A-Z]{3}$/u, 'three uppercase letters')
const session = z.object({ sessionId: z.string().min(1) })

/** Absent : tout se paie en une fois. */
export const partialPayment = z.discriminatedUnion('mode', [
  z.object({ minimumMinor: amount.optional(), mode: z.literal('free') }),
  z.object({ amountsMinor: z.array(amount).min(2).max(24), mode: z.literal('installments') }),
])
export type PartialPayment = z.infer<typeof partialPayment>

export const sessionInput = z.object({
  /** Pour une facture, il se lit dans `invoicing`. */
  amountMinor: amount.optional(),
  currency: currency.optional(),
  expiresInDays: z.number().int().min(1).max(365).default(7),
  partial: partialPayment.optional(),
  payer: ref.optional(),
  /** Où renvoyer le payeur. Ce retour ne prouve rien. */
  returnUrl: z.url().optional(),
  target: ref,
})

export const sessionState = z.enum([
  'open',
  'processing',
  'partially_paid',
  'paid',
  'expired',
  'cancelled',
])

/** `#rgb` ou `#rrggbb` : la couleur finit dans une feuille de style. */
const colour = z.string().regex(/^#(?:[0-9a-f]{3}){1,2}$/iu, 'a hexadecimal colour')

/** Qui encaisse, tel que la page le montre. */
export const brand = z.object({
  logo: z.string().optional(),
  name: z.string().min(1),
  primary: colour.optional(),
  /** Déduite de `primary` quand elle manque. */
  secondary: colour.optional(),
})
export type Brand = z.infer<typeof brand>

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

export const createSession = checkoutApi.command('createSession', {
  title: 'Créer un lien de paiement',
  input: sessionInput,
  output: z.object({ sessionId: z.string(), token: z.string(), url: z.string() }),
})
export const cancelSession = checkoutApi.command('cancelSession', {
  title: 'Annuler un lien',
  input: session,
  output: session,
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
    status: paymentStatus,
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
