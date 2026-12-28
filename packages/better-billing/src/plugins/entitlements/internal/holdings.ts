/** Ce qu'une personne tient d'un produit à un instant, et les compteurs qui vont avec. */
import type { Ref } from '../../../core/index.js'
import type { Allocation, FeatureType } from '../../catalog/contract/index.js'
import { includedValue } from '../../catalog/contract/index.js'
import type { Answer } from '../contract/index.js'
import { counters } from '../repository/tables.js'
import type { Bucket } from './domain/allowance.js'
import { limitOf, remainingOf } from './domain/allowance.js'
import { partOf, windowAt } from './domain/window.js'
import type { Db, GrantRow, ValueRow } from './rows.js'
import { activeGrants, assignmentOf, keyOf, poolGrants, same, sizeOf, valuesOf } from './rows.js'

export interface Asked {
  readonly beneficiary: Ref
  readonly customer: Ref
  readonly feature?: string | undefined
  readonly product: string
  readonly subscriptionId?: string | undefined
}

interface Holding {
  readonly grant: GrantRow
  readonly rows: readonly ValueRow[]
  /** La place de la personne dans le lot du droit. */
  readonly seat: number | null
}

const seatIn = async (db: Db, poolId: string, beneficiary: Ref, at: string) => {
  const found = await assignmentOf(db, poolId, beneficiary)
  const size = sizeOf(await poolGrants(db, poolId, at))
  return found && found.seat <= size ? found.seat : null
}

const holdings = async (db: Db, asked: Asked, at: string): Promise<Holding[]> => {
  const { beneficiary, customer, product } = asked
  const found = await activeGrants(db, customer, at)
  const values = await valuesOf(db, found)
  const concerned = found.flatMap((grant) => {
    const rows = values.filter((row) => row.grantId === grant.id && row.productKey === product)
    const reserved = grant.beneficiary && !same(grant.beneficiary, beneficiary)
    return rows.length > 0 && !reserved ? [{ grant, rows }] : []
  })
  return await Promise.all(
    concerned.map(async ({ grant, rows }) => ({
      grant,
      rows,
      seat: grant.poolId ? await seatIn(db, grant.poolId, beneficiary, at) : null,
    })),
  )
}

/** Un compteur à écrire, avec ce qu'il faut pour le créer. */
export interface Counted extends Bucket {
  /** Une capacité donnée au client entier : sa limite se vérifie sur tous ses compteurs. */
  readonly clientWide: boolean
  readonly feature: string
  /** Le pot par place additionne les compteurs de toutes les places. */
  readonly pooledScope: string | null
  readonly scope: string
  /** La souscription qui a donné le droit. */
  readonly source: string
}

interface Share {
  readonly allocation: Allocation
  readonly grant: GrantRow
  readonly row: ValueRow
  readonly seat: number | null
}

/** Une place est exigée pour sa part et pour le pot par place ; le client, lui, le voit. */
const usable = ({ allocation, grant, seat }: Share, seatNeeded: boolean): boolean => {
  if (allocation === 'per-customer') {
    return true
  }
  if (allocation === 'per-seat') {
    return seat !== null && seat >= grant.firstSeat && seat < grant.firstSeat + grant.seats
  }
  return seatNeeded ? seat !== null : true
}

const scopeOf = ({ allocation, grant }: Share): string => {
  if (allocation !== 'per-customer') {
    return `p:${grant.poolId}`
  }
  return grant.beneficiary ? `b:${keyOf(grant.beneficiary)}` : `c:${keyOf(grant.customer)}`
}

const amountOf = (row: ValueRow): number => Number(JSON.parse(row.value ?? '0'))

const capacityBucket = (share: Share, feature: string): Counted => {
  const { allocation, grant, row, seat } = share
  const scope = scopeOf(share)
  const pooled = allocation === 'per-seat-pooled'
  return {
    allocation,
    clientWide: allocation === 'per-customer',
    expiresAt: grant.endsAt,
    feature,
    // Au client entier, un compteur par abonnement ; les places ont déjà leur lot.
    key:
      allocation === 'per-customer'
        ? `${scope}|${feature}|${grant.source}`
        : `${scope}|${feature}|${seat}`,
    limit: limitOf({
      allocation,
      part: { length: 1, overlap: 1 },
      seats: grant.seats,
      value: amountOf(row),
    }),
    pooledScope: pooled ? scope : null,
    price: null,
    scope,
    source: grant.source,
    used: 0,
  }
}

const consumableBucket = (share: Share, feature: string, at: string): Counted => {
  const { allocation, grant, row, seat } = share
  const window = windowAt(grant.anchorAt, row.reset, at, grant.endsAt, row.resetCount ?? 1)
  const own = allocation === 'per-seat' ? seat : ''
  const ends = [window.end, grant.endsAt]
    .filter((end) => end !== null)
    .sort((first, second) => first.localeCompare(second))
  return {
    allocation,
    clientWide: false,
    expiresAt: ends[0] ?? null,
    feature,
    key: `${grant.id}|${feature}|${window.start}|${own}`,
    limit: limitOf({
      allocation,
      part: partOf(window, grant),
      seats: grant.seats,
      value: amountOf(row),
    }),
    pooledScope: null,
    price:
      row.beyondMinor === null || !row.beyondCurrency
        ? null
        : { currency: row.beyondCurrency, unitMinor: row.beyondMinor },
    scope: scopeOf(share),
    source: grant.source,
    used: 0,
  }
}

const usedBy = async (db: Db, bucket: Counted): Promise<number> => {
  if (!bucket.pooledScope) {
    return (await db.find(counters, { counterKey: bucket.key }))?.used ?? 0
  }
  const rows = await db.list(counters, {
    limit: 1000,
    where: { feature: bucket.feature, scope: bucket.pooledScope },
  })
  return rows.reduce((total, { used }) => total + used, 0)
}

/** La capacité additionne les droits sur un compteur ; chaque fenêtre a le sien. */
const bucketsOf = async (
  db: Db,
  shares: readonly Share[],
  type: FeatureType,
  feature: string,
  at: string,
): Promise<Counted[]> => {
  const grouped = new Map<string, Counted>()
  for (const share of shares) {
    const bucket =
      type === 'capacity' ? capacityBucket(share, feature) : consumableBucket(share, feature, at)
    const group = bucket.pooledScope ? `${bucket.pooledScope}|${feature}` : bucket.key
    const known = grouped.get(group)
    grouped.set(group, known ? { ...known, limit: known.limit + bucket.limit } : bucket)
  }
  return await Promise.all(
    [...grouped.values()].map(async (bucket) => ({
      ...bucket,
      used: await usedBy(db, bucket),
    })),
  )
}

export interface Standing extends Answer {
  readonly allocation: Allocation | null
  readonly buckets: readonly Counted[]
  /** Une place manque pour atteindre ce qui existe. */
  readonly needsSeat: boolean
  readonly type: FeatureType | null
}

const none: Standing = {
  allocation: null,
  allowed: false,
  buckets: [],
  limit: null,
  needsSeat: false,
  remaining: null,
  type: null,
  used: null,
  value: null,
}

/** Avoir une place donne accès aux produits du plan. */
const access = (held: readonly Holding[], asPerson: boolean): Standing => ({
  ...none,
  allowed: held.some(({ grant, seat }) => !(grant.poolId && asPerson) || seat !== null),
})

/** Le client qui se nomme lui-même, sans place, lit et prend pour le client. */
const actsAsPerson = (held: readonly Holding[], { beneficiary, customer }: Asked): boolean =>
  !same(beneficiary, customer) || held.some(({ seat }) => seat !== null)

const sharesOf = (held: readonly Holding[], feature: string): Share[] =>
  held.flatMap(({ grant, rows, seat }) =>
    rows
      .filter((row) => row.featureKey === feature)
      .map((row) => ({ allocation: row.allocation ?? 'per-customer', grant, row, seat })),
  )

/** Un droit suffit pour un booléen ; pour une valeur, le plus récent l'emporte. */
const uncounted = (shares: readonly Share[], type: FeatureType): Standing => {
  const [latest] = [...shares].sort((a, b) => b.grant.createdAt.localeCompare(a.grant.createdAt))
  return {
    ...none,
    allocation: latest?.allocation ?? null,
    allowed: true,
    type,
    value: includedValue.parse(JSON.parse(latest?.row.value ?? 'true')),
  }
}

/**
 * Au client entier, la limite vaut pour le client : ce qu'un abonnement terminé a compté et
 * n'a pas rendu reste pris. `beyond` est ce compte hors des abonnements en cours.
 */
const withinClient = async (
  db: Db,
  counted: readonly Counted[],
  shown: readonly Counted[],
  feature: string,
): Promise<{ readonly beyond: number; readonly buckets: readonly Counted[] }> => {
  const scopes = [
    ...new Set(counted.filter(({ clientWide }) => clientWide).map(({ scope }) => scope)),
  ]
  let beyond = 0
  let buckets = shown
  const counts = await Promise.all(
    scopes.map(async (scope) => ({
      rows: await db.list(counters, { limit: 1000, where: { feature, scope } }),
      scope,
    })),
  )
  for (const { rows, scope } of counts) {
    const inScope = (bucket: Counted) => bucket.clientWide && bucket.scope === scope
    const taken = rows.reduce((total, { used }) => total + used, 0)
    const own = counted.filter(inScope)
    beyond += taken - own.reduce((total, { used }) => total + used, 0)
    const free = Math.max(0, own.reduce((total, { limit }) => total + limit, 0) - taken)
    let excess = Math.max(0, remainingOf(buckets.filter(inScope)) - free)
    buckets = buckets.map((bucket) => {
      if (!inScope(bucket)) {
        return bucket
      }
      const held = Math.min(excess, Math.max(0, bucket.limit - bucket.used))
      excess -= held
      return { ...bucket, used: bucket.used + held }
    })
  }
  return { beyond, buckets }
}

/** `taking` : on veut prendre, pas seulement lire. */
export const standing = async (
  db: Db,
  asked: Asked,
  at: string,
  taking = false,
): Promise<Standing> => {
  const all = await holdings(db, asked, at)
  const asPerson = actsAsPerson(all, asked)
  const { subscriptionId } = asked
  const inScope = ({ grant }: { readonly grant: GrantRow }) =>
    !subscriptionId || grant.source === subscriptionId
  if (!asked.feature) {
    return access(all.filter(inScope), asPerson)
  }
  const found = sharesOf(all, asked.feature)
  const seatNeeded = taking || asPerson
  const everything = found.filter((share) => usable(share, seatNeeded))
  const shares = everything.filter(inScope)
  const [first] = shares
  if (!first?.row.type) {
    const needsSeat = same(asked.beneficiary, asked.customer) && found.some(inScope)
    return { ...none, needsSeat }
  }
  const { type } = first.row
  if (type === 'boolean' || type === 'value') {
    return uncounted(shares, type)
  }
  const feature = `${asked.product}.${asked.feature}`
  const counted = await bucketsOf(db, everything, type, feature, at)
  const shown = counted.filter(({ source }) => !subscriptionId || source === subscriptionId)
  const { beyond, buckets } = await withinClient(db, counted, shown, feature)
  const remaining = remainingOf(buckets)
  return {
    ...none,
    allocation: first.allocation,
    allowed: remaining > 0 || buckets.some(({ price }) => price !== null),
    buckets,
    limit: buckets.reduce((total, { limit }) => total + limit, 0),
    remaining,
    type,
    used: shown.reduce((total, { used }) => total + used, 0) + (subscriptionId ? 0 : beyond),
  }
}
