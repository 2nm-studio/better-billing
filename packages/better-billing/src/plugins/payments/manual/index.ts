/** Le règlement manuel : l'argent circule hors de la bibliothèque, une personne le constate. */
import { z } from 'zod'
import type { FillerContext } from '../../../core/index.js'
import { BillingError, publicFiles } from '../../../core/index.js'
import type { CurrencyPolicy, ProviderCheckout } from '../contract/index.js'
import { attemptRef, money, paymentProvider, ref } from '../contract/index.js'
import type { Instructions, ManualMethod } from './methods.js'
import { assertDistinct, FORMATS } from './methods.js'

export type { Instructions, ManualMethod } from './methods.js'
export { bankTransfer, mobileMoneyTransfer } from './methods.js'

export interface ManualOptions {
  /** La pastille de ses boutons, quand une autre instance les proposerait aussi. */
  readonly badge?: string
  /** Le bouton du portail de paiement ; `false` le retire (un guichet). */
  readonly checkout?: false | { readonly label?: string }
  readonly currencyPolicy?: CurrencyPolicy
  /** Une déclaration sans confirmation expire ; 7 jours par défaut, 1 heure au moins. */
  readonly expiresAfterMinutes?: number | undefined
  readonly instructions?: (asked: { amountMinor: number; currency: string }) => Instructions
  /** Un bouton par moyen ; absent : le seul bouton « Virement ». */
  readonly methods?: readonly ManualMethod[]
}

type Owner = FillerContext<typeof paymentProvider.lends>

const settlement = z.object({ ...money, payer: ref, target: ref })
const text = z.string().min(1)

/** La tentative visée, avec son payeur. */
const attemptOf = async (ctx: Owner, { attemptId }: { attemptId: string }) =>
  await ctx.owner.getAttempt({ attemptId })

const referenceOf = (family: ManualMethod['family']) => [
  {
    label: family === 'mobile_money' ? 'Référence de la transaction' : 'Référence du virement',
    name: 'reference',
  },
]

/** Le bouton d'une application qui ne déclare aucun moyen. */
const single = ({ checkout, instructions }: ManualOptions): ManualMethod => ({
  currencies: [],
  family: 'bank',
  instructions: (asked) => instructions?.(asked) ?? { format: 'text', value: '' },
  label: (checkout || undefined)?.label ?? 'Virement',
  method: 'bank_transfer',
})

/** Le payeur paie de son côté, puis donne sa référence ; une personne confirme. */
const transfer = (options: ManualOptions): ProviderCheckout | undefined => {
  const { badge, checkout, instructions, methods } = options
  if (checkout === false) {
    return
  }
  const declared = methods ?? [single(options)]
  for (const { logo } of declared) {
    publicFiles.refuseDataUri(logo, 'manualProvider')
  }
  assertDistinct(declared)
  return {
    methods: () =>
      declared.map(({ country, currencies, family, label, logo, method }) => ({
        ...(badge ? { badge } : {}),
        ...(country && { country }),
        ...(currencies.length > 0 && { currencies: [...currencies] }),
        family,
        label,
        ...(logo && { logo }),
        method,
      })),
    options: (asked) =>
      declared
        .filter(({ currencies }) => !methods || currencies.includes(asked.currency))
        .map((method) => ({
          ...(badge ? { badge } : {}),
          family: method.family,
          fields: referenceOf(method.family),
          instructions: methods || instructions ? method.instructions(asked) : null,
          label: method.label,
          ...(method.logo ? { logo: method.logo } : {}),
          ...(method.country ? { country: method.country } : {}),
          method: method.method,
        })),
    start: ({ fields, method }) => {
      const reference = fields.reference?.trim()
      if (!reference) {
        throw new BillingError('REFERENCE_REQUIRED', `REFERENCE_REQUIRED: ${method}`)
      }
      return { providerStatus: 'declared', reference }
    },
  }
}

const build = <const Id extends string>(id: Id, options: ManualOptions) => {
  const { currencyPolicy, instructions } = options
  return paymentProvider.fill(id, {
    commands: {
      confirm: {
        target: ({ attemptId }) => ({ id: attemptId, type: 'payment-attempt' }),
        effect: 'money',
        title: 'Confirmer un virement',
        access: { action: 'payments.validate', resource: attemptOf },
        handler: (ctx, { attemptId, note }) =>
          ctx.owner.moveAttempt({ attemptId, note, providerStatus: 'confirmed' }),
        http: true,
        input: z.object({ attemptId: text, note: text.optional() }),
        output: attemptRef,
      },
      declare: {
        target: ({ target }) => target,
        effect: 'money',
        title: 'Déclarer un virement',
        access: { action: 'payments.declare' },
        handler: (ctx, declared) =>
          ctx.owner.openAttempt({ ...declared, providerStatus: 'declared' }),
        http: true,
        input: settlement.extend({ reference: text }),
        output: attemptRef,
      },
      record: {
        target: ({ target }) => target,
        effect: 'money',
        title: 'Noter un paiement reçu',
        access: { action: 'payments.record' },
        handler: (ctx, recorded) =>
          ctx.owner.openAttempt({ ...recorded, providerStatus: 'confirmed' }),
        http: true,
        input: settlement.extend({ note: text.optional(), reference: text.optional() }),
        output: attemptRef,
      },
      reject: {
        target: ({ attemptId }) => ({ id: attemptId, type: 'payment-attempt' }),
        effect: 'money',
        title: 'Rejeter un virement',
        access: { action: 'payments.validate', resource: attemptOf },
        handler: (ctx, { attemptId, note }) =>
          ctx.owner.moveAttempt({ attemptId, note, providerStatus: 'rejected' }),
        http: true,
        input: z.object({ attemptId: text, note: text }),
        output: attemptRef,
      },
    },
    details: {
      checkout: transfer(options),
      currencies: 'iso-4217',
      currencyPolicy,
      expiry: {
        afterMinutes: options.expiresAfterMinutes,
        defaultMinutes: 7 * 24 * 60,
        minimumMinutes: 60,
      },
      states: { confirmed: 'succeeded', declared: 'processing', rejected: 'failed' },
    },
    queries: {
      instructions: {
        title: 'Lire les consignes de virement',
        access: { action: 'payments.declare' },
        handler: (_ctx, { amountMinor, currency }) =>
          instructions?.({ amountMinor, currency }) ?? null,
        http: { method: 'POST' },
        input: z.object({ ...money, payer: ref }),
        output: z.object({ format: z.enum(FORMATS), value: z.string() }).nullable(),
      },
    },
  })
}

/** `manual` par défaut ; un autre identifiant pour une seconde caisse. */
export function manualProvider(
  options?: ManualOptions & { readonly id?: undefined },
): ReturnType<typeof build<'manual'>>
export function manualProvider<const Id extends string>(
  options: ManualOptions & { readonly id: Id },
): ReturnType<typeof build<Id>>
export function manualProvider(
  options: ManualOptions & { readonly id?: string | undefined } = {},
): object {
  return build(options.id ?? 'manual', options)
}
