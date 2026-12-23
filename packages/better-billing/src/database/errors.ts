export type DatabaseCode =
  | 'CALL_IN_TRANSACTION'
  | 'DB_IN_TRANSACTION'
  | 'LIMIT_INVALID'
  | 'TABLE_UNDECLARED'
  | 'TRANSACTION_OPEN'
  | 'WHERE_EMPTY'

/** Un usage de la base refusé pendant un appel. */
export class DatabaseError extends Error {
  override readonly name = 'DatabaseError'
  readonly code: DatabaseCode

  constructor(code: DatabaseCode, detail: string) {
    super(`${code}: ${detail}`)
    this.code = code
  }
}
