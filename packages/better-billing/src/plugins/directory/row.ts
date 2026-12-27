/** Vos lignes : les champs de la fiche, tels qu'une base les rend. */
import type { ProfileInput } from './contract/index.js'

type Loose<Value> = Value extends readonly (infer Item)[]
  ? readonly Loose<Item>[]
  : Value extends object
    ? { readonly [Key in keyof Value]: Loose<Value[Key]> | null }
    : Value

export type DirectoryRow = {
  readonly [Key in keyof ProfileInput]: Loose<ProfileInput[Key]> | null
}

const LISTS = new Set(['emails', 'phones'])

/** Dans un élément, un texte vide veut dire « pas de valeur ». */
const filled = (value: unknown): Record<string, unknown> =>
  Object.fromEntries(Object.entries(value ?? {}).filter(([, held]) => held !== null && held !== ''))

const fieldOf = (key: string, value: unknown): unknown => {
  if (LISTS.has(key)) {
    const items = Array.isArray(value) ? value.map(filled) : []
    // Un e-mail sans adresse n'est pas un e-mail.
    return key === 'emails' ? items.filter(({ address }) => address !== undefined) : items
  }
  if (key === 'address') {
    return filled(value)
  }
  return value === null ? '' : value
}

/** `null` devient un texte vide avant la validation. */
export const emptied = (row: object): Record<string, unknown> =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [key, fieldOf(key, value)]))
