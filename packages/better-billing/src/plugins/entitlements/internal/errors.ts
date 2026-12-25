import { BillingError } from '../../../core/index.js'

export type EntitlementCode =
  | 'ALREADY_SEATED'
  | 'AMOUNT_TOO_HIGH'
  | 'GRANT_NOT_FOUND'
  | 'LIMIT_REACHED'
  | 'NO_SEAT_AVAILABLE'
  | 'NOT_COUNTED'
  | 'NOT_ENTITLED'
  | 'OPERATION_CONFLICT'
  | 'OPERATION_NOT_FOUND'
  | 'POOL_NOT_FOUND'
  | 'SEAT_LOCKED'
  | 'SEAT_REQUIRED'

export const refusal = (code: EntitlementCode, detail: string): BillingError =>
  new BillingError(code, `${code}: ${detail}`)
