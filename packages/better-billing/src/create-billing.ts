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
import { databaseOf } from './database/access.js'
import { describeTables } from './database/describe.js'
import { DatabaseError } from './database/errors.js'
import type { AdvancedOptions, BillingOptions } from './database/options.js'
import type { DatabaseAdapter, Store, TableDescription } from './database/port.js'
import type { Table } from './database/table.js'
import { CompositionError } from './errors.js'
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

type Api<Pieces> = {
  readonly [X in Extract<Pieces, Operation> as X['name']]: Call<X>
}

export type Billing<Plugins extends readonly Plugin[]> = {
  readonly [P in Plugins[number] as P['contract']['id']]: Api<PiecesOf<P>>
} & { readonly $registry: Registry }

type KeyOf<P> = P extends Plugin ? `${P['contract']['id']}@${P['contract']['version']}` : never

type Missing<Plugins extends readonly Plugin[]> = Exclude<
  NonNullable<Plugins[number]['needs']>,
  KeyOf<Plugins[number]>
>

type Invoke = (input: unknown) => Promise<unknown>

const invoke =
  (name: string, schemas: Schemas, run: SlotHandler | ((input: unknown) => unknown)): Invoke =>
  async (input) => {
    const value = await validate(schemas.input, input, 'INPUT_INVALID', name)
    return await validate(
      schemas.output,
      await Reflect.apply(run, undefined, [value]),
      'OUTPUT_INVALID',
      name,
    )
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
) => {
  const { id } = plugin.contract
  const slots = slotsOf(plugin, taken)
  const tables = new Set<Table>(plugin.tables)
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
  return () => {
    const database = databaseOf(id, tables, store)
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

export function createBilling<const Plugins extends readonly Plugin[]>(
  options: {
    readonly advanced?: AdvancedOptions | undefined
    readonly database?: DatabaseAdapter
    readonly plugins: Plugins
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
  const tables = [...describeTables(plugins).values()]
  if (tables.length > 0 && !options.database) {
    throw new CompositionError('DATABASE_MISSING', tables.map(({ name }) => name).join(', '))
  }
  const store =
    tables.length > 0
      ? options.database?.connect(tables, options.advanced?.database ?? {})
      : undefined

  const api = plugins.map((plugin) => {
    const { id } = plugin.contract
    const context = contextFor(plugin, calls, taken, store)
    contexts.set(id, context)
    const functions = operationsOf(plugin).map((operation) => {
      const name = `${id}.${operation.name}`
      if (operations.has(name)) {
        throw new CompositionError('OPERATION_NAME_CONFLICT', name)
      }
      const handler = handlerOf(plugin, operation)
      const call = invoke(name, operation, (input: unknown) =>
        Reflect.apply(handler, undefined, [context()[operation.kind], input]),
      )
      operations.set(name, operation)
      calls.set(name, call)
      return [operation.name, call] as const
    })
    return [id, Object.freeze(Object.fromEntries(functions))] as const
  })

  const $registry: Registry = Object.freeze({
    events: registerEvents(plugins),
    listeners: Object.freeze(registerListeners(plugins, byId, contexts)),
    operations,
    plugins: Object.freeze(plugins.map((plugin) => plugin.contract.id)),
    tables: new Map(tables.map((table) => [table.name, table])),
  })

  return Object.freeze({ ...Object.fromEntries(api), $registry })
}
