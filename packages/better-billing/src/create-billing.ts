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
import type { Guard, Listening, Pending } from './database/access.js'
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
import { processorOf } from './events/process.js'
import { counterFor } from './events/publish.js'
import { publishes } from './events/tables.js'
import type { Call, Handler, Plugin } from './plugin.js'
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

export type Billing<Plugins extends readonly Plugin[]> = {
  readonly [P in Plugins[number] as P['contract']['id']]: Api<PiecesOf<P>, AdditionsOf<Plugins>>
} & {
  /** Fait lire à chaque plugin les événements qui l'attendent. */
  readonly $processEvents: () => Promise<ProcessReport>
  readonly $registry: Registry
}

type KeyOf<P> = P extends Plugin ? `${P['contract']['id']}@${P['contract']['version']}` : never

type Missing<Plugins extends readonly Plugin[]> = Exclude<
  NonNullable<Plugins[number]['needs']>,
  KeyOf<Plugins[number]>
>

type Invoke = (input: unknown) => Promise<unknown>

/** La table qu'une opération remplit, et celle qu'elle rend. */
interface Rows {
  readonly returns?: TableDescription | undefined
  readonly store?: Store | undefined
  readonly writes?: TableDescription | undefined
}

const invoke =
  (
    name: string,
    schemas: Schemas,
    run: SlotHandler | ((input: unknown, pending: Pending) => unknown),
    { returns, store, writes }: Rows = {},
  ): Invoke =>
  async (input) => {
    const taken = writes ? takeAdded(name, writes, input) : undefined
    const value = await validate(schemas.input, taken ? taken.rest : input, 'INPUT_INVALID', name)
    const pending: Pending = new Map(writes && taken ? [[writes.name, taken.values]] : [])
    const output = await validate(
      schemas.output,
      await Reflect.apply(run, undefined, [value, pending]),
      'OUTPUT_INVALID',
      name,
    )
    return returns && store ? await withReturned(name, returns, output, store) : output
  }

const operationsOf = (plugin: Plugin): readonly Operation[] =>
  plugin.contract.pieces.filter(
    (piece): piece is Operation => piece.kind === 'command' || piece.kind === 'query',
  )

const handlerOf = (plugin: Plugin, operation: Operation): Handler => {
  const section = operation.kind === 'command' ? plugin.commands : plugin.queries
  const entry = Object.hasOwn(section, operation.name) ? section[operation.name] : undefined
  if (typeof entry?.handler !== 'function') {
    throw new CompositionError(
      'OPERATION_HANDLER_MISSING',
      `${plugin.contract.id}.${operation.name}`,
    )
  }
  return entry.handler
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
) => {
  const { id } = plugin.contract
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
  return (pending: Pending = new Map(), listening?: Listening) => {
    const database = databaseOf(plugin, store, pending, guard, listening)
    const use = (operation: Operation): Invoke | undefined => {
      const name = `${operation.plugin}.${operation.name}`
      if (!declared.has(name)) {
        throw new CompositionError('DEPENDENCY_UNDECLARED', `${id} uses ${name}`)
      }
      const call = calls.get(name)
      if (!call) {
        return
      }
      return async (input) => {
        // L'autre plugin a sa propre transaction : une annulation ne la déferait pas.
        if (database.isOpen()) {
          throw new DatabaseError('CALL_IN_TRANSACTION', name)
        }
        return await call(input)
      }
    }
    const query = { db: database.db, slot, use }
    return { command: { ...query, transaction: database.transaction }, query }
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
          const context = contexts.get(id)?.(new Map(), listening).command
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
  async (input) => {
    const before = published()
    try {
      return await call(input)
    } finally {
      if (published() !== before) {
        await process()
      }
    }
  }

export function createBilling<const Plugins extends readonly Plugin[]>(
  options: {
    readonly advanced?: AdvancedOptions | undefined
    readonly database?: DatabaseAdapter
    readonly plugins: Plugins
    readonly schema?: SchemaOptions | undefined
  } & ([Missing<Plugins>] extends [never] ? unknown : { readonly missingPlugin: Missing<Plugins> }),
): Billing<Plugins>
export function createBilling(
  options: BillingOptions & { readonly database?: DatabaseAdapter },
): object {
  const byId = indexPlugins(options.plugins)
  const plugins = sortByDependencies(byId)
  const taken = new Set(byId.keys())
  const calls = new Map<string, Invoke>()
  const operations = new Map<string, Operation>()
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

  const api = plugins.map((plugin) => {
    const { id } = plugin.contract
    const context = contextFor(
      plugin,
      calls,
      taken,
      store,
      runtime ? guardOf(plugin, runtime) : unguarded,
    )
    contexts.set(id, context)
    const functions = operationsOf(plugin).map((operation) => {
      const name = `${id}.${operation.name}`
      if (operations.has(name)) {
        throw new CompositionError('OPERATION_NAME_CONFLICT', name)
      }
      const handler = handlerOf(plugin, operation)
      const call = invoke(
        name,
        operation,
        (input: unknown, pending: Pending) =>
          Reflect.apply(handler, undefined, [context(pending)[operation.kind], input]),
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
      return [
        operation.name,
        operation.kind === 'command' ? followedBy(call, () => publications, process) : call,
      ] as const
    })
    return [id, Object.freeze(Object.fromEntries(functions))] as const
  })

  const consumers = consumersOf(plugins, byId, contexts)
  if (store && consumers.length > 0) {
    processor = processorOf(store, consumers, ensureCounter)
  }

  const $registry: Registry = Object.freeze({
    events: registerEvents(plugins),
    listeners: Object.freeze(registerListeners(plugins, byId, contexts)),
    operations,
    plugins: Object.freeze(plugins.map((plugin) => plugin.contract.id)),
    tables: new Map(tables.map((table) => [table.name, table])),
  })

  const $processEvents = async () => await processor.run()

  return Object.freeze({ ...Object.fromEntries(api), $processEvents, $registry })
}
