/** Les montants au prorata, sans base ni horloge. */

export interface Window {
  readonly from: string
  readonly to: string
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
