import type { SchemaIssue, StandardSchema } from './schema.js'

export type ValidationCode = 'EVENT_INVALID' | 'INPUT_INVALID' | 'OUTPUT_INVALID'

export class ValidationError extends Error {
  override readonly name = 'ValidationError'
  readonly code: ValidationCode
  readonly issues: readonly SchemaIssue[]

  constructor(
    code: ValidationCode,
    operation: string,
    issues: readonly SchemaIssue[],
    options?: ErrorOptions,
  ) {
    super(`${code}: ${operation}`, options)
    this.code = code
    this.issues = issues
  }
}

export const validate = async (
  schema: StandardSchema<unknown, unknown>,
  value: unknown,
  code: ValidationCode,
  operation: string,
): Promise<unknown> => {
  const result = await schema['~standard'].validate(value)
  if (result.issues) {
    throw new ValidationError(code, operation, result.issues)
  }
  return result.value
}
