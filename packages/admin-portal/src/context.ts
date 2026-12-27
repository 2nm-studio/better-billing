/** Ce que chaque lecture et chaque geste partagent : l'appel au nom de la personne, les noms. */
import type { ServedBilling } from '@2nm-studio/better-billing/core'
import { AccessError } from '@2nm-studio/better-billing/core'
import { z } from 'zod'

export interface Ref {
  readonly id: string
  readonly type: string
}

export const ref = z.object({ id: z.string(), type: z.string() })

/** Une ligne telle que les écrans la lisent ; `_` porte les identifiants, jamais montrés. */
export type Row = Readonly<Record<string, unknown>>

export interface Reading {
  /** `operation → action`, tel que le registre le publie. */
  readonly actions: ReadonlyMap<string, string>
  readonly billing: ServedBilling
  /** Le nom affiché d'une référence ; la référence quand l'annuaire se tait. */
  readonly nameOf: (ref: Ref) => string
  /** `operation → titre`, pour le journal. */
  readonly titles?: ReadonlyMap<string, string> | undefined
}

export const has = ({ actions }: Pick<Reading, 'actions'>, operation: string): boolean =>
  actions.has(operation)

/** Une lecture absente ou refusée ne rend rien : l'écran reste vide, rien n'est divulgué. */
export const read = async <Schema extends z.ZodType>(
  { actions, billing }: Pick<Reading, 'actions' | 'billing'>,
  operation: string,
  input: unknown,
  schema: Schema,
): Promise<z.output<Schema> | undefined> => {
  if (!actions.has(operation)) {
    return
  }
  try {
    return schema.parse(await billing.call(operation, input))
  } catch (error) {
    if (error instanceof AccessError) {
      return
    }
    throw error
  }
}

const PAGE = 100
/** Au-delà, l'écran demanderait une pagination par le serveur. */
export const MOST = 500

/** Lit une liste page après page, jusqu'à `MOST` lignes. */
export const readAll = async <Item>(
  page: (input: { limit: number; offset: number }) => Promise<readonly Item[] | undefined>,
  offset = 0,
): Promise<readonly Item[]> => {
  const found = (await page({ limit: PAGE, offset })) ?? []
  if (found.length < PAGE || offset + PAGE >= MOST) {
    return found
  }
  return [...found, ...(await readAll(page, offset + PAGE))]
}

const digitsOf = (currency: string): number =>
  new Intl.NumberFormat('fr', { currency, style: 'currency' }).resolvedOptions()
    .maximumFractionDigits ?? 0

/** Les écrans comptent en unités de la devise, Billing en unités mineures. */
export const major = (units: number, currency: string): number => units / 10 ** digitsOf(currency)

export const minor = (amount: number, currency: string): number =>
  Math.round(amount * 10 ** digitsOf(currency))

export const keyOf = ({ id, type }: Ref): string => `${type}/${id}`
