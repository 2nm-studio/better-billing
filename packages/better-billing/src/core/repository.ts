/** Le repository d'un plugin : son interface, et son code pour chaque ORM. */
import type { Schemas } from './contract.js'
import type { Store, StoreReader, WantedTables } from './database/port.js'
import type { Declared } from './database/table.js'
import { CompositionError } from './errors.js'
import type { InferInput, InferOutput } from './schema.js'
import { validate } from './validation.js'

export type RepositoryFunctions = Readonly<Record<string, Schemas>>
export type RepositoryTables = Readonly<Record<string, Declared>>

/** Ce qu'une implémentation écrit : une fonction par fonction déclarée. */
export type RepositoryCode<F extends RepositoryFunctions> = {
  readonly [Name in keyof F]: (
    input: InferOutput<F[Name]['input']>,
  ) => InferInput<F[Name]['output']> | Promise<InferInput<F[Name]['output']>>
}

/** Ce qu'un traitement appelle. */
export type RepositoryCalls<F extends RepositoryFunctions> = {
  readonly [Name in keyof F]: (
    input: InferInput<F[Name]['input']>,
  ) => Promise<InferOutput<F[Name]['output']>>
}

type Dialect = 'mysql' | 'pg'

/** Ce qu'une application peut déclarer dans `Register`. */
export interface RegisterOptions {
  /** La base de `drizzleAdapter` ; PostgreSQL sans déclaration. */
  readonly drizzle?: Dialect
  /** Le type de votre client de transaction Prisma. */
  readonly prisma?: object
}

/** Complétée une seule fois par l'application, par augmentation de module. */
export interface Register extends RegisterOptions {}

/** Ce que tout contexte Drizzle offre : vos tables, sous les noms du plugin. */
interface ContextShape<Tables extends RepositoryTables> {
  readonly columns: Readonly<Record<keyof Tables, unknown>>
  readonly db: unknown
  readonly tables: Readonly<Record<keyof Tables, unknown>>
}

interface Dialects<Tables extends RepositoryTables> {
  readonly mysql?: ContextShape<Tables>
  readonly pg?: ContextShape<Tables>
}

/** Complétée par l'adaptateur Drizzle : le cœur n'importe aucun type d'ORM. */
export interface DrizzleContexts<Tables extends RepositoryTables> extends Dialects<Tables> {}

type DrizzleDialect = Register extends { readonly drizzle: infer Declared extends Dialect }
  ? Declared
  : 'pg'

export type DrizzleContext<Tables extends RepositoryTables> = NonNullable<
  DrizzleContexts<Tables>[DrizzleDialect]
>

/** Sans déclaration, employer `db` est refusé, avec ce nom dans le message. */
export interface PrismaNotRegistered {
  readonly declarePrismaInRegister: never
}

export type PrismaDb = Register extends { readonly prisma: infer Db } ? Db : PrismaNotRegistered

/** Ce que le code Prisma reçoit : le client, et les noms que l'application a choisis. */
export interface PrismaContext<Db, Tables extends RepositoryTables> {
  /** Par table, le nom de chaque champ dans le client. */
  readonly columns: Readonly<Record<keyof Tables, Readonly<Record<string, string>>>>
  readonly db: Db
  /** Par table, le nom du modèle : `db[models.invoices]`. */
  readonly models: Readonly<Record<keyof Tables, string>>
}

/** La déclaration, telle qu'un contrat la porte. */
export interface RepositoryPiece<
  F extends RepositoryFunctions = RepositoryFunctions,
  T extends RepositoryTables = RepositoryTables,
> {
  readonly functions: F
  readonly kind: 'repository'
  readonly name: 'repository'
  readonly plugin: string
  /** Les tables employées, sous le nom que le code leur donne. */
  readonly tables: T
  readonly version: number
}

/** Le code d'un ORM, prêt à être branché sur un plugin. */
export interface BoundRepository<Code extends object = object> {
  readonly build: (context: never) => Code
  readonly definition: RepositoryPiece
  readonly orm: string
}

export interface RepositoryImplementation<F extends RepositoryFunctions, Context extends object>
  extends BoundRepository<RepositoryCode<F>> {
  readonly build: (context: Context) => RepositoryCode<F>
  /** La même, avec certaines fonctions réécrites ; `base` est l'implémentation d'origine. */
  readonly extend: (
    overrides: (
      context: Context & { readonly base: RepositoryCode<F> },
    ) => Partial<RepositoryCode<F>>,
  ) => RepositoryImplementation<F, Context>
}

export interface RepositoryDefinition<
  F extends RepositoryFunctions = RepositoryFunctions,
  T extends RepositoryTables = RepositoryTables,
> extends RepositoryPiece<F, T> {
  /** Typé dès que `…/adapters/drizzle` est importé. */
  readonly drizzle: <Context extends object = DrizzleContext<T>>(
    build: (context: Context) => RepositoryCode<F>,
  ) => RepositoryImplementation<F, NoInfer<Context>>
  /** `Db` vient de `Register` ; le donner ici le remplace. */
  readonly prisma: <Db = PrismaDb>(
    build: (context: PrismaContext<Db, T>) => RepositoryCode<F>,
  ) => RepositoryImplementation<F, PrismaContext<NoInfer<Db>, T>>
}

type FunctionsOf<R> = R extends RepositoryPiece<infer F> ? F : never

/** Les implémentations qu'un plugin reçoit, rangées par ORM. */
export type RepositorySettings<R> = Readonly<
  Record<string, BoundRepository<RepositoryCode<FunctionsOf<R>>> | undefined>
>

const implementationOf = <F extends RepositoryFunctions, Context extends object>(
  definition: RepositoryPiece,
  orm: string,
  build: (context: Context) => RepositoryCode<F>,
): RepositoryImplementation<F, Context> => ({
  build,
  definition,
  extend: (overrides) =>
    implementationOf<F, Context>(definition, orm, (context) => {
      const base = build(context)
      return { ...base, ...overrides({ ...context, base }) }
    }),
  orm,
})

export const repositoryOf = <F extends RepositoryFunctions, T extends RepositoryTables>(
  owner: { readonly plugin: string; readonly version: number },
  functions: F,
  tables: T,
): RepositoryDefinition<F, T> => {
  const definition: RepositoryDefinition<F, T> = {
    ...owner,
    drizzle: (build) => implementationOf(definition, 'drizzle', build),
    functions,
    kind: 'repository',
    name: 'repository',
    prisma: (build) => implementationOf(definition, 'prisma', build),
    tables,
  }
  return definition
}

/** Le repository d'un plugin, résolu pour l'ORM de l'application. */
export interface ResolvedRepository {
  readonly build: (context: never) => object
  readonly definition: RepositoryPiece
  readonly wanted: WantedTables
}

interface Holder {
  readonly contract: { readonly id: string; readonly pieces: readonly { readonly kind: string }[] }
  readonly repository: Readonly<Record<string, BoundRepository | undefined>>
  readonly tables: readonly Declared[]
}

const isRepository = (piece: { readonly kind: string }): piece is RepositoryPiece =>
  piece.kind === 'repository'

const wantedBy = (plugin: Holder, { tables }: RepositoryPiece): WantedTables =>
  Object.fromEntries(
    Object.entries(tables).map(([alias, table]) => {
      if (!plugin.tables.includes(table)) {
        throw new CompositionError(
          'REPOSITORY_INVALID',
          `${plugin.contract.id} does not declare ${table.name}`,
        )
      }
      const name = table.kind === 'extension' ? table.base.name : table.name
      return [alias, { fields: Object.keys(table.fields), table: name }]
    }),
  )

/** L'application s'arrête au démarrage si le code de son ORM manque ou diffère. */
export const resolveRepository = (
  plugin: Holder,
  store: Store | undefined,
): ResolvedRepository | undefined => {
  const { id, pieces } = plugin.contract
  const [definition, second] = pieces.filter(isRepository)
  if (!definition) {
    return
  }
  if (second) {
    throw new CompositionError('REPOSITORY_INVALID', `${id} declares two repositories`)
  }
  if (!store) {
    throw new CompositionError('DATABASE_MISSING', `${id}.repository`)
  }
  const wanted = wantedBy(plugin, definition)
  const { orm } = store
  const bound = Object.hasOwn(plugin.repository, orm) ? plugin.repository[orm] : undefined
  if (!bound) {
    throw new CompositionError('REPOSITORY_UNSUPPORTED', `${id} has no repository for ${orm}`)
  }
  if (bound.definition !== definition || bound.orm !== orm) {
    throw new CompositionError(
      'REPOSITORY_INVALID',
      `${id}: the ${orm} code was not written for this repository`,
    )
  }
  const code: object = Reflect.apply(bound.build, undefined, [store.repositoryContext(wanted)])
  const declared = Object.keys(definition.functions)
  const missing = declared.filter((name) => typeof Reflect.get(code, name) !== 'function')
  const unknown = Object.keys(code).filter((name) => !declared.includes(name))
  if (missing.length > 0 || unknown.length > 0) {
    const wrong = [...missing, ...unknown].join(', ')
    throw new CompositionError('REPOSITORY_INVALID', `${id}.repository: ${wrong}`)
  }
  return { build: bound.build, definition, wanted }
}

/** Les fonctions qu'un traitement appelle : entrée et sortie sont vérifiées. */
export const repositoryCalls = (
  plugin: string,
  { build, definition, wanted }: ResolvedRepository,
  reader: () => StoreReader,
): object =>
  Object.freeze(
    Object.fromEntries(
      Object.entries(definition.functions).map(([name, { input, output }]) => {
        const label = `${plugin}.repository.${name}`
        const call = async (given: unknown): Promise<unknown> => {
          const value = await validate(input, given, 'INPUT_INVALID', label)
          // Construit à chaque appel : la base, ou la transaction en cours.
          const code: object = Reflect.apply(build, undefined, [reader().repositoryContext(wanted)])
          const result = await Reflect.apply(Reflect.get(code, name), code, [value])
          return await validate(output, result, 'OUTPUT_INVALID', label)
        }
        return [name, call]
      }),
    ),
  )
