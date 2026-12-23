// Interface Standard Schema v1 (https://standardschema.dev), recopiée comme la spécification le permet.

export interface SchemaIssue {
  readonly message: string
  readonly path?: readonly unknown[] | undefined
}

export type SchemaResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: readonly SchemaIssue[] }

/** La version de JSON Schema demandée aux schémas des contrats. */
export interface JsonSchemaTarget {
  readonly target: 'draft-2020-12'
}

/**
 * Standard Schema pour vérifier une valeur, Standard JSON Schema pour se décrire
 * dans la documentation de l'API.
 */
export interface StandardSchema<Input = unknown, Output = Input> {
  readonly '~standard': {
    readonly jsonSchema: {
      readonly input: (options: JsonSchemaTarget) => Record<string, unknown>
      readonly output: (options: JsonSchemaTarget) => Record<string, unknown>
    }
    readonly types?: { readonly input: Input; readonly output: Output } | undefined
    readonly validate: (value: unknown) => SchemaResult<Output> | Promise<SchemaResult<Output>>
    readonly vendor: string
    readonly version: 1
  }
}

export type InferInput<S> = S extends StandardSchema<infer Input, unknown> ? Input : never
export type InferOutput<S> = S extends StandardSchema<unknown, infer Output> ? Output : never
