import type { Extension, Field, Fields, Index, Table } from './database/table.js'
import { field } from './database/table.js'
import type {
  RepositoryDefinition,
  RepositoryFunctions,
  RepositoryPiece,
  RepositoryTables,
} from './repository.js'
import { repositoryOf } from './repository.js'
import type { InferInput, InferOutput, StandardSchema } from './schema.js'

export type OperationKind = 'command' | 'query'

export interface Schemas {
  readonly input: StandardSchema<unknown, unknown>
  readonly output: StandardSchema<unknown, unknown>
}

export interface Operation<
  Plugin extends string = string,
  Version extends number = number,
  Kind extends OperationKind = OperationKind,
  Name extends string = string,
  Io extends Schemas = Schemas,
  Writes extends string = string,
  Returns extends string = string,
> {
  /** Commande dont les écritures ne sont validées qu'avec sa sortie. */
  readonly atomic?: boolean | undefined
  readonly input: Io['input']
  readonly kind: Kind
  readonly name: Name
  readonly output: Io['output']
  readonly plugin: Plugin
  /** La table dont l'opération rend les lignes. */
  readonly returns?: Table<Returns> | undefined
  readonly version: Version
  /** La table dont l'opération crée les lignes. */
  readonly writes?: Table<Writes> | undefined
}

export interface EventDefinition<
  Plugin extends string = string,
  Version extends number = number,
  Name extends string = string,
  Data extends StandardSchema<unknown, unknown> = StandardSchema<unknown, unknown>,
> {
  readonly data: Data
  readonly eventVersion: number
  readonly kind: 'event'
  readonly name: Name
  readonly plugin: Plugin
  readonly type: string
  readonly version: Version
}

export type SlotOperations = Readonly<Record<string, Schemas>>

/**
 * N'importe quel traitement. Ses types précis sont vérifiés là où il est écrit ;
 * le cœur l'appelle avec `Reflect.apply`, sur une entrée validée.
 */
export type SlotHandler = (input: never) => unknown

export type SlotHandlers<Operations extends SlotOperations> = {
  readonly [Name in keyof Operations]: (
    input: InferOutput<Operations[Name]['input']>,
  ) => InferInput<Operations[Name]['output']> | Promise<InferInput<Operations[Name]['output']>>
}

export interface Filler<Plugin extends string = string, SlotName extends string = string> {
  readonly handlers: Readonly<Record<string, SlotHandler>>
  readonly id: string
  readonly plugin: Plugin
  readonly slot: SlotName
}

/** Un emplacement tel qu'un contrat le déclare. */
export interface SlotDefinition<
  Plugin extends string = string,
  Version extends number = number,
  Name extends string = string,
  Operations extends SlotOperations = SlotOperations,
> {
  readonly kind: 'slot'
  readonly name: Name
  readonly operations: Operations
  readonly plugin: Plugin
  readonly version: Version
}

export interface Slot<
  Plugin extends string = string,
  Version extends number = number,
  Name extends string = string,
  Operations extends SlotOperations = SlotOperations,
> extends SlotDefinition<Plugin, Version, Name, Operations> {
  readonly fill: (id: string, handlers: SlotHandlers<Operations>) => Filler<Plugin, Name>
}

export type Piece = Operation | EventDefinition | SlotDefinition | RepositoryPiece

export interface Contract<
  Id extends string = string,
  Version extends number = number,
  Pieces extends Piece = Piece,
> {
  readonly id: Id
  readonly pieces: readonly Pieces[]
  readonly version: Version
}

/**
 * Toutes les transactions de la commande n'en font qu'une, validée quand la
 * sortie est acceptée. À laisser absent quand un fournisseur est appelé entre
 * deux écritures.
 */
export interface Atomic {
  readonly atomic?: boolean | undefined
}

export interface Returning<Returns extends string> {
  readonly returns?: Table<Returns> | undefined
}

export interface Writing<Writes extends string> {
  readonly writes?: Table<Writes> | undefined
}

export const contract = <const Id extends string, const Version extends number>(
  id: Id,
  version: Version,
) => {
  const owner = { plugin: id, version }

  return {
    command: <
      const Name extends string,
      Io extends Schemas,
      Writes extends string = never,
      Returns extends string = never,
    >(
      name: Name,
      schemas: Io & Returning<Returns> & Writing<Writes> & Atomic,
    ): Operation<Id, Version, 'command', Name, Io, Writes, Returns> => ({
      ...owner,
      atomic: schemas.atomic,
      input: schemas.input,
      kind: 'command',
      name,
      output: schemas.output,
      returns: schemas.returns,
      writes: schemas.writes,
    }),

    define: <const Pieces extends readonly Piece[]>(
      pieces: Pieces,
    ): Contract<Id, Version, Pieces[number]> => ({ id, pieces, version }),

    event: <const Name extends Capitalize<string>, Data extends StandardSchema<unknown, unknown>>(
      name: Name,
      definition: { readonly data: Data; readonly type: string; readonly version: number },
    ): EventDefinition<Id, Version, Name, Data> => ({
      ...owner,
      data: definition.data,
      eventVersion: definition.version,
      kind: 'event',
      name,
      type: definition.type,
    }),

    extend: <const Name extends string, F extends Fields>(
      table: Table<Name>,
      fields: F,
      options: {
        readonly indexes?: readonly Index<keyof NoInfer<F> & string>[] | undefined
      } = {},
    ): Extension<Name, F & Readonly<{ id: Field<string, true> }>> => ({
      base: table,
      fields: { ...fields, id: field.id() },
      indexes: options.indexes ?? [],
      kind: 'extension',
      name: table.name,
      plugin: id,
    }),

    query: <const Name extends string, Io extends Schemas, Returns extends string = never>(
      name: Name,
      schemas: Io & Returning<Returns>,
    ): Operation<Id, Version, 'query', Name, Io, never, Returns> => ({
      ...owner,
      input: schemas.input,
      kind: 'query',
      name,
      output: schemas.output,
      returns: schemas.returns,
    }),

    table: <const Name extends string, F extends Fields & { readonly id: unknown }>(
      name: Name,
      fields: F,
      options: {
        readonly disableMigration?: boolean | undefined
        readonly indexes?: readonly Index<keyof NoInfer<F> & string>[] | undefined
      } = {},
    ): Table<Name, F> => ({
      disableMigration: options.disableMigration ?? false,
      fields,
      indexes: options.indexes ?? [],
      kind: 'table',
      name,
      plugin: id,
    }),

    /** Les fonctions de base propres au plugin, et les tables qu'elles emploient. */
    repository: <F extends RepositoryFunctions, const T extends RepositoryTables>(
      functions: F,
      tables: T,
    ): RepositoryDefinition<F, T> => repositoryOf(owner, functions, tables),

    slot: <const Name extends string, Operations extends SlotOperations>(
      name: Name,
      operations: Operations,
    ): Slot<Id, Version, Name, Operations> => ({
      ...owner,
      fill: (instance, handlers) => ({ handlers, id: instance, plugin: id, slot: name }),
      kind: 'slot',
      name,
      operations,
    }),
  }
}
