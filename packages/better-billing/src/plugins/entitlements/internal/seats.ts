/** Les places d'un lot : attribuer, libérer, installer d'office. */
import type { Context, Ref, TransactionWriter } from '../../../core/index.js'
import { assignments, beneficiaries, seatPools } from '../repository/tables.js'
import { refusal } from './errors.js'
import type { Db } from './rows.js'
import { assignmentOf, holderKeyOf, keyOf, LISTED, occupants, poolGrants, sizeOf } from './rows.js'
import { poolView } from './views.js'

const requirePool = async (tx: TransactionWriter, poolId: string) => {
  const pool = await tx.find(seatPools, { id: poolId })
  if (!pool) {
    throw refusal('POOL_NOT_FOUND', poolId)
  }
  return pool
}

/** Libère des places : la personne et le numéro redeviennent disponibles. */
const vacate = async (tx: TransactionWriter, ids: readonly string[], at: string): Promise<void> => {
  if (ids.length > 0) {
    await tx.updateMany(assignments, {
      set: { holderKey: null, releasedAt: at, seatKey: null },
      where: { id: { in: ids } },
    })
  }
}

/** Un lot devenu plus petit libère ses dernières places. */
export const prune = async (tx: TransactionWriter, poolId: string, at: string): Promise<number> => {
  const size = sizeOf(await poolGrants(tx, poolId, at))
  if (size > 0) {
    const over = (await occupants(tx, poolId)).filter(({ seat }) => seat > size)
    await vacate(
      tx,
      over.map(({ id }) => id),
      at,
    )
  }
  return size
}

/** Les premiers numéros libres, dans la limite du lot. */
const freeNumbers = (taken: ReadonlySet<number>, size: number): number[] =>
  Array.from({ length: size }, (_, index) => index + 1).filter((number) => !taken.has(number))

/** Installe les personnes pas encore assises, tant qu'il reste des places. */
export const fill = async (
  tx: TransactionWriter,
  poolId: string,
  people: readonly Ref[],
  at: string,
): Promise<number> => {
  const size = await prune(tx, poolId, at)
  const seated = await occupants(tx, poolId)
  const held = new Set(seated.map(({ holder }) => keyOf(holder)))
  const numbers = freeNumbers(new Set(seated.map(({ seat }) => seat)), size)
  const rows = people
    .filter((person) => !held.has(keyOf(person)))
    .slice(0, numbers.length)
    .map((holder, index) => ({
      assignedAt: at,
      holder,
      holderKey: holderKeyOf(poolId, holder),
      poolId,
      releasedAt: null,
      seat: numbers[index] ?? 0,
      seatKey: `${poolId}|${numbers[index]}`,
    }))
  if (rows.length > 0) {
    await tx.createMany(assignments, rows)
  }
  return rows.length
}

interface Seat {
  readonly beneficiary: Ref
  readonly poolId: string
}

export const assignSeat = async (ctx: Context, { beneficiary, poolId }: Seat) => {
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    const pool = await requirePool(tx, poolId)
    await prune(tx, poolId, at)
    if (await assignmentOf(tx, poolId, beneficiary)) {
      throw refusal('ALREADY_SEATED', beneficiary.id)
    }
    if ((await fill(tx, poolId, [beneficiary], at)) === 0) {
      throw refusal('NO_SEAT_AVAILABLE', poolId)
    }
    return await poolView(tx, pool, at)
  })
}

export const releaseSeat = async (ctx: Context, { beneficiary, poolId }: Seat) => {
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    const pool = await requirePool(tx, poolId)
    const found = await assignmentOf(tx, poolId, beneficiary)
    if (!found) {
      return await poolView(tx, pool, at)
    }
    const term = (await poolGrants(tx, poolId, at)).find(({ firstSeat }) => firstSeat === 1)
    if (pool.reassignment === 'period-end' && term && found.assignedAt >= term.startsAt) {
      throw refusal('SEAT_LOCKED', beneficiary.id)
    }
    await vacate(tx, [found.id], at)
    return await poolView(tx, pool, at)
  })
}

const listOf = async (db: Db, customer: Ref) =>
  await db.list(beneficiaries, {
    limit: LISTED,
    sortBy: { direction: 'asc', field: 'position' },
    where: { customer },
  })

const automaticPools = async (db: Db, customer: Ref) =>
  await db.list(seatPools, { limit: 100, where: { assignment: 'automatic', customer } })

/** La verrouillée : prise pendant la période en cours d'un plan `period-end`. */
const isLocked = async (
  tx: TransactionWriter,
  pool: { readonly id: string; readonly reassignment: 'free' | 'period-end' },
  assignedAt: string,
  at: string,
): Promise<boolean> => {
  const term = (await poolGrants(tx, pool.id, at)).find(({ firstSeat }) => firstSeat === 1)
  return pool.reassignment === 'period-end' && Boolean(term && assignedAt >= term.startsAt)
}

/**
 * Accorde un lot automatique avec la liste : les retirées libèrent leur place, puis
 * les premières de la liste prennent les places libres.
 */
export const seatListed = async (
  tx: TransactionWriter,
  poolId: string,
  customer: Ref,
  at: string,
): Promise<void> => {
  const listed = await listOf(tx, customer)
  const gone = new Set(
    listed.filter(({ removedAt }) => removedAt).map(({ person }) => keyOf(person)),
  )
  const pool = await requirePool(tx, poolId)
  const leaving: string[] = []
  for (const { assignedAt, holder, id } of await occupants(tx, poolId)) {
    // biome-ignore lint/performance/noAwaitInLoops: une transaction, une lecture à la fois.
    if (gone.has(keyOf(holder)) && !(await isLocked(tx, pool, assignedAt, at))) {
      leaving.push(id)
    }
  }
  await vacate(tx, leaving, at)
  const wanted = listed.filter(({ removedAt }) => !removedAt).map(({ person }) => person)
  await fill(tx, poolId, wanted, at)
}

interface Listed {
  readonly beneficiaries: readonly Ref[]
  readonly customer: Ref
}

const unique = (people: readonly Ref[]): readonly Ref[] => [
  ...new Map(people.map((person) => [keyOf(person), person])).values(),
]

export const setBeneficiaries = async (ctx: Context, input: Listed) => {
  const at = ctx.now().toISOString()
  const { customer } = input
  const asked = unique(input.beneficiaries)
  return await ctx.transaction(async (tx) => {
    const listed = await listOf(tx, customer)
    const known = new Map(listed.map((row) => [keyOf(row.person), row]))
    const last = listed.at(-1)?.position ?? 0
    const fresh = asked.filter((person) => !known.has(keyOf(person)))
    const back = asked.flatMap((person) => {
      const row = known.get(keyOf(person))
      return row?.removedAt ? [row.id] : []
    })
    if (back.length > 0) {
      await tx.updateMany(beneficiaries, {
        set: { removedAt: null },
        where: { id: { in: back } },
      })
    }
    if (fresh.length > 0) {
      await tx.createMany(
        beneficiaries,
        fresh.map((person, index) => ({
          customer,
          key: `${keyOf(customer)}|${keyOf(person)}`,
          person,
          position: last + index + 1,
          removedAt: null,
        })),
      )
    }
    const pools = await automaticPools(tx, customer)
    const held = new Set<string>()
    for (const { id } of pools) {
      // biome-ignore lint/performance/noAwaitInLoops: une transaction, un lot à la fois.
      await seatListed(tx, id, customer, at)
      for (const { holder } of await occupants(tx, id)) {
        held.add(keyOf(holder))
      }
    }
    return {
      seated: asked.filter((person) => held.has(keyOf(person))),
      waiting: asked.filter((person) => !held.has(keyOf(person))),
    }
  })
}

export const removeBeneficiaries = async (ctx: Context, input: Listed) => {
  const at = ctx.now().toISOString()
  const { customer } = input
  const asked = unique(input.beneficiaries)
  return await ctx.transaction(async (tx) => {
    const gone = new Set(asked.map(keyOf))
    const ids = (await listOf(tx, customer))
      .filter(({ person, removedAt }) => !removedAt && gone.has(keyOf(person)))
      .map(({ id }) => id)
    if (ids.length > 0) {
      await tx.updateMany(beneficiaries, { set: { removedAt: at }, where: { id: { in: ids } } })
    }
    const locked = new Set<string>()
    for (const { id } of await automaticPools(tx, customer)) {
      // biome-ignore lint/performance/noAwaitInLoops: une transaction, un lot à la fois.
      await seatListed(tx, id, customer, at)
      for (const { holder } of await occupants(tx, id)) {
        locked.add(keyOf(holder))
      }
    }
    return { locked: asked.filter((person) => locked.has(keyOf(person))) }
  })
}
