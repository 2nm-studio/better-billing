export type Value = boolean | number | string | null

export type FieldType = 'boolean' | 'enum' | 'id' | 'integer' | 'string'

/** Ce que devient la ligne quand celle qu'elle vise est supprimée. */
export type OnDelete = 'cascade' | 'no action' | 'restrict' | 'set default' | 'set null'

/** Un lien vers une ligne d'une autre table, ou de la même. */
export interface Reference {
  /** `id`, ou un champ unique de la table visée. */
  readonly field: string
  /** Nom logique de la table visée. */
  readonly model: string
  /** @default 'cascade' */
  readonly onDelete?: OnDelete | undefined
}

/** Une recherche accélérée sur plusieurs champs, désignés par leur nom logique. */
export interface Index<Name extends string = string> {
  readonly fields: readonly [Name, ...Name[]]
  /** Nom en base ; sinon `<table>_<colonnes>_index` ou `_unique`. */
  readonly name?: string | undefined
  readonly unique?: boolean | undefined
}

/** La valeur par défaut, les contraintes, et ce que l'appelant et la réponse font d'un champ. */
export interface FieldOptions<Stored extends Value = Value> {
  /** Mise à la création quand rien n'est donné. */
  readonly defaultValue?: Stored | (() => Stored) | undefined
  /** Les recherches sur ce champ sont accélérées. */
  readonly index?: boolean | undefined
  /** `false` : l'appelant ne peut pas fournir le champ ajouté. */
  readonly input?: boolean | undefined
  /** La valeur désigne une ligne existante : clé étrangère. */
  readonly references?: Reference | undefined
  /** `false` : le champ ajouté n'est pas rendu dans les réponses. */
  readonly returned?: boolean | undefined
  /** Deux lignes n'ont jamais la même valeur. */
  readonly unique?: boolean | undefined
}

export interface Field<
  Stored extends Value = Value,
  Required extends boolean = boolean,
  Options extends FieldOptions = FieldOptions,
> {
  readonly optional: () => Field<Stored, false, Options>
  readonly options?: Options | undefined
  readonly required: Required
  /** Type seulement : ce que la colonne contient. */
  readonly stored?: Stored
  readonly type: FieldType
  /** Les valeurs acceptées d'un `enum`. */
  readonly values?: readonly string[] | undefined
}

export type Fields = Readonly<Record<string, Field>>

export interface Table<Name extends string = string, F extends Fields = Fields> {
  /** La table n'est ni générée ni vérifiée. */
  readonly disableMigration: boolean
  readonly fields: F
  readonly indexes: readonly Index[]
  readonly kind: 'table'
  readonly name: Name
  /** Le plugin propriétaire. */
  readonly plugin: string
}

/** Des champs qu'un plugin ajoute à la table d'un autre : `id` et les siens. */
export interface Extension<Name extends string = string, F extends Fields = Fields> {
  readonly base: Table
  readonly fields: F
  readonly indexes: readonly Index[]
  readonly kind: 'extension'
  /** Le nom de la table complétée. */
  readonly name: Name
  /** Le plugin qui ajoute. */
  readonly plugin: string
}

/** Ce qu'un plugin peut lire et modifier : sa table, ou ses champs ajoutés. */
export type Declared<Name extends string = string, F extends Fields = Fields> =
  Extension<Name, F> | Table<Name, F>

type NoOptions = Record<never, never>

const make = <Stored extends Value, Required extends boolean, Options extends FieldOptions>(
  type: FieldType,
  required: Required,
  options: Options | undefined,
  values?: readonly string[],
): Field<Stored, Required, Options> => ({
  optional: () => make<Stored, false, Options>(type, false, options, values),
  options,
  required,
  type,
  values,
})

export const field = {
  boolean: <const Options extends FieldOptions<boolean> = NoOptions>(options?: Options) =>
    make<boolean, true, Options>('boolean', true, options),
  enum: <
    const Values extends readonly string[],
    const Options extends FieldOptions<Values[number]> = NoOptions,
  >(
    values: Values,
    options?: Options,
  ) => make<Values[number], true, Options>('enum', true, options, values),
  id: () => make<string, true, NoOptions>('id', true, undefined),
  integer: <const Options extends FieldOptions<number> = NoOptions>(options?: Options) =>
    make<number, true, Options>('integer', true, options),
  string: <const Options extends FieldOptions<string> = NoOptions>(options?: Options) =>
    make<string, true, Options>('string', true, options),
}

/** Les types acceptés par `additionalFields`. */
export type AdditionalType = 'boolean' | 'number' | 'string' | readonly string[]

/** Un champ que l'application ajoute à une table de la bibliothèque. */
export interface AdditionalField extends FieldOptions<Exclude<Value, null>> {
  /** @default true */
  readonly required?: boolean | undefined
  readonly type: AdditionalType
}

export type StoredBy<X> = X extends Field<infer Stored> ? Stored : never

/** Une ligne lue. Un champ facultatif sans valeur vaut `null`. */
export type Row<F> = {
  readonly [Name in keyof F]: F[Name] extends Field<Value, true>
    ? StoredBy<F[Name]>
    : StoredBy<F[Name]> | null
}

export type OptionsOf<X> = X extends Field<Value, boolean, infer Options> ? Options : never

export type HasDefault<X> = OptionsOf<X> extends { readonly defaultValue: unknown } ? true : false

type NeededNames<F> = {
  [Name in keyof F]: F[Name] extends Field<Value, true>
    ? HasDefault<F[Name]> extends true
      ? never
      : Name
    : never
}[keyof F]

/** Ce qu'il faut pour créer une ligne : l'`id` est rempli par la bibliothèque. */
export type NewRow<F> = {
  readonly [Name in Exclude<NeededNames<F>, 'id'>]: StoredBy<F[Name]>
} & {
  readonly [Name in Exclude<keyof F, NeededNames<F> | 'id'>]?: StoredBy<F[Name]> | null
}

interface Equality<T> {
  readonly eq?: T
  readonly ne?: T
}

interface Ordering<T> {
  readonly gt?: T
  readonly gte?: T
  readonly lt?: T
  readonly lte?: T
}

interface Membership<T> {
  readonly in?: readonly T[]
  readonly not_in?: readonly T[]
}

interface Text {
  readonly contains?: string
  readonly ends_with?: string
  /** Ignore les majuscules, sur toutes les bases. */
  readonly mode?: 'insensitive'
  readonly starts_with?: string
}

/** Les comparaisons qu'un champ accepte, selon ce qu'il contient. */
type Comparisons<Read, T = NonNullable<Read>> = [T] extends [boolean]
  ? Equality<Read>
  : Equality<Read> &
      Membership<T> &
      Ordering<T> &
      // Un texte libre, pas une valeur d'`enum` ni un nombre.
      (string extends T ? Text : unknown)

/** Une valeur, pour l'égalité, ou des comparaisons. */
export type Conditions<F> = {
  readonly [Name in keyof F]?: Row<F>[Name] | Comparisons<Row<F>[Name]>
}

/** Toutes les conditions, et au moins une de celles de `OR`. */
export type Where<F> = Conditions<F> & { readonly OR?: readonly Conditions<F>[] }

export type Change<F> = Partial<Omit<Row<F>, 'id'>>

/** Ce que l'application dit des tables d'un plugin. */
export type SchemaOptions = Readonly<
  Record<
    string,
    {
      /** Des colonnes de plus, propres à l'application. */
      readonly additionalFields?: Readonly<Record<string, AdditionalField>>
      /** Nom de chaque champ dans le schéma ORM, quand il diffère. */
      readonly fields?: Readonly<Record<string, string>>
      readonly modelName?: string
    }
  >
>
