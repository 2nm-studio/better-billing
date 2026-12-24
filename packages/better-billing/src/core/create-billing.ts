import type { AccessRule, Authorize, Ref } from './access.js'
import { admission } from './access.js'
import { checkId, indexPlugins, sortByDependencies } from './checks.js'
import type { CloudEvent } from './cloud-event.js'
import type {
  EventDefinition,
  Filler,
  Operation,
  Schemas,
  SlotDefinition,
  SlotHandler,
} from './contract.js'
import type { DatabaseScope, Guard, Origin, Pending } from './database/access.js'
import { databaseOf } from './database/access.js'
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
import type { HttpHandler, HttpOptions, OpenedOperation } from './http/handler.js'
import { httpHandler } from './http/handler.js'
import type { HttpRoute } from './http/routes.js'
import { routeOf } from './http/routes.js'
import type { Call, Handler, Plugin } from './plugin.js'
import { resolveRepository } from './repository.js'
import { validate } from './validation.js'

export interface Registry {
  readonly events: ReadonlyMap<string, EventDefinition>
  readonly listeners: readonly {
    readonly event: string
    /** Reçoit l'événement ; le contexte de son plugin est déjà fourni. */
    readonly handler: (event: CloudEvent) => unknown
    readonly plugin: string
  }[]
  readonly operations: ReadonlyMap<string, Operation>
  /** Identifiants dans l'ordre de démarrage : dépendances d'abord. */
  readonly plugins: readonly string[]
  /** Les tables par nom logique, avec les noms du schéma ORM. */
  readonly tables: ReadonlyMap<string, TableDescription>
}

type PiecesOf<P> = P extends Plugin<string, number, infer Pieces> ? Pieces : never

type Api<Pieces, Added> = {
  readonly [X in Extract<Pieces, Operation> as X['name']]: Call<X, Added>
}

/** Ce que tous les plugins composés ajoutent aux tables. */
type AdditionsOf<Plugins extends readonly Plugin[]> = NonNullable<Plugins[number]['additions']>

type Apis<Plugins extends readonly Plugin[]> = {
  readonly [P in Plugins[number] as P['contract']['id']]: Api<PiecesOf<P>, AdditionsOf<Plugins>>
}

export type Billing<Plugins extends readonly Plugin[]> = Apis<Plugins> & {
  /** Les mêmes appels, au nom de quelqu'un : la règle d'accès est vérifiée. */
  readonly $as: (caller: Ref | null | undefined) => Apis<Plugins>
  /** Répond à une requête web, au nom de l'appelant donné. */
  readonly $handler: HttpHandler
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
  readonly author?: Ref | undefined
  /** Vérifie l'accès, une fois l'entrée validée. */
  readonly check?: ((value: unknown) => Promise<void>) | undefined
}

type Invoke = (input: unknown, entry?: Entry) => Promise<unknown>

/** Une opération, avec la vérification de son accès. */
interface Exposed {
  readonly call: Invoke
  readonly check: (caller: Ref | null | undefined, input: unknown) => Promise<void>
}

/** La fonction ouverte par HTTP : la même entrée que `$as`. */
const openedOperation = (
  plugin: string,
  operation: Operation,
  { call, check }: Exposed,
  { access, http }: { readonly access?: unknown; readonly http: HttpRoute },
): OpenedOperation => {
  if (!access) {
    throw new CompositionError('HTTP_ACCESS_MISSING', `${plugin}.${operation.name}`)
  }
  return {
    route: routeOf(plugin, operation, http),
    run: (input, caller, accepted) =>
      call(input, {
        author: authorOf(caller),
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

const invoke =
  (
    name: string,
    schemas: Schemas,
    run:
      | SlotHandler
      | ((
          input: unknown,
          pending: Pending,
          author?: Ref,
          keep?: (settle: Settle) => void,
        ) => unknown),
    { returns, store, writes }: Rows = {},
  ): Invoke =>
  async (input, { author, check } = {}) => {
    const taken = writes ? await takeAdded(name, writes, input) : undefined
    const value = await validate(schemas.input, taken ? taken.rest : input, 'INPUT_INVALID', name)
    const pending: Pending = new Map(writes && taken ? [[writes.name, taken.values]] : [])
    await check?.(value)
    let settle: Settle | undefined
    const keep = (kept: Settle) => {
      settle = kept
    }
    let output: unknown
    try {
      output = await validate(
        schemas.output,
        await Reflect.apply(run, undefined, [value, pending, author, keep]),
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
  readonly http?: HttpRoute | undefined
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
    const calls = Object.entries(slot.operations).map(([name, schemas]) => {
      const handler = Object.hasOwn(filler.handlers, name) ? filler.handlers[name] : undefined
      if (filler.plugin !== slot.plugin || filler.slot !== slot.name || !handler) {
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

/** Ce qu'un traitement reçoit : uniquement ce que son plugin a déclaré. */
const contextFor = (
  plugin: Plugin,
  calls: ReadonlyMap<string, Invoke>,
  taken: Set<string>,
  store: Store | undefined,
  guard: Guard,
  now: Clock,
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
        // L'autre plugin a sa propre transaction : une annulation ne la déferait pas.
        if (database.isOpen()) {
          throw new DatabaseError('CALL_IN_TRANSACTION', name)
        }
        return await call(input, { author: origin.author })
      }
    }
    const query = { db: database.db, now, repository: database.repository, slot, use }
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
): readonly Consumer[] =>
  plugins.flatMap((plugin) => {
    const { id } = plugin.contract
    const reactions = new Map<string, Reaction>()
    for (const { event, handler } of plugin.on) {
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
          const context = contexts.get(id)?.(new Map(), { listening }).command
          await Reflect.apply(handler, undefined, [context, received])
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

export function createBilling<const Plugins extends readonly Plugin[]>(
  options: {
    readonly advanced?: AdvancedOptions | undefined
    readonly authorize?: Authorize | undefined
    readonly basePath?: string | undefined
    readonly database?: DatabaseAdapter
    readonly plugins: Plugins
    readonly schema?: SchemaOptions | undefined
    readonly trustedOrigins?: readonly string[] | undefined
  } & ([Missing<Plugins>] extends [never] ? unknown : { readonly missingPlugin: Missing<Plugins> }),
): Billing<Plugins>
export function createBilling(
  options: BillingOptions & HttpOptions & { readonly database?: DatabaseAdapter },
): object {
  const { authorize } = options
  const byId = indexPlugins(options.plugins)
  const plugins = sortByDependencies(byId)
  const taken = new Set(byId.keys())
  const calls = new Map<string, Invoke>()
  const operations = new Map<string, Operation>()
  const opened: OpenedOperation[] = []
  const contexts = new Map<string, ReturnType<typeof contextFor>>()
  checkDocumentable(plugins)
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
  const clock = options.advanced?.clock
  // Une copie à chaque appel : un plugin qui la modifie ne change rien ailleurs.
  const now: Clock = () => new Date(clock?.() ?? Date.now())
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

  const exposed = plugins.map((plugin) => {
    const { id } = plugin.contract
    const context = contextFor(
      plugin,
      calls,
      taken,
      store,
      runtime ? guardOf(plugin, runtime) : unguarded,
      now,
    )
    contexts.set(id, context)
    const functions = operationsOf(plugin).map((operation): readonly [string, Exposed] => {
      const name = `${id}.${operation.name}`
      if (operations.has(name)) {
        throw new CompositionError('OPERATION_NAME_CONFLICT', name)
      }
      const { access, handler, http } = definitionOf(plugin, operation)
      const call = invoke(
        name,
        operation,
        (input: unknown, pending: Pending, author?: Ref, keep?: (settle: Settle) => void) => {
          const scope = context(pending, { author }, operation.atomic === true)
          keep?.(scope.settle)
          return Reflect.apply(handler, undefined, [scope[operation.kind], input])
        },
        {
          returns: operation.returns && described.get(operation.returns),
          store,
          writes: operation.writes && described.get(operation.writes),
        },
      )
      operations.set(name, operation)
      calls.set(name, call)
      // `ctx.use` garde l'appel nu : seul celui de l'application fait suivre.
      // Seule une commande publie ; une requête ne fait rien suivre.
      const check = admission({
        authorize,
        context: () => context().query,
        operation: name,
        rule: access,
      })
      const entry =
        operation.kind === 'command' ? followedBy(call, () => publications, process) : call
      const api: Exposed = { call: entry, check }
      if (http) {
        opened.push(openedOperation(id, operation, api, { access, http }))
      }
      return [operation.name, api]
    })
    return [id, functions] as const
  })

  /** L'API de tous les plugins, chaque opération ouverte comme `enter` le dit. */
  const facade = (enter: (operation: Exposed) => Invoke) =>
    Object.fromEntries(
      exposed.map(([id, functions]) => [
        id,
        Object.freeze(
          Object.fromEntries(functions.map(([name, operation]) => [name, enter(operation)])),
        ),
      ]),
    )

  // L'entrée de l'application ne transmet que la valeur : rien ne s'y ajoute.
  const trusted = facade(
    ({ call }) =>
      (input) =>
        call(input),
  )
  const $as = (caller: Ref | null | undefined) =>
    Object.freeze(
      facade(
        ({ call, check }) =>
          (input) =>
            call(input, { author: authorOf(caller), check: (value) => check(caller, value) }),
      ),
    )

  const consumers = consumersOf(plugins, byId, contexts)
  if (store && consumers.length > 0) {
    processor = processorOf(store, consumers, ensureCounter, retryDelays, now)
  }

  const $registry: Registry = Object.freeze({
    events: registerEvents(plugins),
    listeners: Object.freeze(registerListeners(plugins, byId, contexts)),
    operations,
    plugins: Object.freeze(plugins.map((plugin) => plugin.contract.id)),
    tables: new Map(tables.map((table) => [table.name, table])),
  })

  const $processEvents = async () => await processor.run()

  const $handler = httpHandler(opened, options)

  return Object.freeze({ ...trusted, $as, $handler, $processEvents, $registry })
}
