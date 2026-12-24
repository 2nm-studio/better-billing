/** Limite, restant et prise : la même règle pour `check`, `consume` et `reserve`. */
import type { Allocation } from '../../../catalog/contract/includes.js'
import type { Part } from './window.js'

interface Sized {
  readonly allocation: Allocation
  readonly part: Part
  /** Les places que le droit couvre : seul le pot par place s'en sert. */
  readonly seats: number
  readonly value: number
}

export const limitOf = ({ allocation, part, seats, value }: Sized): number => {
  const units = allocation === 'per-seat-pooled' ? value * seats : value
  return Number((BigInt(units) * BigInt(part.overlap)) / BigInt(part.length))
}

/** Un compteur et ce qu'il peut encore donner. */
export interface Bucket {
  readonly allocation: Allocation
  readonly expiresAt: string | null
  readonly key: string
  readonly limit: number
  readonly used: number
}

const left = ({ limit, used }: Bucket): number => Math.max(0, limit - used)

export const remainingOf = (buckets: readonly Bucket[]): number =>
  buckets.reduce((total, bucket) => total + left(bucket), 0)

const RANK: Readonly<Record<Allocation, number>> = {
  'per-customer': 2,
  'per-seat': 0,
  'per-seat-pooled': 1,
}
const NEVER = '9999'

/** D'abord ce qui expire le premier ; à date égale, la répartition la plus étroite. */
const order = (first: Bucket, second: Bucket): number =>
  (first.expiresAt ?? NEVER).localeCompare(second.expiresAt ?? NEVER) ||
  RANK[first.allocation] - RANK[second.allocation]

/** `null` : il ne reste pas assez, et rien n'est pris. */
export const take = (
  buckets: readonly Bucket[],
  amount: number,
): { readonly amount: number; readonly key: string }[] | null => {
  if (amount > remainingOf(buckets)) {
    return null
  }
  const taken: { amount: number; key: string }[] = []
  let wanted = amount
  for (const bucket of [...buckets].sort(order)) {
    const share = Math.min(wanted, left(bucket))
    if (share > 0) {
      taken.push({ amount: share, key: bucket.key })
      wanted -= share
    }
  }
  return taken
}
