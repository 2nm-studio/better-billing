import type { Ref } from '../access.js'
import type { InferOutput, StandardSchema } from '../schema.js'

/** Ce que le code d'un plugin écrit et relit ; un objet : une référence ou du JSON. */
export type Value = boolean | number | object | string | null

export type FieldType =
  | 'bigint'
  | 'boolean'
  | 'date'
  | 'enum'
  | 'id'
  | 'integer'
  | 'json'
  | 'ref'
  | 'string'
  | 'timestamp'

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
  Kind extends FieldType = FieldType,
> {
  readonly optional: () => Field<Stored, false, Options, Kind>
  readonly options?: Options | undefined
  readonly required: Required
  /** Ce qui vérifie un champ `json` à l'écriture. */
  readonly schema?: StandardSchema<unknown, unknown> | undefined
  /** Type seulement : ce que la colonne contient. */
  readonly stored?: Stored
  readonly type: Kind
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

const make = <
  Stored extends Value,
  Required extends boolean,
  Options extends FieldOptions,
  Kind extends FieldType,
>(
  type: Kind,
  required: Required,
  options: Options | undefined,
  extra: Pick<Field, 'schema' | 'values'> = {},
): Field<Stored, Required, Options, Kind> => ({
  optional: () => make<Stored, false, Options, Kind>(type, false, options, extra),
  options,
  required,
  type,
  ...extra,
})

/** Une référence ne porte pas de clé étrangère : elle désigne des tables différentes. */
type RefOptions = Omit<FieldOptions<Ref>, 'references'>

/** Un document ne se trie pas, ne s'indexe pas et ne se vise pas. */
type DocumentOptions<Stored extends Value> = Omit<
  FieldOptions<Stored>,
  'index' | 'references' | 'unique'
>

export const field = {
  /** Un entier au-delà de 2 milliards, exact jusqu'à 9 007 199 254 740 991. */
  bigint: <const Options extends FieldOptions<number> = NoOptions>(options?: Options) =>
    make<number, true, Options, 'bigint'>('bigint', true, options),
  boolean: <const Options extends FieldOptions<boolean> = NoOptions>(options?: Options) =>
    make<boolean, true, Options, 'boolean'>('boolean', true, options),
  /** Un jour, `AAAA-MM-JJ`. */
  date: <const Options extends FieldOptions<string> = NoOptions>(options?: Options) =>
    make<string, true, Options, 'date'>('date', true, options),
  enum: <
    const Values extends readonly string[],
    const Options extends FieldOptions<Values[number]> = NoOptions,
  >(
    values: Values,
    options?: Options,
  ) => make<Values[number], true, Options, 'enum'>('enum', true, options, { values }),
  id: () => make<string, true, NoOptions, 'id'>('id', true, undefined),
  integer: <const Options extends FieldOptions<number> = NoOptions>(options?: Options) =>
    make<number, true, Options, 'integer'>('integer', true, options),
  /** Un objet ou un tableau, vérifié par son schéma à l'écriture. */
  json: <
    Schema extends StandardSchema<unknown, object>,
    // Sans `const` : un défaut `[]` en lecture seule ne serait plus reconnu.
    Options extends DocumentOptions<InferOutput<Schema>> = NoOptions,
  >(
    schema: Schema,
    options?: Options,
  ) => make<InferOutput<Schema>, true, Options, 'json'>('json', true, options, { schema }),
  /** La désignation d'un objet : son `type` et son `id`. */
  ref: <const Options extends RefOptions = NoOptions>(options?: Options) =>
    make<Ref, true, Options, 'ref'>('ref', true, options),
  string: <const Options extends FieldOptions<string> = NoOptions>(options?: Options) =>
    make<string, true, Options, 'string'>('string', true, options),
  /** Un instant ISO 8601, relu en UTC. */
  timestamp: <const Options extends FieldOptions<string> = NoOptions>(options?: Options) =>
    make<string, true, Options, 'timestamp'>('timestamp', true, options),
}

/** Les types acceptés par `additionalFields`. */
export type AdditionalType =
  | 'bigint'
  | 'boolean'
  | 'date'
  | 'json'
  | 'number'
  | 'ref'
  | 'string'
  | 'timestamp'
  | readonly string[]

interface AdditionalOptions extends FieldOptions<Exclude<Value, null>> {
  /** @default true */
  readonly required?: boolean | undefined
}

/** Un champ que l'application ajoute à une table de la bibliothèque. */
export type AdditionalField = AdditionalOptions &
  (
    | { readonly schema: StandardSchema<unknown, object>; readonly type: 'json' }
    | { readonly schema?: undefined; readonly type: Exclude<AdditionalType, 'json'> }
  )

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

type KindOf<X> = X extends Field<Value, boolean, FieldOptions, infer Kind> ? Kind : never

/** Les comparaisons qu'un champ accepte, selon ce qu'il contient. */
type Comparisons<Kind, Read, T = NonNullable<Read>> = [Kind] extends ['json']
  ? Equality<null>
  : [Kind] extends ['ref']
    ? Equality<Read> & Membership<T>
    : [T] extends [boolean]
      ? Equality<Read>
      : Equality<Read> &
          Membership<T> &
          Ordering<T> &
          // Un texte libre : ni une valeur d'`enum`, ni un nombre, ni une date.
          ([Kind] extends ['date' | 'timestamp'] ? unknown : string extends T ? Text : unknown)

/** Une valeur, pour l'égalité, ou des comparaisons. Un document : vide ou rempli. */
export type Conditions<F> = {
  readonly [Name in keyof F]?:
    | ([KindOf<F[Name]>] extends ['json'] ? null : Row<F>[Name])
    | Comparisons<KindOf<F[Name]>, Row<F>[Name]>
}

/** Les champs qu'une liste peut ordonner. */
export type Sortable<F> = {
  [Name in keyof F]: KindOf<F[Name]> extends 'json' | 'ref' ? never : Name
}[keyof F] &
  string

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
