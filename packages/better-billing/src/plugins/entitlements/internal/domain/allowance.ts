/** Limite, restant et prise : la même règle pour `check`, `consume` et `reserve`. */
import type { Allocation } from '../../../catalog/contract/index.js'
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
  /** Ce que coûte une unité au-delà ; `null` : rien ne dépasse. */
  readonly price: { readonly currency: string; readonly unitMinor: number } | null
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

export interface Taken {
  readonly amount: number
  readonly key: string
  /** La part de `amount` au-delà du quota. */
  readonly over: number
}

/**
 * `null` : il ne reste pas assez, et rien n'est pris. Ce qui dépasse va sur un compteur
 * à prix ; avec `always`, sur le premier compteur à défaut.
 */
export const take = (
  buckets: readonly Bucket[],
  amount: number,
  always = false,
): Taken[] | null => {
  const ordered = [...buckets].sort(order)
  const excess = Math.max(0, amount - remainingOf(buckets))
  const extra = ordered.find(({ price }) => price !== null) ?? (always ? ordered[0] : undefined)
  if (excess > 0 && !extra) {
    return null
  }
  let wanted = amount - excess
  return ordered.flatMap((bucket) => {
    const share = Math.min(wanted, left(bucket))
    wanted -= share
    const over = bucket === extra ? excess : 0
    return share + over > 0 ? [{ amount: share + over, key: bucket.key, over }] : []
  })
}
