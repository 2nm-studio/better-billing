import type { AccessRule, Ref } from './access.js'
import type { Extension, Field, Fields, Index, Table } from './database/table.js'
import { field } from './database/table.js'
import type { Effect } from './hooks.js'
import type { HttpRoute } from './http/routes.js'
import type {
  RepositoryDefinition,
  RepositoryFunctions,
  RepositoryPiece,
  RepositoryTables,
} from './repository.js'
import { repositoryOf } from './repository.js'
import type { InferInput, InferOutput, StandardSchema } from './schema.js'

export type OperationKind = 'command' | 'query'

/** Ce que les documents affichent. La description est en markdown. */
export interface Described {
  readonly description?: string | undefined
  readonly title?: string | undefined
}

/** Sans titre, le nom s'affiche ; sans tag, la pièce reste directement sous son plugin. */
export interface Tagged<Tag extends string = string> extends Described {
  readonly tag?: Tag | undefined
}

export interface ContractAbout<Tag extends string = never> extends Described {
  /** Des groupes dans le plugin ; le document les préfixe par son nom. */
  readonly tags?: Readonly<Record<Tag, Described>> | undefined
}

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
> extends Tagged {
  /** Commande dont les écritures ne sont validées qu'avec sa sortie. */
  readonly atomic?: boolean | undefined
  /** Ce que l'opération touche ; `write` ou `read` selon sa sorte, sans rien dire. */
  readonly effect?: Effect | undefined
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
> extends Tagged {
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

export type OperationSchemas = Readonly<Record<string, Schemas>>

/** Une fonction qu'un prestataire apporte, telle que le cœur la range. */
export interface FillerOperation extends Described {
  readonly access?: AccessRule<never, never> | undefined
  readonly effect?: Effect | undefined
  readonly handler: SlotHandler
  readonly http?: HttpRoute | undefined
  readonly input: Schemas['input']
  readonly output: Schemas['output']
  readonly target?: ((input: never) => Ref | null | undefined) | undefined
}

export interface Filler<
  Plugin extends string = string,
  SlotName extends string = string,
  Id extends string = string,
  Calls extends OperationSchemas = OperationSchemas,
> {
  readonly commands: Readonly<Record<string, FillerOperation>>
  /** La fiche du prestataire, vérifiée au démarrage. */
  readonly details?: unknown
  readonly handlers: Readonly<Record<string, SlotHandler>>
  readonly id: Id
  readonly plugin: Plugin
  readonly queries: Readonly<Record<string, FillerOperation>>
  /** Type seulement : les fonctions que `billing` exposera. */
  readonly shape?: Calls
  readonly slot: SlotName
}

/** Ce qu'un prestataire reçoit : ni base ni tables, seulement ce qu'on lui prête. */
export interface FillerContext<Lends extends OperationSchemas, Id extends string = string> {
  /** L'identifiant de son instance. */
  readonly instance: Id
  readonly now: () => Date
  readonly owner: {
    readonly [Name in keyof Lends]: (
      input: InferInput<Lends[Name]['input']>,
    ) => Promise<InferOutput<Lends[Name]['output']>>
  }
}

export interface FillerDefinition<
  Input extends Schemas['input'],
  Output extends Schemas['output'],
  Received,
> extends Described {
  /** Sans règle, seule l'application peut appeler. */
  readonly access?: AccessRule<Received, InferOutput<Input>> | undefined
  readonly effect?: Effect | undefined
  readonly handler: (
    context: Received,
    input: InferOutput<Input>,
  ) => InferInput<Output> | Promise<InferInput<Output>>
  readonly http?: HttpRoute | undefined
  readonly input: Input
  /** L'objet sur lequel elle agit, lu dans son entrée. */
  readonly target?: ((input: InferOutput<Input>) => Ref | null | undefined) | undefined
}

export type InputSchemas = Readonly<Record<string, Schemas['input']>>

export type OutputSchemas = Readonly<Record<string, Schemas['output']>>

type OutputOf<Outputs extends OutputSchemas, Name> = Name extends keyof Outputs
  ? Outputs[Name]
  : never

/** Deux cartes séparées : TypeScript en déduit les types des traitements. */
type FillerDefinitions<Inputs extends InputSchemas, Outputs extends OutputSchemas, Received> = {
  readonly [Name in keyof Inputs]: FillerDefinition<Inputs[Name], OutputOf<Outputs, Name>, Received>
} & { readonly [Name in keyof Outputs]: { readonly output: Outputs[Name] } }

type CallsFrom<Inputs extends InputSchemas, Outputs extends OutputSchemas> = {
  readonly [Name in keyof Inputs]: {
    readonly input: Inputs[Name]
    readonly output: OutputOf<Outputs, Name>
  }
}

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
  readonly fill: <const Id extends string>(
    id: Id,
    handlers: SlotHandlers<Operations>,
  ) => Filler<Plugin, Name, Id, Record<never, never>>
}

export interface ProviderShape<
  Details extends StandardSchema<unknown, unknown> = StandardSchema<unknown, unknown>,
  Lends extends OperationSchemas = OperationSchemas,
> {
  readonly details: Details
  /** Les opérations du propriétaire qu'un prestataire a le droit d'appeler. */
  readonly lends: Lends
}

/** Un emplacement dont chaque prestataire a ses propres fonctions. */
export interface ProviderSlot<
  Plugin extends string = string,
  Version extends number = number,
  Name extends string = string,
  Details extends StandardSchema<unknown, unknown> = StandardSchema<unknown, unknown>,
  Lends extends OperationSchemas = OperationSchemas,
> extends SlotDefinition<Plugin, Version, Name, Record<never, never>>,
    ProviderShape<Details, Lends> {
  readonly fill: <
    const Id extends string,
    const CommandRules = unknown,
    const QueryRules = unknown,
    CommandInputs extends InputSchemas = Record<never, never>,
    CommandOutputs extends OutputSchemas = Record<never, never>,
    QueryInputs extends InputSchemas = Record<never, never>,
    QueryOutputs extends OutputSchemas = Record<never, never>,
  >(
    id: Id,
    provided: {
      readonly commands?: FillerDefinitions<
        CommandInputs,
        CommandOutputs,
        FillerContext<Lends, Id>
      > & { readonly [K in keyof CommandRules]: { readonly access?: CommandRules[K] } }
      readonly details: InferInput<Details>
      readonly queries?: FillerDefinitions<QueryInputs, QueryOutputs, FillerContext<Lends, Id>> & {
        readonly [K in keyof QueryRules]: { readonly access?: QueryRules[K] }
      }
    },
  ) => Filler<
    Plugin,
    Name,
    Id,
    CallsFrom<CommandInputs, CommandOutputs> & CallsFrom<QueryInputs, QueryOutputs>
  > & {
    /** Type seulement. */
    readonly rules?: {
      readonly commands: Remembered<CommandRules>
      readonly queries: Remembered<QueryRules>
    }
  }
}

/**
 * Ce qu'on retient d'une règle d'accès : le nom de l'action et ce que rend
 * `resource`. Les paramètres sont oubliés, ils rendraient les types invariants.
 */
export type Remembered<Rules> = {
  readonly [Name in keyof Rules]: Rules[Name] extends object
    ? {
        readonly [Part in keyof Rules[Name] &
          ('action' | 'public' | 'resource')]: Rules[Name][Part] extends (
          ...args: never[]
        ) => infer Loaded
          ? (...args: never[]) => Loaded
          : Rules[Name][Part]
      }
    : Rules[Name]
}

export type Piece = Operation | EventDefinition | SlotDefinition | RepositoryPiece

export interface Contract<
  Id extends string = string,
  Version extends number = number,
  Pieces extends Piece = Piece,
> extends Described {
  readonly id: Id
  readonly pieces: readonly Pieces[]
  readonly tags?: Readonly<Record<string, Described>> | undefined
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

export interface Affecting {
  readonly effect?: Effect | undefined
}

export interface Returning<Returns extends string> {
  readonly returns?: Table<Returns> | undefined
}

export interface Writing<Writes extends string> {
  readonly writes?: Table<Writes> | undefined
}

const slotsFor = <Id extends string, Version extends number>(owner: {
  readonly plugin: Id
  readonly version: Version
}) => {
  function slot<
    const Name extends string,
    Details extends StandardSchema<unknown, unknown>,
    Lends extends OperationSchemas,
  >(
    name: Name,
    shape: ProviderShape<Details, Lends>,
  ): ProviderSlot<Id, Version, Name, Details, Lends>
  function slot<const Name extends string, Operations extends SlotOperations>(
    name: Name,
    operations: Operations,
  ): Slot<Id, Version, Name, Operations>
  function slot(name: string, definition: ProviderShape | SlotOperations): object {
    const piece = { ...owner, kind: 'slot' as const, name }
    const filler = { plugin: owner.plugin, slot: name }
    if ('lends' in definition && 'details' in definition) {
      return {
        ...piece,
        details: definition.details,
        fill: (
          id: string,
          provided: Partial<Pick<Filler, 'commands' | 'queries'>> & { readonly details: unknown },
        ): Filler => ({
          ...filler,
          commands: provided.commands ?? {},
          details: provided.details,
          handlers: {},
          id,
          queries: provided.queries ?? {},
        }),
        lends: definition.lends,
        operations: {},
      }
    }
    return {
      ...piece,
      fill: (id: string, handlers: Filler['handlers']): Filler => ({
        ...filler,
        commands: {},
        handlers,
        id,
        queries: {},
      }),
      operations: definition,
    }
  }
  return slot
}

/** Les tags déclarés ; aucun quand le contrat n'en annonce pas. */
type TagOf<About> = About extends { readonly tags: infer Tags } ? keyof Tags & string : never

const taggedOf = ({ description, tag, title }: Tagged): Tagged => ({
  ...(description && { description }),
  ...(tag && { tag }),
  ...(title && { title }),
})

export const contract = <
  const Id extends string,
  const Version extends number,
  const About extends ContractAbout<string> = Record<never, never>,
>(
  id: Id,
  version: Version,
  about?: About,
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
      schemas: Io &
        Returning<Returns> &
        Writing<Writes> &
        Atomic &
        Affecting &
        Tagged<TagOf<About>>,
    ): Operation<Id, Version, 'command', Name, Io, Writes, Returns> => ({
      ...owner,
      ...taggedOf(schemas),
      atomic: schemas.atomic,
      effect: schemas.effect,
      input: schemas.input,
      kind: 'command',
      name,
      output: schemas.output,
      returns: schemas.returns,
      writes: schemas.writes,
    }),

    define: <const Pieces extends readonly Piece[]>(
      pieces: Pieces,
    ): Contract<Id, Version, Pieces[number]> => ({ ...about, id, pieces, version }),

    event: <const Name extends Capitalize<string>, Data extends StandardSchema<unknown, unknown>>(
      name: Name,
      definition: Tagged<TagOf<About>> & {
        readonly data: Data
        readonly type: string
        readonly version: number
      },
    ): EventDefinition<Id, Version, Name, Data> => ({
      ...owner,
      ...taggedOf(definition),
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
      schemas: Io & Returning<Returns> & Affecting & Tagged<TagOf<About>>,
    ): Operation<Id, Version, 'query', Name, Io, never, Returns> => ({
      ...owner,
      ...taggedOf(schemas),
      effect: schemas.effect,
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

    slot: slotsFor(owner),
  }
}
