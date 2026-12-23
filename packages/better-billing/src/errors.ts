export type CompositionCode =
  | 'COLUMN_DUPLICATE'
  | 'DATABASE_MISSING'
  | 'FIELD_UNFILLABLE'
  | 'HTTP_ACCESS_MISSING'
  | 'HTTP_ADDRESS_CONFLICT'
  | 'HTTP_INPUT_INVALID'
  | 'HTTP_ROUTE_INVALID'
  | 'IDENTIFIER_INVALID'
  | 'INDEX_INVALID'
  | 'IDENTIFIER_TOO_LONG'
  | 'REFERENCE_INVALID'
  | 'RENAME_UNKNOWN'
  | 'SCHEMA_UNDOCUMENTABLE'
  | 'SCHEMA_MISMATCH'
  | 'TABLE_DUPLICATE'
  | 'TABLE_MISSING'
  | 'TABLE_NOT_OWNED'
  | 'DEPENDENCY_CYCLE'
  | 'DEPENDENCY_MISSING'
  | 'DEPENDENCY_UNDECLARED'
  | 'DEPENDENCY_VERSION_MISMATCH'
  | 'EVENT_TYPE_DUPLICATE'
  | 'LISTENER_DUPLICATE'
  | 'RETRY_DELAYS_INVALID'
  | 'OPERATION_HANDLER_MISSING'
  | 'OPERATION_NAME_CONFLICT'
  | 'PLUGIN_ID_DUPLICATE'
  | 'PLUGIN_ID_INVALID'
  | 'SLOT_FILLER_INVALID'
  | 'SLOT_INSTANCE_DUPLICATE'
  | 'TRUSTED_ORIGIN_INVALID'

export class CompositionError extends Error {
  override readonly name = 'CompositionError'
  readonly code: CompositionCode

  constructor(code: CompositionCode, detail: string, options?: ErrorOptions) {
    super(`${code}: ${detail}`, options)
    this.code = code
  }
}
