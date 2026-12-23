import type { Fields, Table } from './database/table.js'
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
> {
  readonly input: Io['input']
  readonly kind: Kind
  readonly name: Name
  readonly output: Io['output']
  readonly plugin: Plugin
  readonly version: Version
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

export type Piece = Operation | EventDefinition | SlotDefinition

export interface Contract<
  Id extends string = string,
  Version extends number = number,
  Pieces extends Piece = Piece,
> {
  readonly id: Id
  readonly pieces: readonly Pieces[]
  readonly version: Version
}

export const contract = <const Id extends string, const Version extends number>(
  id: Id,
  version: Version,
) => {
  const owner = { plugin: id, version }

  return {
    command: <const Name extends string, Io extends Schemas>(
      name: Name,
      schemas: Io,
    ): Operation<Id, Version, 'command', Name, Io> => ({
      ...owner,
      input: schemas.input,
      kind: 'command',
      name,
      output: schemas.output,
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

    query: <const Name extends string, Io extends Schemas>(
      name: Name,
      schemas: Io,
    ): Operation<Id, Version, 'query', Name, Io> => ({
      ...owner,
      input: schemas.input,
      kind: 'query',
      name,
      output: schemas.output,
    }),

    table: <const Name extends string, F extends Fields & { readonly id: unknown }>(
      name: Name,
      fields: F,
      options: { readonly disableMigration?: boolean | undefined } = {},
    ): Table<Name, F> => ({
      disableMigration: options.disableMigration ?? false,
      fields,
      kind: 'table',
      name,
      plugin: id,
    }),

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
