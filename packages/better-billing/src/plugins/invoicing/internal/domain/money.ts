/**
 * Des montants entiers, dans la plus petite unité de la devise. Les produits
 * intermédiaires passent par `BigInt` : ils dépassent vite 2^53.
 */
import { BillingError } from '../../../../core/index.js'

const RATE_SCALE = 10_000n

export const exact = (amount: number): number => {
  if (!Number.isSafeInteger(amount)) {
    throw new BillingError('AMOUNT_TOO_LARGE', `${amount} cannot be written exactly`)
  }
  return amount
}

export const sum = (amounts: readonly number[]): number =>
  exact(amounts.reduce((total, amount) => total + amount, 0))

/** `rateBp` en centièmes de pour cent, arrondi à l'entier le plus proche, la moitié vers le haut. */
export const percentOf = (amount: number, rateBp: number): number =>
  exact(Number((BigInt(amount) * BigInt(rateBp) + RATE_SCALE / 2n) / RATE_SCALE))

/** Partage sans rien perdre : les unités restantes vont aux plus grands restes. */
export const allocateProRata = (amount: number, weights: readonly number[]): readonly number[] => {
  const total = BigInt(sum(weights))
  if (total === 0n) {
    return weights.map(() => 0)
  }
  const exactShares = weights.map((weight, index) => {
    const product = BigInt(amount) * BigInt(weight)
    return { index, rest: product % total, share: Number(product / total) }
  })
  let left = amount - sum(exactShares.map(({ share }) => share))
  const shares = exactShares.map(({ share }) => share)
  for (const { index } of exactShares.toSorted((a, b) => Number(b.rest - a.rest))) {
    if (left === 0) {
      break
    }
    shares[index] = (shares[index] ?? 0) + 1
    left -= 1
  }
  return shares
}

/** Remplit les montants dans leur ordre. */
export const allocateInOrder = (
  amount: number,
  capacities: readonly number[],
): readonly number[] => {
  let left = amount
  return capacities.map((capacity) => {
    const share = Math.min(left, capacity)
    left -= share
    return share
  })
}
