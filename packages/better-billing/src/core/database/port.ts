/**
 * Le port : ce que le cœur demande à une base. Il appartient au cœur ; chaque
 * adaptateur le réalise.
 */
import type { StandardSchema } from '../schema.js'
import type { DatabaseSettings } from './options.js'
import type { FieldType, OnDelete, Value } from './table.js'

export interface LogicalReference {
  readonly field: string
  readonly model: string
  readonly onDelete: OnDelete
}

export interface AddedField {
  /** L'appelant peut fournir le champ. */
  readonly input: boolean
  /** Le champ est rendu dans les réponses. */
  readonly returned: boolean
  readonly values?: readonly string[] | undefined
}

export interface TableDescription {
  /** Ceux des `fields` qu'un autre plugin ou l'application a ajoutés. */
  readonly added: Readonly<Record<string, AddedField>>
  /** La table n'est ni générée ni vérifiée. */
  readonly disableMigration: boolean
  /** Nom de chaque champ dans le schéma ORM, rangé par nom logique. `id` exclu. */
  readonly fields: Readonly<
    Record<
      string,
      {
        readonly column: string
        readonly defaultValue?: Value | (() => Value) | undefined
        readonly index?: boolean | undefined
        /** La table et le champ visés, par leurs noms logiques. */
        readonly references?: Required<LogicalReference> | undefined
        readonly required: boolean
        /** Celui d'un champ `json`. */
        readonly schema?: StandardSchema<unknown, unknown> | undefined
        readonly type: FieldType
        readonly unique?: boolean | undefined
      }
    >
  >
  /** Les index sur plusieurs champs, désignés par leur nom logique. */
  readonly indexes: readonly {
    readonly fields: readonly string[]
    readonly name?: string | undefined
    readonly unique: boolean
  }[]
  /** Nom de la table dans le schéma ORM. */
  readonly modelName: string
  /** Nom logique : celui que les plugins emploient. */
  readonly name: string
}

/** Une colonne à écrire : son nom en base et son nom dans le code. */
export interface SchemaColumn {
  readonly columnName: string
  /** Une valeur fixe seulement : une fonction reste dans le code. */
  readonly defaultValue?: Exclude<Value, null> | undefined
  readonly fieldName: string
  readonly references?:
    | {
        /** Le champ et le modèle visés, par leurs noms dans le schéma ORM. */
        readonly field: string
        readonly model: string
        readonly onDelete: OnDelete
        /** La colonne visée est l'identifiant : elle en prend le type. */
        readonly toId: boolean
      }
    | undefined
  readonly required: boolean
  /** Une référence s'écrit en deux colonnes `string`. */
  readonly type: Exclude<FieldType, 'ref'>
  /** Le nom de la contrainte d'unicité de la colonne. */
  readonly unique?: string | undefined
}

/** Une table à écrire dans un schéma ; les colonnes dans l'ordre de la description. */
export interface SchemaTable {
  readonly columns: readonly SchemaColumn[]
  /** Les index, ceux d'un seul champ compris. */
  readonly indexes: readonly {
    readonly fieldNames: readonly string[]
    readonly name: string
    readonly unique: boolean
  }[]
  readonly modelName: string
  readonly tableName: string
}

export type Values = Readonly<Record<string, Value>>

export type StoredRow = Readonly<Record<string, unknown>>

export type Operator =
  | 'contains'
  | 'ends_with'
  | 'eq'
  | 'gt'
  | 'gte'
  | 'in'
  | 'lt'
  | 'lte'
  | 'ne'
  | 'not_in'
  | 'starts_with'

export type Comparison = Readonly<Partial<Record<Operator | 'mode', Value | readonly Value[]>>>

/** Les conditions demandées au port, sous les noms des plugins. */
export interface Filter {
  readonly OR?: readonly Filter[]
  readonly [field: string]: Value | Comparison | readonly Filter[] | undefined
}

export interface Sort {
  readonly direction: 'asc' | 'desc'
  readonly field: string
}

/** Au-delà de la limite : les lignes sautées, et l'ordre. */
export interface Page {
  readonly offset?: number | undefined
  readonly sort?: Sort | undefined
}

/** Les tables qu'un repository emploie, sous les noms de son plugin. */
export type WantedTables = Readonly<
  Record<string, { readonly fields: readonly string[]; readonly table: string }>
>

export interface StoreReader {
  readonly count: (model: string, where: Filter) => Promise<number>
  readonly find: (model: string, where: Filter) => Promise<StoredRow | null>
  /** Rangées par le tri demandé, les vides à la fin, puis par identifiant. */
  readonly list: (
    model: string,
    where: Filter,
    limit: number,
    page?: Page,
  ) => Promise<readonly StoredRow[]>
  /** Ce que le code d'un repository reçoit : l'ORM, et les tables demandées. */
  readonly repositoryContext: (tables: WantedTables) => object
}

export interface StoreWriter extends StoreReader {
  readonly create: (model: string, values: Values) => Promise<StoredRow>
  /** Les lignes créées, dans l'ordre reçu. */
  readonly createMany: (model: string, rows: readonly Values[]) => Promise<readonly StoredRow[]>
  /** Rendent le nombre de lignes touchées. */
  readonly deleteMany: (model: string, where: Filter) => Promise<number>
  /** Ajoute `by` en un seul geste ; rend la nouvelle valeur, ou `null` sans ligne. */
  readonly increment: (
    model: string,
    where: Filter,
    field: string,
    by: number,
  ) => Promise<number | null>
  readonly updateMany: (model: string, where: Filter, set: Values) => Promise<number>
}

export interface Store extends StoreReader {
  /** Le nom de l'ORM : il choisit le code des repositories. */
  readonly orm: string
  readonly transaction: <Result>(run: (tx: StoreWriter) => Promise<Result>) => Promise<Result>
}

export interface DatabaseAdapter {
  /** Vérifie que la base peut porter ces tables, puis les ouvre. */
  readonly connect: (tables: readonly TableDescription[], settings: DatabaseSettings) => Store
}
