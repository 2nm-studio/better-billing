export type Value = boolean | number | string | null

export type FieldType = 'boolean' | 'enum' | 'id' | 'integer' | 'string'

export interface Field<Stored extends Value = Value, Required extends boolean = boolean> {
  readonly optional: () => Field<Stored, false>
  readonly required: Required
  /** Type seulement : ce que la colonne contient. */
  readonly stored?: Stored
  readonly type: FieldType
}

export type Fields = Readonly<Record<string, Field>>

export interface Table<Name extends string = string, F extends Fields = Fields> {
  /** La table n'est ni générée ni vérifiée. */
  readonly disableMigration: boolean
  readonly fields: F
  readonly kind: 'table'
  readonly name: Name
  /** Le plugin propriétaire. */
  readonly plugin: string
}

const make = <Stored extends Value, Required extends boolean>(
  type: FieldType,
  required: Required,
): Field<Stored, Required> => ({
  optional: () => make<Stored, false>(type, false),
  required,
  type,
})

export const field = {
  boolean: () => make<boolean, true>('boolean', true),
  enum: <const Values extends readonly string[]>(_values: Values) =>
    make<Values[number], true>('enum', true),
  id: () => make<string, true>('id', true),
  integer: () => make<number, true>('integer', true),
  string: () => make<string, true>('string', true),
}

type StoredBy<X> = X extends Field<infer Stored> ? Stored : never

type RequiredNames<F> = {
  [Name in keyof F]: F[Name] extends Field<Value, true> ? Name : never
}[keyof F]

/** Une ligne lue. Un champ facultatif sans valeur vaut `null`. */
export type Row<F> = {
  readonly [Name in keyof F]: F[Name] extends Field<Value, true>
    ? StoredBy<F[Name]>
    : StoredBy<F[Name]> | null
}

/** Ce qu'il faut pour créer une ligne : l'`id` est rempli par la bibliothèque. */
export type NewRow<F> = {
  readonly [Name in Exclude<RequiredNames<F>, 'id'>]: StoredBy<F[Name]>
} & {
  readonly [Name in Exclude<keyof F, RequiredNames<F> | 'id'>]?: StoredBy<F[Name]> | null
}

/** Conditions d'égalité, toutes exigées. */
export type Where<F> = Partial<Row<F>>

export type Change<F> = Partial<Omit<Row<F>, 'id'>>

/** Noms du schéma ORM, quand ils diffèrent de ceux du plugin. */
export type Renames = Readonly<
  Record<
    string,
    {
      readonly fields?: Readonly<Record<string, string>>
      readonly modelName?: string
    }
  >
>
