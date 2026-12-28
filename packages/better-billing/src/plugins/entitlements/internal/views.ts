/** Un lot tel que le contrat le montre. */
import type { Row } from '../../../core/index.js'
import type { SeatPool } from '../contract/index.js'
import type { seatPools } from '../repository/tables.js'
import type { Db } from './rows.js'
import { occupants, poolGrants, sizeOf, valuesOf } from './rows.js'

export const poolView = async (
  db: Db,
  pool: Row<(typeof seatPools)['fields']>,
  at: string,
): Promise<SeatPool> => {
  const grants = await poolGrants(db, pool.id, at)
  const size = sizeOf(grants)
  const holders = (await occupants(db, pool.id))
    .filter(({ seat }) => seat <= size)
    .map(({ assignedAt, holder, seat }) => ({ assignedAt, beneficiary: holder, seat }))
  const products = new Set((await valuesOf(db, grants)).map(({ productKey }) => productKey))
  return {
    assignment: pool.assignment,
    customer: pool.customer,
    holders,
    id: pool.id,
    products: [...products].sort((first, second) => first.localeCompare(second)),
    reassignment: pool.reassignment,
    size,
    subscriptionId: pool.source,
    used: holders.length,
  }
}
