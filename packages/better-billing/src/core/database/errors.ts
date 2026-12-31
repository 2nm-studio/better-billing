export type DatabaseCode =
  | 'CALL_IN_TRANSACTION'
  | 'COUNTER_MISSING'
  | 'DB_IN_TRANSACTION'
  | 'EVENT_NOT_OWNED'
  | 'FIELD_UNDECLARED'
  | 'LIMIT_INVALID'
  | 'OFFSET_INVALID'
  | 'OPERATOR_INVALID'
  | 'ROW_UNREADABLE'
  | 'TABLE_NOT_OWNED'
  | 'TABLE_UNDECLARED'
  | 'TRANSACTION_CLOSED'
  | 'TURN_MISSING'
  | 'VALUE_INVALID'
  | 'LISTENER_TRANSACTION_REPEATED'
  | 'CURSOR_MOVED'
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
