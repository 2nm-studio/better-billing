/** Le règlement manuel : l'argent circule hors de la bibliothèque, une personne le constate. */
import { z } from 'zod'
import type { FillerContext } from '../../../core/index.js'
import type { CurrencyPolicy } from '../contract/index.js'
import { attemptRef, money, paymentProvider, ref } from '../contract/index.js'

const FORMATS = ['text', 'markdown', 'html'] as const

export interface Instructions {
  readonly format: (typeof FORMATS)[number]
  /** Rendu tel quel : un HTML n'est pas nettoyé. */
  readonly value: string
}

export interface ManualOptions {
  readonly currencyPolicy?: CurrencyPolicy
  readonly instructions?: (asked: { amountMinor: number; currency: string }) => Instructions
}

type Owner = FillerContext<typeof paymentProvider.lends>

const settlement = z.object({ ...money, payer: ref, target: ref })
const text = z.string().min(1)

/** Qui paie l'argent d'une tentative déjà ouverte. */
const payerOfAttempt = async (ctx: Owner, { attemptId }: { attemptId: string }) => {
  const found = await ctx.owner.getAttempt({ attemptId })
  return found ? [{ as: 'payer', ref: found.payer }] : null
}

const payerAsked = (_ctx: Owner, { payer }: { payer: z.infer<typeof ref> }) => [
  { as: 'payer', ref: payer },
]

const build = <const Id extends string>(id: Id, { currencyPolicy, instructions }: ManualOptions) =>
  paymentProvider.fill(id, {
    commands: {
      confirm: {
        access: { action: 'payments.validate', concerns: payerOfAttempt },
        handler: (ctx, { attemptId, note }) =>
          ctx.owner.moveAttempt({ attemptId, note, providerStatus: 'confirmed' }),
        http: true,
        input: z.object({ attemptId: text, note: text.optional() }),
        output: attemptRef,
      },
      declare: {
        access: { action: 'payments.declare', concerns: payerAsked },
        handler: (ctx, declared) =>
          ctx.owner.openAttempt({ ...declared, providerStatus: 'declared' }),
        http: true,
        input: settlement.extend({ reference: text }),
        output: attemptRef,
      },
      record: {
        access: { action: 'payments.record', concerns: payerAsked },
        handler: (ctx, recorded) =>
          ctx.owner.openAttempt({ ...recorded, providerStatus: 'confirmed' }),
        http: true,
        input: settlement.extend({ note: text.optional(), reference: text.optional() }),
        output: attemptRef,
      },
      reject: {
        access: { action: 'payments.validate', concerns: payerOfAttempt },
        handler: (ctx, { attemptId, note }) =>
          ctx.owner.moveAttempt({ attemptId, note, providerStatus: 'rejected' }),
        http: true,
        input: z.object({ attemptId: text, note: text }),
        output: attemptRef,
      },
    },
    details: {
      currencies: 'iso-4217',
      currencyPolicy,
      states: { confirmed: 'succeeded', declared: 'processing', rejected: 'failed' },
    },
    queries: {
      instructions: {
        access: { action: 'payments.declare', concerns: payerAsked },
        handler: (_ctx, { amountMinor, currency }) =>
          instructions?.({ amountMinor, currency }) ?? null,
        http: { method: 'POST' },
        input: z.object({ ...money, payer: ref }),
        output: z.object({ format: z.enum(FORMATS), value: z.string() }).nullable(),
      },
    },
  })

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
