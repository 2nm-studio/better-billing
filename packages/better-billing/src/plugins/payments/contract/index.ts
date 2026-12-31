/** Les pièces publiques des paiements : événements, requêtes et l'emplacement d'un prestataire. */
import { z } from 'zod'
import type { RawRequest } from '../../../core/index.js'
import { contract } from '../../../core/index.js'
import type { ProviderCheckout } from './checkout.js'
import { declaredMethod, paymentOption } from './checkout.js'

export type {
  AskedOptions,
  AskedStart,
  DeclaredMethod,
  PaymentOption,
  ProviderCheckout,
  Started,
} from './checkout.js'
export { paymentOption } from './checkout.js'
export { categoryIcons } from './icons.js'

export const paymentsApi = contract('payments', 1, {
  title: 'Paiements',
  description: 'Les paiements reçus ou tentés, et leurs prestataires.',
})

/** Les quatre catégories, communes à tous les prestataires. */
export const paymentStatus = z.enum(['initiated', 'processing', 'succeeded', 'failed'])
export type PaymentStatus = z.infer<typeof paymentStatus>

/** Une tentative peut en plus expirer : c'est Billing qui le décide, pas le prestataire. */
export const attemptStatus = z.enum([...paymentStatus.options, 'expired'])
export type AttemptStatus = z.infer<typeof attemptStatus>

const minutes = z.number().int().positive()

/** Combien de temps une tentative attend sa confirmation. */
export const expiry = z
  .object({ afterMinutes: minutes.optional(), defaultMinutes: minutes, minimumMinutes: minutes })
  .refine(
    ({ afterMinutes, minimumMinutes }) =>
      afterMinutes === undefined || afterMinutes >= minimumMinutes,
    'expiresAfterMinutes is below the minimum of the provider',
  )

/** Un objet de l'application : la cible d'un paiement, ou son payeur. */
export const ref = z.object({ id: z.string().min(1), type: z.string().min(1) })

const currency = z.string().regex(/^[A-Z]{3}$/u, 'three uppercase letters')

/** La plus petite unité de la monnaie : 30 000 F CFA s'écrit `30000`, 30 € s'écrit `3000`. */
export const money = { amountMinor: z.number().int().positive(), currency }

export const currencyPolicy = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('allow-all') }),
  z.object({ currencies: z.array(currency).min(1), mode: z.literal('allow') }),
  z.object({ currencies: z.array(currency).min(1), mode: z.literal('exclude') }),
])
export type CurrencyPolicy = z.infer<typeof currencyPolicy>

export interface ProviderState {
  /** Comparés à la tentative avant de la dire réussie. */
  readonly amountMinor?: number | undefined
  readonly currency?: string | undefined
  readonly providerStatus: string
}

export type StatusReader = (asked: {
  readonly reference: string
}) => Promise<ProviderState | undefined>

/** L'appel d'un prestataire, tel qu'il est arrivé. */
export type ProviderDelivery = Omit<RawRequest, 'path'>

export interface ProviderWebhook {
  /** La requête n'est pas encore interprétée : authentique ou non. */
  readonly verify: (delivery: ProviderDelivery) => boolean | Promise<boolean>
}

export const checkSignature = paymentsApi.query('checkSignature', {
  title: "Vérifier qu'un appel vient du prestataire",
  input: z.object({
    body: z.string(),
    headers: z.record(z.string(), z.string()),
    method: z.string(),
    provider: z.string(),
    url: z.string(),
  }),
  output: z.boolean(),
})

export const checkReference = paymentsApi.command('checkReference', {
  title: 'Demander au prestataire où en est une référence',
  input: z.object({ provider: z.string(), reference: z.string().min(1) }),
  output: z.object({ checked: z.boolean() }),
})

/** Ce qu'un prestataire déclare, vérifié au démarrage. */
export const providerDetails = z.object({
  /** Absent : le prestataire ne s'affiche pas sur le portail de paiement. */
  checkout: z.custom<ProviderCheckout>().optional(),
  /** Ce qu'il sait traiter. */
  currencies: z.union([z.literal('iso-4217'), z.array(currency).min(1)]),
  /** Ce que l'application restreint. */
  currencyPolicy: currencyPolicy.default({ mode: 'allow-all' }),
  /** Demande au prestataire où en est une tentative : la tâche `payments.verify` l'appelle. */
  status: z.custom<StatusReader>().optional(),
  /** Ses appels entrants. Demande `status` : c'est sa réponse qui change l'état. */
  webhook: z.custom<ProviderWebhook>().optional(),
  expiry,
  /** Ses états, chacun rangé dans une catégorie. */
  states: z.record(z.string().min(1), paymentStatus),
})
export type ProviderDetails = z.infer<typeof providerDetails>

const note = z.string().min(1).optional()
const reference = z.string().min(1).optional()

export const attemptRef = z.object({
  attemptId: z.string(),
  paymentId: z.string(),
  providerStatus: z.string(),
  status: attemptStatus,
})

/** Ce que les paiements prêtent à un prestataire, et rien d'autre. */
export const paymentProvider = paymentsApi.slot('provider', {
  details: providerDetails,
  lends: {
    getAttempt: {
      input: z.object({ attemptId: z.string() }),
      output: attemptRef.extend({ ...money, payer: ref, target: ref }).nullable(),
    },
    moveAttempt: {
      input: z.object({ attemptId: z.string(), note, providerStatus: z.string(), reference }),
      output: attemptRef,
    },
    openAttempt: {
      input: z.object({
        ...money,
        alongside: z.boolean().optional(),
        method: z.string().min(1).optional(),
        note,
        payer: ref,
        providerStatus: z.string(),
        reference,
        target: ref,
      }),
      output: attemptRef,
    },
  },
})

const transition = z.object({
  at: z.string(),
  fromStatus: z.string().nullable(),
  note: z.string().nullable(),
  status: attemptStatus,
  toStatus: z.string(),
})

const attempt = z.object({
  createdAt: z.string(),
  decidedAt: z.string().nullable(),
  history: z.array(transition),
  id: z.string(),
  method: z.string().nullable(),
  note: z.string().nullable(),
  provider: z.string(),
  providerStatus: z.string(),
  reference: z.string().nullable(),
  status: attemptStatus,
})

const summary = z.object({
  ...money,
  createdAt: z.string(),
  decidedAt: z.string().nullable(),
  id: z.string(),
  payer: ref,
  status: paymentStatus,
  target: ref,
})

export const getPayment = paymentsApi.query('get', {
  title: 'Lire un paiement',
  input: z.object({ paymentId: z.string() }),
  output: summary.extend({ attempts: z.array(attempt) }).nullable(),
})

export const listPayments = paymentsApi.query('list', {
  title: 'Lister les paiements',
  input: z.object({
    limit: z.number().int().min(1).max(100).default(50),
    offset: z.number().int().min(0).default(0),
    payer: ref.optional(),
    status: paymentStatus.optional(),
    target: ref.optional(),
  }),
  output: z.array(summary),
})

export const paymentStatusCounts = paymentsApi.query('statusCounts', {
  title: 'Compter les paiements par état',
  input: z.object({}),
  output: z.array(z.object({ count: z.number(), status: paymentStatus })),
})

/** Les boutons possibles pour ce montant, tous prestataires confondus. */
export const listOptions = paymentsApi.query('listOptions', {
  title: 'Lister les moyens de payer',
  input: z.object(money),
  output: z.array(paymentOption.extend({ provider: z.string() })),
})

/** Une ligne de la liste des moyens configurés. */
export const listedMethod = declaredMethod.partial({ family: true, method: true }).extend({
  /** `null` : toutes, sauf `excludedCurrencies`. */
  currencies: z.array(currency).nullable(),
  excludedCurrencies: z.array(currency).optional(),
  provider: z.string(),
})

export const listMethods = paymentsApi.query('listMethods', {
  title: 'Lister les moyens configurés',
  input: z.object({}),
  output: z.array(listedMethod),
})

/** Lancer un essai depuis un bouton. */
export const startAttempt = paymentsApi.command('startAttempt', {
  effect: 'money',
  title: 'Lancer un essai de paiement',
  input: z.object({
    ...money,
    /** Partir même si une autre tentative court : à l'appelant de borner le montant. */
    alongside: z.boolean().optional(),
    fields: z.record(z.string(), z.string()).default({}),
    method: z.string().min(1),
    payer: ref,
    provider: z.string().min(1),
    target: ref,
  }),
  output: attemptRef.extend({ redirectUrl: z.string().optional() }),
})

const paymentData = z.object({ ...money, payer: ref, paymentId: z.string(), target: ref })

/** `reference` manque quand le prestataire n'en a pas : au guichet, par exemple. */
const attemptData = paymentData.extend({
  attemptId: z.string(),
  provider: z.string(),
  providerStatus: z.string(),
  reference: z.string().optional(),
})

export const PaymentInitiated = paymentsApi.event('PaymentInitiated', {
  title: 'Paiement lancé',
  data: attemptData,
  type: 'billing.payment.initiated',
  version: 1,
})
export const PaymentProcessing = paymentsApi.event('PaymentProcessing', {
  title: 'Paiement en cours',
  data: attemptData,
  type: 'billing.payment.processing',
  version: 1,
})
export const PaymentAttemptFailed = paymentsApi.event('PaymentAttemptFailed', {
  title: 'Essai de paiement raté',
  data: attemptData,
  type: 'billing.payment.attempt_failed',
  version: 1,
})
export const PaymentAttemptExpired = paymentsApi.event('PaymentAttemptExpired', {
  title: 'Essai de paiement expiré',
  data: attemptData,
  type: 'billing.payment.attempt_expired',
  version: 1,
})
export const PaymentSucceeded = paymentsApi.event('PaymentSucceeded', {
  title: 'Paiement réussi',
  data: attemptData,
  type: 'billing.payment.succeeded',
  version: 1,
})
/** Le paiement entier n'aboutira pas : aucune tentative n'est en cause. */
export const PaymentFailed = paymentsApi.event('PaymentFailed', {
  title: 'Paiement échoué',
  data: paymentData,
  type: 'billing.payment.failed',
  version: 1,
})

export type OpenAttemptInput = z.output<typeof paymentProvider.lends.openAttempt.input>
export type MoveAttemptInput = z.output<typeof paymentProvider.lends.moveAttempt.input>
export type ListPaymentsInput = z.output<typeof listPayments.input>
