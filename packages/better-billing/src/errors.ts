export type CompositionCode =
  | 'COLUMN_DUPLICATE'
  | 'DATABASE_MISSING'
  | 'FIELD_UNFILLABLE'
  | 'IDENTIFIER_INVALID'
  | 'IDENTIFIER_TOO_LONG'
  | 'RENAME_UNKNOWN'
  | 'SCHEMA_MISMATCH'
  | 'TABLE_DUPLICATE'
  | 'TABLE_MISSING'
  | 'TABLE_NOT_OWNED'
  | 'TABLE_RESERVED'
  | 'DEPENDENCY_CYCLE'
  | 'DEPENDENCY_MISSING'
  | 'DEPENDENCY_UNDECLARED'
  | 'DEPENDENCY_VERSION_MISMATCH'
  | 'EVENT_TYPE_DUPLICATE'
  | 'OPERATION_HANDLER_MISSING'
  | 'OPERATION_NAME_CONFLICT'
  | 'PLUGIN_ID_DUPLICATE'
  | 'PLUGIN_ID_INVALID'
  | 'SLOT_FILLER_INVALID'
  | 'SLOT_INSTANCE_DUPLICATE'

export class CompositionError extends Error {
  override readonly name = 'CompositionError'
  readonly code: CompositionCode

  constructor(code: CompositionCode, detail: string) {
    super(`${code}: ${detail}`)
    this.code = code
  }
}
