/**
 * Les champs ajoutés à une table : ce que les appels acceptent et rendent, et
 * comment ils entrent et sortent d'une opération.
 */
import type { SchemaIssue } from '../schema.js'
import { ValidationError } from '../validation.js'
import type { StoreReader, TableDescription, Values } from './port.js'
import type {
  AdditionalType,
  Extension,
  Field,
  FieldOptions,
  Fields,
  HasDefault,
  OptionsOf,
  Row,
  SchemaOptions,
  StoredBy,
  Value,
} from './table.js'

/** Des champs ajoutés à une table, tels que les types les portent. */
export interface Addition<Table extends string = string, F = Fields> {
  readonly fields: F
  readonly table: Table
}

type ValueOfType<T> = T extends 'boolean'
  ? boolean
  : T extends 'number'
    ? number
    : T extends 'string'
      ? string
      : T extends readonly (infer V extends string)[]
        ? V
        : never

type ToField<X> = X extends { readonly type: infer T }
  ? Field<
      ValueOfType<T>,
      X extends { readonly required: false } ? false : true,
      // Pas `Extract` : un champ sans option serait écarté.
      X & FieldOptions
    >
  : never

/** Ce que les extensions d'un plugin ajoutent. */
export type FromTables<T> =
  T extends Extension<infer Name, infer F> ? Addition<Name, Omit<F, 'id'>> : never

/** Ce que les options `additionalFields` d'un plugin ajoutent. */
export type FromSchema<S extends SchemaOptions> = {
  [Name in keyof S & string]: S[Name] extends { readonly additionalFields: infer A }
    ? Addition<Name, { readonly [K in keyof A]: ToField<A[K]> }>
    : never
}[keyof S & string]

type Settable<F> = {
  [Name in keyof F]: OptionsOf<F[Name]> extends { readonly input: false } ? never : Name
}[keyof F]

type Mandatory<F> = {
  [Name in Settable<F>]: F[Name] extends Field<Value, true>
    ? HasDefault<F[Name]> extends true
      ? never
      : Name
    : never
}[Settable<F>]

type Nullable<X> = X extends Field<Value, true> ? never : null

type InputOf<F> = {
  readonly [Name in Mandatory<F>]: StoredBy<F[Name]>
} & {
  readonly [Name in Exclude<Settable<F>, Mandatory<F>>]?:
    | StoredBy<F[Name]>
    | Nullable<F[Name]>
    | undefined
}

type OutputOf<F> = {
  readonly [Name in keyof F as OptionsOf<F[Name]> extends { readonly returned: false }
    ? never
    : Name]: Row<F>[Name]
}

type Intersection<U> = [U] extends [never]
  ? unknown
  : (U extends unknown ? (of: U) => void : never) extends (of: infer I) => void
    ? I
    : never

type InputsOf<A, Name> = A extends { readonly fields: infer F; readonly table: Name }
  ? InputOf<F>
  : never

type OutputsOf<A, Name> = A extends { readonly fields: infer F; readonly table: Name }
  ? OutputOf<F>
  : never

/** Ce que l'appelant peut ou doit donner en plus, pour la table remplie. */
export type AddedInput<A, Name> = Intersection<InputsOf<A, Name>>

/** Ce que la réponse porte en plus, pour la table rendue. */
export type AddedOutput<A, Name> = Intersection<OutputsOf<A, Name>>

export type WithAdded<Output, Added> = unknown extends Added
  ? Output
  : Output extends readonly (infer Item)[]
    ? readonly (Item & Added)[]
    : Output extends object
      ? Output & Added
      : Output

/** Le type de champ que désigne un type d'`additionalFields`. */
export const fieldTypeOf = (type: AdditionalType): Field['type'] => {
  if (typeof type !== 'string') {
    return 'enum'
  }
  return type === 'number' ? 'integer' : type
}

const isRecord = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const issue = (name: string, message: string): SchemaIssue => ({
  message: `${name} ${message}`,
  path: [name],
})

type Stored = TableDescription['fields'][string]

const accepts = (
  { defaultValue, required, type }: Stored,
  values: readonly string[] | undefined,
  value: unknown,
): value is Value => {
  if (value === null) {
    return !required || defaultValue !== undefined
  }
  if (type === 'boolean') {
    return typeof value === 'boolean'
  }
  if (type === 'integer') {
    return Number.isInteger(value)
  }
  if (typeof value !== 'string') {
    return false
  }
  return type !== 'enum' || (values?.includes(value) ?? false)
}

/**
 * Sépare de l'entrée les champs ajoutés à la table remplie, après les avoir
 * vérifiés : le plugin ne reçoit que sa propre entrée.
 */
export const takeAdded = (
  operation: string,
  { added, fields }: TableDescription,
  input: unknown,
): { readonly rest: unknown; readonly values: Values } => {
  if (Object.keys(added).length === 0) {
    return { rest: input, values: {} }
  }
  if (!isRecord(input)) {
    throw new ValidationError('INPUT_INVALID', operation, [{ message: 'an object is expected' }])
  }
  const values: Record<string, Value> = {}
  const issues: SchemaIssue[] = []
  for (const [name, settings] of Object.entries(added)) {
    const stored = fields[name]
    const given: unknown = Reflect.get(input, name)
    if (!stored) {
      continue
    }
    if (given === undefined) {
      if (settings.input && stored.required && stored.defaultValue === undefined) {
        issues.push(issue(name, 'is required'))
      }
    } else if (!settings.input) {
      issues.push(issue(name, 'is not allowed to be set'))
    } else if (accepts(stored, settings.values, given)) {
      values[name] = given
    } else {
      issues.push(issue(name, 'is invalid'))
    }
  }
  if (issues.length > 0) {
    throw new ValidationError('INPUT_INVALID', operation, issues)
  }
  const rest = Object.fromEntries(
    Object.entries(input).filter(([name]) => !Object.hasOwn(added, name)),
  )
  return { rest, values }
}

/** Complète la réponse des champs ajoutés que la table rendue laisse voir. */
export const withReturned = async (
  operation: string,
  { added, name }: TableDescription,
  output: unknown,
  store: StoreReader,
): Promise<unknown> => {
  const shown = Object.entries(added)
    .filter(([, settings]) => settings.returned)
    .map(([column]) => column)
  if (shown.length === 0 || output === null || output === undefined) {
    return output
  }
  const complete = async (item: unknown): Promise<unknown> => {
    const id: unknown = isRecord(item) ? Reflect.get(item, 'id') : undefined
    if (!isRecord(item) || typeof id !== 'string') {
      throw new ValidationError('OUTPUT_INVALID', operation, [
        { message: 'a row with an id is expected' },
      ])
    }
    // Le port n'a pas de jointure : la ligne est relue.
    const row = await store.find(name, { id })
    return row
      ? { ...item, ...Object.fromEntries(shown.map((column) => [column, row[column] ?? null])) }
      : item
  }
  return Array.isArray(output) ? await Promise.all(output.map(complete)) : await complete(output)
}
