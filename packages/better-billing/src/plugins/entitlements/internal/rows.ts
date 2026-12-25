/** Les lectures communes : droits en cours, places et occupants. */
import type { QueryContext, Ref, Row } from '../../../core/index.js'
import { assignments, grants, grantValues } from '../repository/tables.js'

export type Db = QueryContext['db']
export type GrantRow = Row<(typeof grants)['fields']>
export type ValueRow = Row<(typeof grantValues)['fields']>

/** Les droits d'un client encore lus : le journal des périodes passées s'en exclut. */
const GRANTS = 500
const VALUES = 2000
const SEATS = 1000
/** La liste garde aussi les personnes retirées. */
export const LISTED = 10_000

export const keyOf = ({ id, type }: Ref): string => `${type}:${id}`
export const same = (first: Ref, second: Ref): boolean => keyOf(first) === keyOf(second)

const running = (at: string) => (grant: GrantRow) => !grant.endsAt || grant.endsAt > at

export const activeGrants = async (db: Db, customer: Ref, at: string): Promise<GrantRow[]> => {
  const found = await db.list(grants, {
    limit: GRANTS,
    sortBy: { direction: 'desc', field: 'startsAt' },
    where: { customer, startsAt: { lte: at } },
  })
  return found.filter(running(at))
}

export const poolGrants = async (db: Db, poolId: string, at: string): Promise<GrantRow[]> => {
  const found = await db.list(grants, {
    limit: GRANTS,
    sortBy: { direction: 'desc', field: 'startsAt' },
    where: { poolId, startsAt: { lte: at } },
  })
  return found.filter(running(at))
}

/** La taille d'un lot : la dernière place couverte par un droit en cours. */
export const sizeOf = (found: readonly GrantRow[]): number =>
  Math.max(0, ...found.map(({ firstSeat, seats }) => firstSeat + seats - 1))

export const valuesOf = async (db: Db, found: readonly GrantRow[]): Promise<readonly ValueRow[]> =>
  found.length === 0
    ? []
    : await db.list(grantValues, {
        limit: VALUES,
        where: { grantId: { in: found.map(({ id }) => id) } },
      })

export const occupants = async (db: Db, poolId: string) =>
  await db.list(assignments, {
    limit: SEATS,
    sortBy: { direction: 'asc', field: 'seat' },
    where: { poolId, releasedAt: null },
  })

export const holderKeyOf = (poolId: string, beneficiary: Ref): string =>
  `${poolId}|${keyOf(beneficiary)}`

export const assignmentOf = async (db: Db, poolId: string, beneficiary: Ref) =>
  await db.find(assignments, { holderKey: holderKeyOf(poolId, beneficiary) })
