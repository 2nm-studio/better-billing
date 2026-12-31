import type { AccessRule, Ref } from './access.js'
import type { CloudEvent } from './cloud-event.js'
import type {
  Contract,
  EventDefinition,
  Filler,
  Operation,
  OperationKind,
  Piece,
  ProviderShape,
  Remembered,
  Schemas,
  SlotDefinition,
} from './contract.js'
import type { DbReader, Transaction } from './database/access.js'
import type {
  AddedInput,
  AddedOutput,
  Addition,
  FromSchema,
  FromTables,
  WithAdded,
} from './database/additions.js'
import type { Declared, SchemaOptions } from './database/table.js'
import type { Effect, Hooks } from './hooks.js'
import type { HttpRoute } from './http/routes.js'
import type { Pages, TypedPages } from './pages.js'
import type {
  BoundRepository,
  RepositoryCalls,
  RepositoryPiece,
  RepositorySettings,
} from './repository.js'
import type { InferInput, InferOutput } from './schema.js'
import type { TaskDefinition } from './tasks.js'

/** Fonction appelable tirée d'une opération, avec les champs ajoutés `A`. */
export type Call<X, A = never> =
  X extends Operation<string, number, OperationKind, string, Schemas, infer Writes, infer Returns>
    ? (
        input: InferInput<X['input']> & AddedInput<A, Writes>,
      ) => Promise<WithAdded<InferOutput<X['output']>, AddedOutput<A, Returns>>>
    : never

type Handle<X, Received> = X extends Operation
  ? (
      context: Received,
      input: InferOutput<X['input']>,
    ) => InferInput<X['output']> | Promise<InferInput<X['output']>>
  : never

export type SlotCalls<S extends SlotDefinition> = {
  readonly [Name in keyof S['operations']]: (
    input: InferInput<S['operations'][Name]['input']>,
  ) => Promise<InferOutput<S['operations'][Name]['output']>>
}

/**
 * `in` : un traitement qui attend plus que ce que son plugin déclare est refusé
 * à la compilation.
 */
export interface QueryContext<in Required = never, in Optional = never, Repository = unknown> {
  /** Lecture des tables du plugin. */
  readonly db: DbReader
  /** L'adresse d'un fichier de `staticFile` ; toute autre valeur passe telle quelle. */
  readonly fileUrl: (value: string) => string
  /** L'adresse du plugin ; `url` demande `publicUrl`. */
  readonly mount: { readonly path: string; readonly url: string | null }
  /** L'instant présent, donné par l'horloge de l'application. */
  readonly now: () => Date
  /** Le domaine de l'application, donné à `createBilling`. */
  readonly publicUrl: string | null
  /** Les fonctions du repository du plugin. */
  readonly repository: Repository
  readonly slot: <S extends SlotDefinition>(slot: S) => ReadonlyMap<string, SlotCalls<S>>
  readonly use: {
    <X extends Extract<Required, Operation>>(operation: X): Call<X>
    <X extends Extract<Optional, Operation>>(operation: X): Call<X> | undefined
  }
}

/** Le contexte d'une commande ou d'un écouteur : lui seul peut écrire. */
export interface Context<in Required = never, in Optional = never, Repository = unknown>
  extends QueryContext<Required, Optional, Repository> {
  readonly transaction: Transaction<Repository>
}

export type Dependency = Operation | EventDefinition

/**
 * Formes stockées : les types précis sont vérifiés par `definePlugin` et `on`.
 * Le cœur appelle un traitement avec `Reflect.apply`, sur une entrée validée.
 */
export type Handler = (context: never, input: never) => unknown
export type LentHandler = (context: never, input: never, instance: never) => unknown
export interface Listener<Received = never> {
  /** `write` sans rien dire. */
  readonly effect?: Effect | undefined
  readonly event: EventDefinition
  readonly handler: (context: Received, event: never) => unknown
}

/**
 * Un traitement qui appelle `ctx.use` annote son contexte : `Context<typeof opération>`.
 * L'événement, lui, est toujours déduit.
 */
export const on = <E extends EventDefinition, Received = Context>(
  event: E,
  handler: (context: Received, event: CloudEvent<InferOutput<E['data']>>) => void | Promise<void>,
  options: { readonly effect?: Effect | undefined } = {},
): Listener<Received> => ({ ...options, event, handler })

export type Handlers = Readonly<
  Record<
    string,
    {
      readonly access?: AccessRule<never, never> | undefined
      readonly handler: Handler
      readonly http?: HttpRoute<never> | undefined
      readonly target?: ((input: never) => Ref | null | undefined) | undefined
    }
  >
>

export interface Plugin<
  Id extends string = string,
  Version extends number = number,
  Pieces extends Piece = Piece,
  Needs extends string = string,
  Added extends Addition = Addition,
  Fillers extends Filler = Filler,
> {
  /** Type seulement : les champs que ce plugin ajoute à des tables. */
  readonly additions?: Added
  /** L'adresse de ses fonctions ; `basePath/plugin` si absente. */
  readonly basePath?: string | undefined
  readonly commands: Handlers
  readonly contract: Contract<Id, Version, Pieces>
  /** Ce qu'il fait à chaque action, de ce plugin ou d'un autre. */
  readonly hooks: Hooks
  /** Le code des opérations que chaque emplacement prête. */
  readonly lends: Readonly<Record<string, Readonly<Record<string, LentHandler>> | undefined>>
  /** Type seulement : ce que `createBilling` doit trouver dans la liste. */
  readonly needs?: Needs
  readonly on: readonly Listener[]
  readonly optional: readonly Dependency[]
  /** Ses pages en lecture, gardées par les politiques. */
  readonly pages: Pages
  /** L'adresse de ses pages ; celle de ses fonctions si absente. */
  readonly pagesPath?: string | undefined
  readonly queries: Handlers
  /** Comme `basePath`, mais sous l'adresse de base. */
  readonly relativePath?: string | undefined
  /** Le code du repository, par ORM. */
  readonly repository: Readonly<Record<string, BoundRepository | undefined>>
  readonly requires: readonly Dependency[]
  readonly schema: SchemaOptions
  readonly slots: Readonly<Record<string, readonly Fillers[] | undefined>>
  readonly tables: readonly Declared[]
  /** Ce qu'il faut faire à heure fixe, sous le nom du plugin. */
  readonly tasks: Readonly<Record<string, TaskDefinition<never>>>
}

type Access<X, Reading> = X extends Operation ? AccessRule<Reading, InferOutput<X['input']>> : never

type HandlersOf<Pieces, Kind extends Operation['kind'], Received, Reading> = {
  readonly [X in Extract<Pieces, { readonly kind: Kind }> as X extends Operation
    ? X['name']
    : never]: {
    /** Sans règle, seule l'application peut appeler. */
    readonly access?: Access<X, Reading> | undefined
    readonly handler: Handle<X, Received>
    /** Sans elle, la fonction n'a pas d'adresse. Demande une règle d'accès ou `accept`. */
    readonly http?: HttpRoute<Received> | undefined
    /** L'objet sur lequel elle agit, lu dans son entrée. */
    readonly target?: X extends Operation
      ? ((input: InferOutput<X['input']>) => Ref | null | undefined) | undefined
      : never
  }
}

type Section<Key extends string, Entries> = keyof Entries extends never
  ? Partial<Record<Key, Entries>>
  : Record<Key, Entries>

type NeedOf<D> = D extends Dependency ? `${D['plugin']}@${D['version']}` : never

type SlotNames<Pieces> = Extract<Pieces, SlotDefinition>['name']

/** Le prestataire qui appelle l'opération prêtée. */
export interface Instance<Details> {
  readonly details: Details
  readonly id: string
}

type LendsOf<Pieces, Received> = {
  readonly [X in Extract<Pieces, ProviderShape> as X extends SlotDefinition ? X['name'] : never]: {
    readonly [Name in keyof X['lends']]: (
      context: Received,
      input: InferOutput<X['lends'][Name]['input']>,
      instance: Instance<InferOutput<X['details']>>,
    ) => InferInput<X['lends'][Name]['output']> | Promise<InferInput<X['lends'][Name]['output']>>
  }
}

type RepositoryOf<Pieces> = Extract<Pieces, RepositoryPiece>

type CallsOf<Pieces> = [RepositoryOf<Pieces>] extends [never]
  ? unknown
  : RepositoryCalls<RepositoryOf<Pieces>['functions']>

/** Ce que l'application peut déplacer, sur chaque plugin. */
export interface MountOptions {
  /** L'adresse des fonctions du plugin ; `basePath/plugin` si absente. */
  readonly basePath?: string | undefined
  /** La même sous l'adresse de base ; `basePath` l'emporte. */
  readonly relativePath?: string | undefined
}

export const definePlugin = <
  Id extends string,
  Version extends number,
  Pieces extends Piece,
  const Required extends readonly Dependency[] = readonly [],
  const Optional extends readonly Dependency[] = readonly [],
  const Tables extends readonly Declared[] = readonly [],
  const Schema extends SchemaOptions = Record<never, never>,
  const Slots extends Readonly<Record<string, readonly Filler<Id>[] | undefined>> = Record<
    never,
    never
  >,
  const CommandRules = unknown,
  const QueryRules = unknown,
  const PageRules = unknown,
>(
  contract: Contract<Id, Version, Pieces>,
  definition: MountOptions & {
    // Ces trois formes ne servent qu'à retenir les règles d'accès, pour `authorize`.
    readonly commands?: {
      readonly [K in keyof CommandRules]: { readonly access?: CommandRules[K] }
    }
    readonly queries?: { readonly [K in keyof QueryRules]: { readonly access?: QueryRules[K] } }
    readonly pagesPath?: string | undefined
    readonly hooks?: Hooks<Context<Required[number], Optional[number], CallsOf<Pieces>>> | undefined
    readonly on?: readonly Listener<Context<Required[number], Optional[number], CallsOf<Pieces>>>[]
    readonly optional?: Optional
    readonly pages?:
      | (Pages &
          TypedPages<QueryContext<Required[number], Optional[number], CallsOf<Pieces>>> & {
            readonly [K in keyof PageRules]: PageRules[K]
          })
      | undefined
    /** Le code du repository du contrat, par ORM. */
    readonly repository?: RepositorySettings<RepositoryOf<Pieces>> | undefined
    readonly requires?: Required
    /** Ce que l'application dit des tables : noms et champs de plus. */
    readonly schema?: Schema | undefined
    readonly tables?: Tables
    readonly tasks?:
      | Readonly<
          Record<
            string,
            TaskDefinition<Context<Required[number], Optional[number], CallsOf<Pieces>>>
          >
        >
      | undefined
    readonly slots?: Slots & Readonly<Partial<Record<SlotNames<Pieces>, readonly Filler<Id>[]>>>
  } & Section<
      'lends',
      LendsOf<Pieces, Context<Required[number], Optional[number], CallsOf<Pieces>>>
    > &
    Section<
      'commands',
      HandlersOf<
        Pieces,
        'command',
        Context<Required[number], Optional[number], CallsOf<Pieces>>,
        QueryContext<Required[number], Optional[number], CallsOf<Pieces>>
      >
    > &
    Section<
      'queries',
      HandlersOf<
        Pieces,
        'query',
        QueryContext<Required[number], Optional[number], CallsOf<Pieces>>,
        QueryContext<Required[number], Optional[number], CallsOf<Pieces>>
      >
    >,
): Plugin<
  Id,
  Version,
  Pieces,
  NeedOf<Required[number]>,
  FromSchema<Schema> | FromTables<Tables[number]>,
  NonNullable<Slots[keyof Slots]>[number]
> & {
  /** Type seulement. */
  readonly rules?: {
    readonly commands: Remembered<CommandRules>
    readonly pages: Remembered<PageRules>
    readonly queries: Remembered<QueryRules>
  }
} => ({
  commands: definition.commands ?? {},
  basePath: definition.basePath,
  relativePath: definition.relativePath,
  contract,
  pagesPath: definition.pagesPath,
  hooks: definition.hooks ?? {},
  lends: definition.lends ?? {},
  on: definition.on ?? [],
  optional: definition.optional ?? [],
  pages: definition.pages ?? {},
  queries: definition.queries ?? {},
  repository: definition.repository ?? {},
  requires: definition.requires ?? [],
  schema: definition.schema ?? {},
  tables: definition.tables ?? [],
  tasks: definition.tasks ?? {},
  slots: definition.slots ?? {},
})
