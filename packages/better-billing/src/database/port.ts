/**
 * Le port : ce que le cœur demande à une base. Il appartient au cœur ; chaque
 * adaptateur le réalise.
 */
import type { DatabaseSettings } from './options.js'
import type { FieldType, Value } from './table.js'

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
        readonly required: boolean
        readonly type: FieldType
      }
    >
  >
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
  readonly required: boolean
  readonly type: FieldType
}

/** Une table à écrire dans un schéma ; les colonnes dans l'ordre de la description. */
export interface SchemaTable {
  readonly columns: readonly SchemaColumn[]
  readonly modelName: string
  readonly tableName: string
}

export type Values = Readonly<Record<string, Value>>

export type StoredRow = Readonly<Record<string, unknown>>

export interface StoreReader {
  readonly count: (model: string, where: Values) => Promise<number>
  readonly find: (model: string, where: Values) => Promise<StoredRow | null>
  readonly list: (model: string, where: Values, limit: number) => Promise<readonly StoredRow[]>
}

export interface StoreWriter extends StoreReader {
  readonly create: (model: string, values: Values) => Promise<StoredRow>
  /** Rendent le nombre de lignes touchées. */
  readonly deleteMany: (model: string, where: Values) => Promise<number>
  readonly updateMany: (model: string, where: Values, set: Values) => Promise<number>
}

export interface Store extends StoreReader {
  readonly transaction: <Result>(run: (tx: StoreWriter) => Promise<Result>) => Promise<Result>
}

export interface DatabaseAdapter {
  /** Vérifie que la base peut porter ces tables, puis les ouvre. */
  readonly connect: (tables: readonly TableDescription[], settings: DatabaseSettings) => Store
}
