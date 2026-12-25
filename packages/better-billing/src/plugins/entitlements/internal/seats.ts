/** Les places d'un lot : attribuer, libérer, installer d'office. */
import type { Context, Ref, TransactionWriter } from '../../../core/index.js'
import { assignments, seatPools } from '../repository/tables.js'
import { refusal } from './errors.js'
import { assignmentOf, holderKeyOf, keyOf, occupants, poolGrants, sizeOf } from './rows.js'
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

export const autoAssignSeat = async (
  ctx: Context,
  { beneficiary, customer }: { readonly beneficiary: Ref; readonly customer: Ref },
) => {
  const at = ctx.now().toISOString()
  return await ctx.transaction(async (tx) => {
    const pools = await tx.list(seatPools, {
      limit: 100,
      where: { assignment: 'automatic', customer },
    })
    const filled = await Promise.all(
      pools.map(async ({ id }) => ((await fill(tx, id, [beneficiary], at)) > 0 ? id : null)),
    )
    const poolIds = filled.filter((id) => id !== null)
    return { poolIds }
  })
}
