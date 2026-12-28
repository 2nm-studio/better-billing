/** Les montants au prorata, sans base ni horloge. */
import type { Discount } from '../../contract/schemas.js'

export interface Window {
  readonly from: string
  readonly to: string
}

/** Le prix d'une version pour ce nombre de places. */
export const priceOf = (
  { amountMinor, per }: { readonly amountMinor: number; readonly per: string | null },
  quantity: number,
): number => (per ? amountMinor * quantity : amountMinor)

export interface Sold {
  readonly count: number
  readonly discount: Discount | null
  readonly installments: readonly number[]
}

const discountOn = (base: number, discount: Discount | null): number => {
  if (!discount) {
    return 0
  }
  return discount.type === 'fixed'
    ? Math.min(base, discount.amountMinor)
    : Number((BigInt(base) * BigInt(discount.percent)) / 100n)
}

/** Le prix d'une durée entière : la remise fixe vaut une fois, quel que soit le nombre de places. */
export const priceFor = (
  version: { readonly amountMinor: number; readonly per: string | null },
  quantity: number,
  { count, discount }: Sold,
) => {
  const baseMinor = priceOf(version, quantity) * count
  const discountMinor = discountOn(baseMinor, discount)
  return { baseMinor, discountMinor, totalMinor: baseMinor - discountMinor }
}

/** La durée d'une période au prix `price`, déduite de ce que vaut la période en cours. */
export const periodAt = ({ from, to }: Window, value: number, price: number): Window => {
  if (value === 0 || price === 0) {
    return { from, to }
  }
  const start = Date.parse(from)
  const length = (BigInt(Date.parse(to) - start) * BigInt(price)) / BigInt(value)
  return { from, to: new Date(start + Number(length)).toISOString() }
}

/** La fin qu'atteint `value` à partir du début d'une période vendue `price`. */
export const endFor = (value: number, price: number, { from, to }: Window): string => {
  const start = Date.parse(from)
  const length = (BigInt(Date.parse(to) - start) * BigInt(value)) / BigInt(price)
  return new Date(start + Number(length)).toISOString()
}

interface Delay {
  readonly confirmedAt: string
  readonly paidUntil: string
  readonly requestedAt: string
}

/**
 * L'échéance après des places confirmées : le temps écoulé depuis la demande est
 * reporté pour la part des places ajoutées. Passé le terme, tout repart de la confirmation.
 */
export const pushedEnd = (
  { added, quantity }: { readonly added: number; readonly quantity: number },
  { confirmedAt, paidUntil, requestedAt }: Delay,
): string => {
  const end = Date.parse(paidUntil)
  const confirmed = Date.parse(confirmedAt)
  const waited = BigInt(Math.min(end, confirmed) - Date.parse(requestedAt))
  const push = (waited * BigInt(added)) / BigInt(quantity)
  return new Date(Math.max(end, confirmed) + Number(push)).toISOString()
}

/** La part qui reste d'un montant à l'instant `at`, arrondie vers le bas. */
export const prorate = (amountMinor: number, { from, to }: Window, at: string): number => {
  const end = BigInt(Date.parse(to))
  const total = end - BigInt(Date.parse(from))
  const asked = end - BigInt(Date.parse(at))
  if (asked >= total) {
    return amountMinor
  }
  if (asked <= 0n) {
    return 0
  }
  return Number((BigInt(amountMinor) * asked) / total)
}

/** Le prix de places ajoutées, de `at` à `until`, au prorata d'une période. */
export const supplementFor = (
  amountMinor: number,
  { from, to }: Window,
  at: string,
  until: string,
): number => {
  const length = BigInt(Date.parse(to) - Date.parse(from))
  const left = BigInt(Math.max(0, Date.parse(until) - Date.parse(at)))
  return Number((BigInt(amountMinor) * left) / length)
}
