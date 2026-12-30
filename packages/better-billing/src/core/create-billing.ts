import { z } from 'zod'
import type { AccessRule, Answer, Authorize, Question, Ref } from './access.js'
import { AccessError, admission, foresee, isRef } from './access.js'
import type { Mount, PublishedAddress, Receiver } from './addresses.js'
import { acceptingOf, addressesOf, mountOf, segmentsOf } from './addresses.js'
import type { AuthorizeRequest } from './authorize.js'
import { checkId, indexPlugins, sortByDependencies } from './checks.js'
import type { CloudEvent } from './cloud-event.js'
import type {
  Described,
  EventDefinition,
  Filler,
  FillerOperation,
  Operation,
  OperationKind,
  Piece,
  ProviderShape,
  Schemas,
  SlotDefinition,
  SlotHandler,
  Tagged,
} from './contract.js'
import type { DatabaseScope, Guard, Origin, Pending } from './database/access.js'
import { databaseOf } from './database/access.js'
import type { Addition } from './database/additions.js'
import { takeAdded, withReturned } from './database/additions.js'
import { describeTables } from './database/describe.js'
import { DatabaseError } from './database/errors.js'
import type { AdvancedOptions, BillingOptions } from './database/options.js'
import type { DatabaseAdapter, Store, TableDescription } from './database/port.js'
import type { SchemaOptions } from './database/table.js'
import type { Turns } from './database/turns.js'
import { turnsOf } from './database/turns.js'
import { checkDocumentable } from './documentable.js'
import { CompositionError } from './errors.js'
import type { Consumer, Processor, ProcessReport, Reaction } from './events/process.js'
import { processorOf, retryDelaysOf } from './events/process.js'
import type { Clock } from './events/publish.js'
import { counterFor } from './events/publish.js'
import { publishes } from './events/tables.js'
import { addressOfFile, publicPathsUnder } from './files.js'
import type { ActionKind, ActionOrigin, Effect, Metadata, Running, Track } from './hooks.js'
import { trackerOf } from './hooks.js'
import type { HttpHandler, HttpOptions, OpenedOperation } from './http/handler.js'
import { basePathOf, httpHandler } from './http/handler.js'
import type { HttpMethod, HttpRoute } from './http/routes.js'
import { isRecord, mountedAt, pageRouteOf, prefixOf, routeOf } from './http/routes.js'
import type { PageRequest, PageResponse, ServedBilling, ServedRequest } from './pages.js'
import type { Call, Handler, Plugin } from './plugin.js'
import { resolveRepository } from './repository.js'
import type { InferInput, InferOutput } from './schema.js'
import type { Runnable, ScheduledTask, Scheduler, TaskReport } from './tasks.js'
import { tasksOf } from './tasks.js'
import { validate } from './validation.js'

/** Une adresse ouverte, avec de quoi la décrire. */
export interface PublishedRoute extends Tagged {
  readonly input: Schemas['input']
  /** Le prestataire, quand la fonction est la sienne. */
  readonly instance?: string | undefined
  readonly kind: OperationKind
  readonly method: HttpMethod
  /** `plugin.fonction`, ou `plugin.prestataire.fonction`. */
  readonly operation: string
  readonly output: Schemas['output']
  /** Avec le préfixe, les champs écrits `{nom}`. */
  readonly path: string
  readonly plugin: string
}

/** Ce qu'un plugin dit de lui. */
export interface ContractSummary {
  readonly description?: string | undefined
  readonly tags?: Readonly<Record<string, Described>> | undefined
  readonly title?: string | undefined
  readonly version: number
}

export interface Registry {
  /** Les actions à couvrir par une politique. */
  readonly actions: readonly PublishedAction[]
  /** Les adresses des commandes qui reconnaissent leur appelant. */
  readonly addresses: readonly PublishedAddress[]
  /** Par identifiant de plugin. */
  readonly contracts: ReadonlyMap<string, ContractSummary>
  readonly events: ReadonlyMap<string, EventDefinition>
  readonly listeners: readonly {
    readonly event: string
    /** Reçoit l'événement ; le contexte de son plugin est déjà fourni. */
    readonly handler: (event: CloudEvent) => unknown
    readonly plugin: string
  }[]
  /** Les préfixes que le serveur doit confier à `$handler`. */
  readonly mounts: readonly string[]
  readonly operations: ReadonlyMap<string, Operation>
  /** Les pages des plugins et leur adresse. */
  readonly pages: readonly PublishedPage[]
  /** Identifiants dans l'ordre de démarrage : dépendances d'abord. */
  readonly plugins: readonly string[]
  readonly prefixes: Readonly<Record<string, readonly string[]>>
  /** Par plugin ouvert en HTTP, les préfixes de ses adresses. */
  /** Les fichiers de `staticFile` : à laisser passer sans authentification. */
  readonly publicPaths: readonly string[]
  /** Les fonctions ouvertes en HTTP, telles que `$handler` les sert. */
  readonly routes: readonly PublishedRoute[]
  /** Les tables par nom logique, avec les noms du schéma ORM. */
  readonly tables: ReadonlyMap<string, TableDescription>
}

type PiecesOf<P> = P extends Plugin<string, number, infer Pieces> ? Pieces : never

type Api<Pieces, Added> = {
  readonly [X in Extract<Pieces, Operation> as X['name']]: Call<X, Added>
}

/** Ce que tous les plugins composés ajoutent aux tables. */
type AdditionsOf<Plugins extends readonly Plugin[]> = NonNullable<Plugins[number]['additions']>

type FillersOf<P> =
  P extends Plugin<string, number, Piece, string, Addition, infer Fillers> ? Fillers : never

type FillerApi<Calls> = {
  readonly [Name in keyof Calls]: Calls[Name] extends Schemas
    ? (input: InferInput<Calls[Name]['input']>) => Promise<InferOutput<Calls[Name]['output']>>
    : never
}

/** `billing.<plugin>.<instance>` ; un identifiant inconnu à la compilation n'ajoute rien. */
type InstanceApis<Fillers> = {
  readonly [F in Fillers as F extends Filler<string, string, infer Id, infer Calls>
    ? string extends Id
      ? never
      : keyof Calls extends never
        ? never
        : Id
    : never]: F extends Filler<string, string, string, infer Calls> ? FillerApi<Calls> : never
}

type Apis<Plugins extends readonly Plugin[]> = {
  readonly [P in Plugins[number] as P['contract']['id']]: Api<PiecesOf<P>, AdditionsOf<Plugins>> &
    InstanceApis<FillersOf<P>>
}

/** La fonction `authorize` d'une composition. */
export type AuthorizeOf<Plugins extends readonly Plugin[]> = (
  request: AuthorizeRequest<Plugins, Apis<Plugins>>,
) => boolean | Promise<boolean>

export type Billing<Plugins extends readonly Plugin[]> = Apis<Plugins> & {
  /** Les mêmes appels, au nom de quelqu'un : la règle d'accès est vérifiée. */
  readonly $as: (
    caller: Ref | null | undefined,
    options?: { readonly metadata?: Metadata | undefined },
  ) => Apis<Plugins> & {
    /** Ce que les politiques diraient, sans rien exécuter. */
    readonly can: (questions: readonly Question[]) => Promise<readonly Answer[]>
  }
  /** Répond à une requête web, au nom de l'appelant donné. */
  readonly $handler: HttpHandler
  /** Enregistre, une seule fois, la fonction qui dit qui a le droit. */
  readonly $authorize: (authorize: AuthorizeOf<Plugins>) => void
  /** Exécute une tâche planifiée, par son nom. */
  readonly $runTask: (name: string) => Promise<TaskReport>
  /** Confie chaque tâche au moteur de l'application. */
  readonly $schedule: (scheduler: Scheduler) => Promise<void>
  /** Les tâches déclarées, pour écrire la configuration d'une plateforme. */
  readonly $tasks: readonly ScheduledTask[]
  /** Fait lire à chaque plugin les événements qui l'attendent. */
  readonly $processEvents: () => Promise<ProcessReport>
  readonly $registry: Registry
}

type KeyOf<P> = P extends Plugin ? `${P['contract']['id']}@${P['contract']['version']}` : never

type Missing<Plugins extends readonly Plugin[]> = Exclude<
  NonNullable<Plugins[number]['needs']>,
  KeyOf<Plugins[number]>
>

/** Ce qu'un appel apporte avec son entrée. */
interface Entry {
  /** L'auteur d'origine, pour le journal quand l'appel n'a pas d'auteur. */
  readonly actor?: Ref | undefined
  readonly author?: Ref | undefined
  /** Vérifie l'accès, une fois l'entrée validée. */
  readonly check?: ((value: unknown) => Promise<void>) | undefined
  /** La demande qui appelle par `ctx.use`. */
  readonly id?: string | undefined
  readonly metadata?: Metadata | undefined
  /** Sans précision, c'est l'application. */
  readonly origin?: ActionOrigin | undefined
  /** L'action dont fait partie une écriture prêtée. */
  readonly running?: Running | undefined
}

type Invoke = (input: unknown, entry?: Entry) => Promise<unknown>

/** Une opération, avec la vérification de son accès. */
interface Exposed {
  readonly call: Invoke
  readonly check: (caller: Ref | null | undefined, input: unknown) => Promise<void>
}

/** La fonction ouverte par HTTP : la même entrée que `$as`. */
/** Une fonction ouverte à `$as`, et l'action qu'elle demande. */
export interface PublishedAction {
  readonly action: string
  readonly effect: Effect
  readonly operation: string
  readonly title: string | undefined
}

/** La vérification d'accès d'une opération, politiques comprises. */
type Guard_ = (
  operation: string,
  context: () => unknown,
  rule: (AccessRule<never, never> & { readonly action: string }) | undefined,
) => ReturnType<typeof admission>

export interface PublishedPage {
  readonly name: string
  readonly path: string
  readonly plugin: string
}

const prefixesByPlugin = (
  receivers: readonly Receiver[],
  accepting: readonly { readonly prefix: string }[],
) => {
  const found = new Map<string, Set<string>>()
  const add = (plugin: string, prefix: string): void => {
    found.set(plugin, (found.get(plugin) ?? new Set()).add(prefix))
  }
  for (const [index, { prefix }] of accepting.entries()) {
    add(receivers[index]?.plugin.contract.id ?? '', prefix)
  }
  const all = (): Readonly<Record<string, readonly string[]>> =>
    Object.freeze(
      Object.fromEntries(
        [...found].map(([plugin, own]) => [plugin, [...own].sort((a, b) => a.localeCompare(b))]),
      ),
    )
  return { add, all }
}

/** Un serveur qui ne transmet que l'adresse principale répondrait « introuvable ». */
const warnMoved = (mounts: readonly string[]): void => {
  if (mounts.length > 1) {
    console.warn(
      `better-billing: your server must forward these prefixes: ${mounts.join(', ')}. With TanStack Start, run \`better-billing routes\`.`,
    )
  }
}

/** Les pages des plugins : calculées à la demande, si la politique le permet. */
const openedPages = (
  plugins: readonly Plugin[],
  guard: Guard_,
  {
    request,
    served,
    contextOf,
  }: {
    readonly contextOf: (plugin: string) => unknown
    readonly request: (rest: string) => PageRequest
    readonly served: (caller: Ref, metadata: Metadata | undefined) => ServedBilling
  },
  track: Track,
): readonly OpenedOperation[] =>
  plugins.flatMap((plugin) =>
    Object.entries(plugin.pages).flatMap(([name, page]) => {
      const { action, path = name } = page
      const { id } = plugin.contract
      const check =
        action === undefined ? undefined : guard(`${id}.${name}`, () => null, { action })
      const route = pageRouteOf(id, name, path)
      const about = { kind: 'page', operation: `${id}.${name}`, origin: 'caller' } as const
      const serve = async (
        input: unknown,
        caller: Ref | null | undefined,
        accepted: () => void,
        metadata?: Metadata,
      ) =>
        await track({ ...about, actor: authorOf(caller), effect: 'read', metadata }, async () => {
          accepted()
          await check?.(caller, null)
          if (page.serve) {
            return await answerServed(page.serve, input, {
              caller,
              metadata,
              request,
              served,
            })
          }
          return answerPage(page.respond(request(String(input ?? ''))))
        })
      const { refused } = page
      const opened = {
        refused:
          refused &&
          (async (status: 401 | 404, rest: string) => {
            const drawn: PageResponse = await Reflect.apply(refused, undefined, [
              contextOf(id),
              { ...request(rest), status },
            ])
            const answered = answerPage(drawn)
            answered.headers.set('x-content-type-options', 'nosniff')
            return new Response(answered.body, { headers: answered.headers, status })
          }),
        anyone: page.public
          ? async (input: unknown, accepted: () => void, metadata?: Metadata) =>
              await serve(input, null, accepted, metadata)
          : undefined,
        route,
        run: serve,
      }
      if (!page.serve) {
        return [opened]
      }
      return (['GET', 'POST'] as const).map((method) => ({
        ...opened,
        route: { ...route, method, served: true },
      }))
    }),
  )

const TRAILING_SLASHES = /\/+$/u

const answerPage = ({ body, cache, contentType, headers }: PageResponse): Response =>
  new Response(body, {
    headers: {
      'cache-control': cache === 'immutable' ? 'private, max-age=31536000, immutable' : 'no-store',
      'content-type': contentType,
      ...headers,
    },
  })

/** `invoicing.list`, `payments.manual.confirm` : le nom tel que le registre l'écrit. */
const servedBy = (facadeOf: ReturnType<Billing<[]>['$as']>): ServedBilling => ({
  call: async (operation, input) => {
    let found: unknown = facadeOf
    for (const name of operation.split('.')) {
      found = isRecord(found) && Object.hasOwn(found, name) ? found[name] : undefined
    }
    if (typeof found !== 'function') {
      throw new AccessError()
    }
    return await Reflect.apply(found, undefined, [input])
  },
  can: facadeOf.can,
})

const servedInput = z.object({ request: z.instanceof(Request), rest: z.string() })

/** La page voit sa propre adresse, et les fonctions au nom de l'appelant. */
const answerServed = async (
  serve: (request: ServedRequest) => Promise<Response>,
  input: unknown,
  {
    caller,
    metadata,
    request: pageOf,
    served,
  }: {
    readonly caller: Ref | null | undefined
    readonly metadata: Metadata | undefined
    readonly request: (rest: string) => PageRequest
    readonly served: (caller: Ref, metadata: Metadata | undefined) => ServedBilling
  },
): Promise<Response> => {
  if (!isRef(caller)) {
    throw new AccessError()
  }
  const { request, rest } = servedInput.parse(input)
  const path = new URL(request.url).pathname.replace(TRAILING_SLASHES, '')
  const address = rest ? path.slice(0, -(rest.replace(TRAILING_SLASHES, '').length + 1)) : path
  const answered = await serve({
    ...pageOf(rest),
    address,
    billing: served(caller, metadata),
    request,
  })
  const headers = new Headers(answered.headers)
  if (!headers.has('cache-control')) {
    headers.set('cache-control', 'no-store')
  }
  headers.set('x-content-type-options', 'nosniff')
  return new Response(answered.body, { headers, status: answered.status })
}

const openedOperation = (
  plugin: string,
  operation: Operation,
  { call, check }: Exposed,
  {
    access,
    context,
    http,
    instance,
  }: {
    readonly access?: AccessRule<never, never> | undefined
    readonly context: () => unknown
    readonly http: HttpRoute<never>
    readonly instance?: string | undefined
  },
): OpenedOperation => {
  if (!access) {
    const name = [plugin, instance, operation.name].filter(Boolean).join('.')
    throw new CompositionError('HTTP_ACCESS_MISSING', name)
  }
  const { description, input: inputSchema, kind, output, tag, title } = operation
  const { token } = access
  return {
    ...(token && {
      token: {
        header: token.header,
        run: async (input: unknown, value: string, accepted: () => void, metadata?: Metadata) => {
          // Le droit vient du jeton vérifié ici, jamais d'un appelant déclaré.
          const holder: Ref | undefined = await Reflect.apply(token.verify, undefined, [
            context(),
            value,
            input,
          ])
          return await call(input, {
            author: holder,
            metadata,
            origin: 'caller',
            check: () => {
              accepted()
              return holder ? Promise.resolve() : Promise.reject(new AccessError())
            },
          })
        },
      },
    }),
    listing: { description, input: inputSchema, instance, kind, output, plugin, tag, title },
    route: routeOf(plugin, operation, http, instance),
    run: (input, caller, accepted, metadata) =>
      call(input, {
        author: authorOf(caller),
        metadata,
        origin: 'caller',
        check: async (value) => {
          accepted()
          await check(caller, value)
        },
      }),
  }
}

type Settle = DatabaseScope['settle']

/** La table qu'une opération remplit, et celle qu'elle rend. */
interface Rows {
  readonly returns?: TableDescription | undefined
  readonly store?: Store | undefined
  readonly writes?: TableDescription | undefined
}

/** Ce qu'un événement garde de l'appelant. */
const authorOf = (caller: Ref | null | undefined): Ref | undefined =>
  caller ? { id: caller.id, type: caller.type } : undefined

/** Ce qu'il faut pour suivre une fonction comme une action. */
interface Tracked {
  readonly effect: Effect
  readonly kind: ActionKind
  readonly target?: ((input: never) => Ref | null | undefined) | undefined
  readonly track: Track
}

const invoke = (
  name: string,
  schemas: Schemas,
  run:
    | SlotHandler
    | ((
        input: unknown,
        pending: Pending,
        author?: Ref,
        keep?: (settle: Settle) => void,
        running?: Running,
      ) => unknown),
  { returns, store, writes }: Rows = {},
  tracked?: Tracked,
): Invoke => {
  const perform = async (
    input: unknown,
    { author, check }: Entry,
    running: Running | undefined,
  ) => {
    const taken = writes ? await takeAdded(name, writes, input) : undefined
    const value = await validate(schemas.input, taken ? taken.rest : input, 'INPUT_INVALID', name)
    const pending: Pending = new Map(writes && taken ? [[writes.name, taken.values]] : [])
    if (tracked?.target) {
      running?.aim(Reflect.apply(tracked.target, undefined, [value]))
    }
    await check?.(value)
    let settle: Settle | undefined
    const keep = (kept: Settle) => {
      settle = kept
    }
    let output: unknown
    try {
      output = await validate(
        schemas.output,
        await Reflect.apply(run, undefined, [value, pending, author, keep, running]),
        'OUTPUT_INVALID',
        name,
      )
      // Une commande atomique ne valide ses écritures qu'une fois sa sortie acceptée.
      await settle?.()
    } catch (error) {
      await settle?.({ error })
      throw error
    }
    return returns && store ? await withReturned(name, returns, output, store) : output
  }

  return async (input, entry = {}) => {
    if (!tracked) {
      return await perform(input, entry, entry.running)
    }
    const { effect, kind, track } = tracked
    const { actor, author = actor, id, metadata, origin = 'application' } = entry
    return await track(
      { actor: author, effect, id, kind, metadata, operation: name, origin },
      async (running) => await perform(input, entry, running),
    )
  }
}

const operationsOf = (plugin: Plugin): readonly Operation[] =>
  plugin.contract.pieces.filter(
    (piece): piece is Operation => piece.kind === 'command' || piece.kind === 'query',
  )

const definitionOf = (
  plugin: Plugin,
  operation: Operation,
): {
  readonly access?: AccessRule<never, never> | undefined
  readonly handler: Handler
  readonly http?: HttpRoute<never> | undefined
  readonly target?: ((input: never) => Ref | null | undefined) | undefined
} => {
  const section = operation.kind === 'command' ? plugin.commands : plugin.queries
  const entry = Object.hasOwn(section, operation.name) ? section[operation.name] : undefined
  if (typeof entry?.handler !== 'function') {
    throw new CompositionError(
      'OPERATION_HANDLER_MISSING',
      `${plugin.contract.id}.${operation.name}`,
    )
  }
  return entry
}

const fillSlot = (slot: SlotDefinition, fillers: readonly Filler[], taken: ReadonlySet<string>) => {
  const instances = new Map<string, Readonly<Record<string, Invoke>>>()
  for (const filler of fillers) {
    checkId(filler.id)
    if (instances.has(filler.id)) {
      throw new CompositionError('SLOT_INSTANCE_DUPLICATE', filler.id)
    }
    if (taken.has(filler.id)) {
      throw new CompositionError('PLUGIN_ID_DUPLICATE', filler.id)
    }
    if (filler.plugin !== slot.plugin || filler.slot !== slot.name) {
      throw new CompositionError('SLOT_FILLER_INVALID', filler.id)
    }
    const calls = Object.entries(slot.operations).map(([name, schemas]) => {
      const handler = Object.hasOwn(filler.handlers, name) ? filler.handlers[name] : undefined
      if (!handler) {
        throw new CompositionError('SLOT_FILLER_INVALID', `${filler.id}.${name}`)
      }
      return [name, invoke(`${filler.id}.${name}`, schemas, handler)] as const
    })
    instances.set(filler.id, Object.fromEntries(calls))
  }
  return instances
}

const slotsOf = (plugin: Plugin, taken: Set<string>) => {
  const declared = plugin.contract.pieces.filter((piece) => piece.kind === 'slot')
  for (const name of Object.keys(plugin.slots)) {
    if (!declared.some((slot) => slot.name === name)) {
      throw new CompositionError('SLOT_FILLER_INVALID', `${plugin.contract.id} has no ${name}`)
    }
  }
  return new Map(
    declared.map((slot) => {
      const instances = fillSlot(slot, plugin.slots[slot.name] ?? [], taken)
      for (const id of instances.keys()) {
        taken.add(id)
      }
      return [slot.name, instances] as const
    }),
  )
}

const isProviderSlot = (slot: SlotDefinition): slot is SlotDefinition & ProviderShape =>
  'lends' in slot && 'details' in slot

/** La fiche est lue au démarrage, qui n'attend rien. */
const detailsOf = (slot: ProviderShape, filler: Filler): unknown => {
  const result = slot.details['~standard'].validate(filler.details)
  if (result instanceof Promise) {
    throw new CompositionError('SLOT_DETAILS_INVALID', `${filler.id}: validate synchronously`)
  }
  if (result.issues) {
    const issues = result.issues.map(({ message }) => message).join(', ')
    throw new CompositionError('SLOT_DETAILS_INVALID', `${filler.id}: ${issues}`)
  }
  return result.value
}

type Context = ReturnType<typeof contextFor>

interface ProviderFunction {
  readonly context: (author?: Ref, running?: Running) => unknown
  readonly definition: FillerOperation
  readonly instance: string
  readonly kind: OperationKind
  readonly name: string
}

/** Les fonctions des prestataires d'un plugin, chacune avec ce qu'elle reçoit. */
const providerFunctions = (
  plugin: Plugin,
  context: Context,
  now: Clock,
): readonly ProviderFunction[] =>
  plugin.contract.pieces
    .filter((piece) => piece.kind === 'slot')
    .filter(isProviderSlot)
    .flatMap((slot) =>
      (plugin.slots[slot.name] ?? []).flatMap((filler) => {
        const instance = { details: detailsOf(slot, filler), id: filler.id }
        // Chaque opération prêtée est une transaction entière du propriétaire.
        const lent = Object.entries(slot.lends).map(([name, schemas]) => {
          const handler = plugin.lends[slot.name]?.[name]
          if (!handler) {
            const missing = `${plugin.contract.id}.${slot.name}.${name}`
            throw new CompositionError('OPERATION_HANDLER_MISSING', missing)
          }
          const call = invoke(
            `${plugin.contract.id}.${name}`,
            schemas,
            (
              input: unknown,
              pending: Pending,
              author?: Ref,
              keep?: (settle: Settle) => void,
              running?: Running,
            ) => {
              const scope = context(pending, { author, running }, true)
              keep?.(scope.settle)
              return Reflect.apply(handler, undefined, [scope.command, input, instance])
            },
          )
          return [name, call] as const
        })
        const received = (author?: Ref, running?: Running) =>
          Object.freeze({
            instance: filler.id,
            now,
            owner: Object.fromEntries(
              lent.map(([name, call]) => [
                name,
                (input: unknown) => call(input, { author, running }),
              ]),
            ),
          })
        const provided = (kind: OperationKind, entries: Filler['commands']) =>
          Object.entries(entries).map(([name, definition]) => ({
            context: received,
            definition,
            instance: filler.id,
            kind,
            name,
          }))
        return [...provided('command', filler.commands), ...provided('query', filler.queries)]
      }),
    )

/** Ce qu'un traitement reçoit : uniquement ce que son plugin a déclaré. */
const contextFor = (
  plugin: Plugin,
  calls: ReadonlyMap<string, Invoke>,
  taken: Set<string>,
  store: Store | undefined,
  guard: Guard,
  now: Clock,
  mount: Mount,
  /** Sous cette adresse sont les fichiers publics. */
  filesPath: string,
) => {
  const { id } = plugin.contract
  const repository = resolveRepository(plugin, store)
  const slots = slotsOf(plugin, taken)
  const declared = new Set(
    [...plugin.requires, ...plugin.optional].map((piece) => `${piece.plugin}.${piece.name}`),
  )
  const slot = (wanted: SlotDefinition) => {
    const instances = wanted.plugin === id ? slots.get(wanted.name) : undefined
    if (!instances) {
      throw new CompositionError('DEPENDENCY_UNDECLARED', `${id} uses slot ${wanted.name}`)
    }
    return instances
  }

  /** Un contexte neuf par appel. */
  return (pending: Pending = new Map(), origin: Origin = {}, atomic = false) => {
    const scope = { atomic, now }
    const database = databaseOf(plugin, store, pending, guard, origin, repository, scope)
    const use = (operation: Operation): Invoke | undefined => {
      const name = `${operation.plugin}.${operation.name}`
      if (!declared.has(name)) {
        throw new CompositionError('DEPENDENCY_UNDECLARED', `${id} uses ${name}`)
      }
      const call = calls.get(name)
      if (!call) {
        return
      }
      // Vérifié à l'entrée seulement ; l'auteur suit, c'est la même demande.
      return async (input) => {
        const { author, running } = origin
        // L'autre plugin a sa propre transaction : une annulation ne la déferait pas.
        if (database.isOpen()) {
          throw new DatabaseError('CALL_IN_TRANSACTION', name)
        }
        return await call(input, {
          actor: running?.actor,
          author,
          id: running?.id,
          metadata: running?.metadata,
          origin: 'plugin',
        })
      }
    }
    const query = {
      db: database.db,
      fileUrl: (value: string) =>
        addressOfFile(value, { basePath: filesPath, publicUrl: mount.publicUrl }),
      mount,
      now,
      publicUrl: mount.publicUrl,
      repository: database.repository,
      slot,
      use,
    }
    return {
      command: { ...query, transaction: database.transaction },
      query,
      settle: database.settle,
    }
  }
}

const eventKey = (event: EventDefinition): string => `${event.type}@${event.eventVersion}`

const registerEvents = (plugins: readonly Plugin[]): ReadonlyMap<string, EventDefinition> => {
  const events = new Map<string, EventDefinition>()
  for (const piece of plugins.flatMap((plugin) => plugin.contract.pieces)) {
    if (piece.kind !== 'event') {
      continue
    }
    if (events.has(eventKey(piece))) {
      throw new CompositionError('EVENT_TYPE_DUPLICATE', eventKey(piece))
    }
    events.set(eventKey(piece), piece)
  }
  return events
}

const registerListeners = (
  plugins: readonly Plugin[],
  present: ReadonlyMap<string, Plugin>,
  contexts: ReadonlyMap<string, ReturnType<typeof contextFor>>,
): Registry['listeners'] =>
  plugins.flatMap((plugin) =>
    plugin.on
      .filter((listener) => present.has(listener.event.plugin))
      .map((listener) => ({
        event: eventKey(listener.event),
        handler: (event: CloudEvent) =>
          Reflect.apply(listener.handler, undefined, [
            contexts.get(plugin.contract.id)?.().command,
            event,
          ]),
        plugin: plugin.contract.id,
      })),
  )

/** Sans table, il n'y a pas de transaction à garder. */
const unguarded: Guard = {
  begin: () => Promise.resolve(),
  prepare: () => Promise.resolve(),
  published: () => undefined,
}

interface Runtime {
  readonly ensureCounter: () => Promise<void>
  /** Les curseurs existent avant ce qu'ils auront à lire. */
  readonly ensureCursors: () => Promise<void>
  readonly published: () => void
  readonly turns: Turns
}

const guardOf = (plugin: Plugin, runtime: Runtime): Guard => {
  const { ensureCounter, ensureCursors, published, turns } = runtime
  const { id } = plugin.contract
  return {
    begin: async (tx) => {
      await turns.take(tx, id)
    },
    prepare: async () => {
      await turns.prepare(id)
      if (publishes(plugin)) {
        await ensureCounter()
        await ensureCursors()
      }
    },
    published,
  }
}

/** Ce que chaque plugin écoute : un seul traitement par événement. */
const consumersOf = (
  plugins: readonly Plugin[],
  present: ReadonlyMap<string, Plugin>,
  contexts: ReadonlyMap<string, ReturnType<typeof contextFor>>,
  track: Track,
): readonly Consumer[] =>
  plugins.flatMap((plugin) => {
    const { id } = plugin.contract
    const reactions = new Map<string, Reaction>()
    for (const { effect = 'write', event, handler } of plugin.on) {
      if (!present.has(event.plugin)) {
        continue
      }
      const type = `${event.type}.v${event.eventVersion}`
      if (reactions.has(type)) {
        throw new CompositionError('LISTENER_DUPLICATE', `${id} listens to ${type} twice`)
      }
      reactions.set(type, {
        event,
        run: async (received, listening) => {
          // L'acteur suit jusqu'au journal, pas jusqu'aux événements publiés.
          const { authid, authtype } = received
          const author = authid && authtype ? { id: authid, type: authtype } : undefined
          await track(
            {
              actor: author,
              effect,
              kind: 'listener',
              operation: `${id}.on.${event.name}`,
              origin: 'event',
            },
            async (running) => {
              const scope = contexts.get(id)?.(new Map(), { listening, running })
              await Reflect.apply(handler, undefined, [scope?.command, received])
            },
          )
        },
      })
    }
    return reactions.size > 0 ? [{ id, reactions }] : []
  })

/** Sans écouteur, il n'y a rien à faire. */
const idle: Processor = {
  prepare: () => Promise.resolve(),
  run: () => Promise.resolve({ failed: [], processed: 0 }),
}

/**
 * Après un appel qui a publié, les écouteurs passent. Leur échec est noté chez
 * eux et ne devient jamais celui de l'appel.
 */
const followedBy =
  (call: Invoke, published: () => number, process: () => Promise<unknown>): Invoke =>
  async (input, entry) => {
    const before = published()
    try {
      return await call(input, entry)
    } finally {
      if (published() !== before) {
        await process()
      }
    }
  }

/** La tâche fournie : reprendre les événements qui attendent. */
const EVENTS_TASK: ScheduledTask = Object.freeze({
  cron: '* * * * *',
  name: 'billing.events',
  timeZone: 'UTC',
})

/** Chaque tâche déclarée travaille avec le contexte d'une commande de son plugin. */
const declaredTasks = (
  plugins: readonly Plugin[],
  contexts: ReadonlyMap<string, ReturnType<typeof contextFor>>,
  follow: (call: Invoke) => Invoke,
  track: Track,
): Runnable[] =>
  plugins.flatMap((plugin) => {
    const { id } = plugin.contract
    return Object.entries(plugin.tasks).map(([key, { cron, handler, timeZone = 'UTC' }]) => {
      const call = follow(
        async () =>
          await track(
            { effect: 'write', kind: 'task', operation: `${id}.${key}`, origin: 'task' },
            async (running) => {
              const context = contexts.get(id)?.(new Map(), { running }).command
              return await Reflect.apply(handler, undefined, [context])
            },
          ),
      )
      return { run: () => call(undefined), task: { cron, name: `${id}.${key}`, timeZone } }
    })
  })

export function createBilling<const Plugins extends readonly Plugin[]>(
  options: {
    readonly advanced?: AdvancedOptions | undefined
    /** Qui a le droit. Absente, et `$authorize` jamais appelé : refus. */
    readonly authorize?: AuthorizeOf<Plugins> | undefined
    readonly basePath?: string | undefined
    readonly database?: DatabaseAdapter
    readonly plugins: Plugins
    /** L'adresse publique de votre application, pour les adresses à donner aux services. */
    readonly publicUrl?: string | undefined
    readonly schema?: SchemaOptions | undefined
    readonly trustedOrigins?: readonly string[] | undefined
  } & ([Missing<Plugins>] extends [never] ? unknown : { readonly missingPlugin: Missing<Plugins> }),
): Billing<Plugins>
export function createBilling(
  options: BillingOptions &
    HttpOptions & {
      readonly database?: DatabaseAdapter
      readonly publicUrl?: string | undefined
    },
): object {
  let { authorize } = options
  const filesPath = basePathOf(options)
  let applicationApi: unknown
  const actions: PublishedAction[] = []
  const guard: Guard_ = (operation, context, rule) =>
    admission({
      authorize: () => authorize,
      billing: () => applicationApi,
      context,
      operation,
      rule,
    })
  const byId = indexPlugins(options.plugins)
  const plugins = sortByDependencies(byId)
  const taken = new Set(byId.keys())
  const calls = new Map<string, Invoke>()
  const operations = new Map<string, Operation>()
  const opened: OpenedOperation[] = []
  const receivers: Receiver[] = []
  const rules: {
    readonly context: () => unknown
    readonly rule: AccessRule<never, never> & { readonly action: string }
  }[] = []
  const contexts = new Map<string, ReturnType<typeof contextFor>>()
  checkDocumentable(plugins)
  const clock = options.advanced?.clock
  // Une copie à chaque appel : un plugin qui la modifie ne change rien ailleurs.
  const now: Clock = () => new Date(clock?.() ?? Date.now())
  const track = trackerOf(plugins, (id) => contexts.get(id)?.().command, now)
  const described = describeTables(plugins, options.schema)
  const tables = [...described.values()]
  if (tables.length > 0 && !options.database) {
    throw new CompositionError('DATABASE_MISSING', tables.map(({ name }) => name).join(', '))
  }
  const store =
    tables.length > 0
      ? options.database?.connect(tables, options.advanced?.database ?? {})
      : undefined
  const ensureCounter = store ? counterFor(store) : () => Promise.resolve()
  const turns = store ? turnsOf(store) : undefined
  let publications = 0
  let processor = idle
  const runtime = turns && {
    ensureCounter,
    ensureCursors: async () => await processor.prepare(),
    published: () => {
      publications += 1
    },
    turns,
  }
  const retryDelays = retryDelaysOf(options.advanced?.events?.retryDelays)
  const background = options.advanced?.backgroundTasks?.handler
  const process = async (): Promise<void> => {
    const task = processor.run().catch((error: unknown) => {
      console.error('better-billing: events could not be processed', error)
    })
    if (background) {
      background(task)
      return
    }
    await task
  }

  /** Ouvre une fonction à l'application : registre, accès, suite et HTTP. */
  const open = (
    plugin: Plugin,
    context: Context,
    operation: Operation,
    call: Invoke,
    {
      access,
      context: concerned = () => context().query,
      http,
      instance,
    }: {
      readonly access?: AccessRule<never, never> | undefined
      readonly context?: (() => unknown) | undefined
      readonly http?: HttpRoute<never> | undefined
      readonly instance?: string | undefined
    },
  ): Exposed => {
    const { id } = plugin.contract
    const name = [id, instance, operation.name].filter(Boolean).join('.')
    if (operations.has(name)) {
      throw new CompositionError('OPERATION_NAME_CONFLICT', name)
    }
    operations.set(name, operation)
    const rule = access && { ...access, action: access.action ?? `${id}.${operation.name}` }
    if (rule) {
      const effect = operation.effect ?? (operation.kind === 'command' ? 'write' : 'read')
      actions.push({ action: rule.action, effect, operation: name, title: operation.title })
    }
    const check = guard(name, concerned, rule)
    if (rule) {
      rules.push({ context: concerned, rule })
    }
    // Seul l'appel de l'application fait suivre ; une requête ne publie pas, sauf
    // celle d'un prestataire, qui passe par ce qu'on lui prête.
    const follows = operation.kind === 'command' || instance !== undefined
    const entry = follows ? followedBy(call, () => publications, process) : call
    const api: Exposed = { call: entry, check }
    if (typeof http === 'object' && http.accept) {
      const { accept, addresses = [] } = http
      receivers.push({ accept, addresses, call: api.call, context, plugin })
    } else if (http) {
      opened.push(
        openedOperation(id, operation, api, { access, context: concerned, http, instance }),
      )
    }
    return api
  }

  const exposed = plugins.map((plugin) => {
    const { id } = plugin.contract
    const context = contextFor(
      plugin,
      calls,
      taken,
      store,
      runtime ? guardOf(plugin, runtime) : unguarded,
      now,
      mountOf(plugin, options),
      filesPath,
    )
    contexts.set(id, context)
    const functions = operationsOf(plugin).map((operation): readonly [string, Exposed] => {
      const name = `${id}.${operation.name}`
      const { access, handler, http, target } = definitionOf(plugin, operation)
      const call = invoke(
        name,
        operation,
        (
          input: unknown,
          pending: Pending,
          author?: Ref,
          keep?: (settle: Settle) => void,
          running?: Running,
        ) => {
          const scope = context(pending, { author, running }, operation.atomic === true)
          keep?.(scope.settle)
          return Reflect.apply(handler, undefined, [scope[operation.kind], input])
        },
        {
          returns: operation.returns && described.get(operation.returns),
          store,
          writes: operation.writes && described.get(operation.writes),
        },
        {
          effect: operation.effect ?? (operation.kind === 'command' ? 'write' : 'read'),
          kind: operation.kind,
          target,
          track,
        },
      )
      // `ctx.use` garde l'appel nu.
      calls.set(name, call)
      return [operation.name, open(plugin, context, operation, call, { access, http })]
    })

    const instances = new Map<string, [string, Exposed][]>()
    for (const provided of providerFunctions(plugin, context, now)) {
      const { definition, instance, kind, name } = provided
      if (functions.some(([ownName]) => ownName === instance)) {
        throw new CompositionError('OPERATION_NAME_CONFLICT', `${id}.${instance}`)
      }
      const operation: Operation = {
        description: definition.description,
        effect: definition.effect,
        input: definition.input,
        kind,
        name,
        output: definition.output,
        plugin: id,
        title: definition.title,
        version: plugin.contract.version,
      }
      const call = invoke(
        `${id}.${instance}.${name}`,
        definition,
        (
          input: unknown,
          _pending: Pending,
          author?: Ref,
          _keep?: (settle: Settle) => void,
          running?: Running,
        ) =>
          Reflect.apply(definition.handler, undefined, [provided.context(author, running), input]),
        {},
        {
          effect: definition.effect ?? (kind === 'command' ? 'write' : 'read'),
          kind,
          target: definition.target,
          track,
        },
      )
      const { access, http } = definition
      const api = open(plugin, context, operation, call, {
        access,
        context: () => provided.context(),
        http,
        instance,
      })
      instances.set(instance, [...(instances.get(instance) ?? []), [name, api]])
    }
    return { functions, id, instances }
  })

  const basePath = filesPath
  let finished: Registry
  opened.push(
    ...openedPages(
      plugins,
      guard,
      {
        contextOf: (id) => contexts.get(id)?.().query,
        request: (rest) => ({ basePath, registry: finished, rest }),
        served: (caller, metadata) => servedBy($as(caller, { metadata })),
      },
      track,
    ),
  )
  for (const plugin of plugins) {
    for (const { action } of Object.values(plugin.pages)) {
      if (action !== undefined) {
        rules.push({ context: () => null, rule: { action } })
      }
    }
  }
  const base = prefixOf(basePath, 'basePath')
  const accepting = acceptingOf(receivers, base)
  const prefixes = new Set([basePath, ...accepting.map(({ prefix }) => prefix)])
  const prefixesBy = prefixesByPlugin(receivers, accepting)
  const served = opened.map((operation) => {
    const [plugin = ''] = operation.route.operation.split('.')
    const owner = byId.get(plugin) as Plugin
    const own = operation.route.page ? owner.pagesPath : undefined
    const prefix = own === undefined ? segmentsOf(owner, base) : prefixOf(own, plugin)
    prefixes.add(`/${prefix.join('/')}`)
    prefixesBy.add(plugin, `/${prefix.join('/')}`)
    return { ...operation, route: mountedAt(operation.route, prefix) }
  })
  const mounts = [...prefixes]
    .filter((path) => ![...prefixes].some((other) => path.startsWith(`${other}/`)))
    .sort((a, b) => a.localeCompare(b))

  /** L'API de tous les plugins, chaque opération ouverte comme `enter` le dit. */
  const facade = (enter: (operation: Exposed) => Invoke) => {
    const entered = (functions: readonly (readonly [string, Exposed])[]) =>
      functions.map(([name, operation]) => [name, enter(operation)] as const)
    return Object.fromEntries(
      exposed.map(({ functions, id, instances }) => [
        id,
        Object.freeze(
          Object.fromEntries([
            ...entered(functions),
            ...[...instances].map(
              ([instance, own]) =>
                [instance, Object.freeze(Object.fromEntries(entered(own)))] as const,
            ),
          ]),
        ),
      ]),
    )
  }

  // L'entrée de l'application ne transmet que la valeur : rien ne s'y ajoute.
  const trusted = facade(
    ({ call }) =>
      (input) =>
        call(input),
  )
  if (byId.has('can')) {
    throw new CompositionError('PLUGIN_ID_INVALID', 'can')
  }
  const answer = async (
    caller: Ref | null | undefined,
    { action, input }: Question,
  ): Promise<Answer> => {
    const found = rules.filter(({ rule }) => rule.action === action)
    if (!(found.length > 0 && authorize && isRef(caller))) {
      return 'no'
    }
    const loaders = found.filter(({ rule }) => rule.resource)
    const [loader] = loaders
    let load: (() => unknown) | 'unsure' | undefined
    if (loaders.length > 1) {
      load = 'unsure'
    } else if (loader) {
      load = () =>
        Reflect.apply(loader.rule.resource ?? (() => undefined), undefined, [
          loader.context(),
          input,
        ])
    }
    return await foresee({ action, authorize, billing: applicationApi, caller, input, load })
  }
  const $authorize = (given: Authorize): void => {
    if (authorize) {
      throw new CompositionError('AUTHORIZE_ALREADY_SET', 'authorize is already registered')
    }
    authorize = given
  }
  const $as: Billing<[]>['$as'] = (caller, { metadata } = {}) =>
    Object.freeze({
      ...facade(
        ({ call, check }) =>
          (input) =>
            call(input, {
              author: authorOf(caller),
              check: (value) => check(caller, value),
              metadata,
              origin: 'caller',
            }),
      ),
      can: async (questions: readonly Question[]) =>
        await Promise.all(questions.map(async (question) => await answer(caller, question))),
    }) as ReturnType<Billing<[]>['$as']>

  const consumers = consumersOf(plugins, byId, contexts, track)
  if (store && consumers.length > 0) {
    processor = processorOf(store, consumers, ensureCounter, retryDelays, now)
  }

  const pages = served.flatMap(({ listing, route }): readonly PublishedPage[] => {
    if (listing || (route.served && route.method !== 'GET')) {
      return []
    }
    const [plugin = '', name = ''] = route.operation.split('.')
    const path = `/${route.segments.map(({ text }) => text).join('/')}`
    return [Object.freeze({ name, path, plugin })]
  })
  const routes = served.flatMap(({ listing, route }): readonly PublishedRoute[] => {
    if (!listing) {
      return []
    }
    const path = route.segments.map(({ param, text }) => (param ? `{${text}}` : text)).join('/')
    const { method, operation } = route
    return [Object.freeze({ ...listing, method, operation, path: `/${path}` })]
  })
  const $registry: Registry = Object.freeze({
    contracts: new Map(
      plugins.map(({ contract: { id, pieces, ...about } }) => [id, Object.freeze(about)]),
    ),
    events: registerEvents(plugins),
    listeners: Object.freeze(registerListeners(plugins, byId, contexts)),
    operations,
    plugins: Object.freeze(plugins.map((plugin) => plugin.contract.id)),
    actions: Object.freeze(actions),
    mounts: Object.freeze(mounts),
    prefixes: prefixesBy.all(),
    publicPaths: Object.freeze(publicPathsUnder(filesPath)),
    pages: Object.freeze(pages),
    addresses: Object.freeze(addressesOf(receivers, base)),
    routes: Object.freeze(routes),
    tables: new Map(tables.map((table) => [table.name, table])),
  })

  finished = $registry
  warnMoved(mounts)

  const $processEvents = async () => await processor.run()

  const $handler = httpHandler(served, options, accepting)

  const runnables = declaredTasks(
    plugins,
    contexts,
    (call) => followedBy(call, () => publications, process),
    track,
  )
  if (consumers.length > 0) {
    runnables.push({ run: $processEvents, task: EVENTS_TASK })
  }
  const scheduled = tasksOf(runnables)

  applicationApi = trusted
  return Object.freeze({
    ...trusted,
    ...scheduled,
    $as,
    $authorize,
    $handler,
    $processEvents,
    $registry,
  })
}
