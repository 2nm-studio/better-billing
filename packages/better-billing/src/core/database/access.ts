/** Ce qu'un traitement voit de la base : les tables de son plugin, et elles seules. */
import type { Ref } from '../access.js'
import type { Clock, Publish } from '../events/publish.js'
import { outboxOf } from '../events/publish.js'
import type { Running } from '../hooks.js'
import type { Plugin } from '../plugin.js'
import type { ResolvedRepository } from '../repository.js'
import { repositoryCalls } from '../repository.js'
import { DatabaseError } from './errors.js'
import { filterOf, requiredFilterOf } from './filter.js'
import type { Page, Store, StoredRow, StoreReader, StoreWriter, Values } from './port.js'
import type {
  Change,
  Declared,
  Fields,
  NewRow,
  Row,
  Sortable,
  Table,
  Value,
  Where,
} from './table.js'

export interface DbReader {
  readonly count: <F extends Fields>(
    table: Declared<string, F>,
    where?: NoInfer<Where<F>>,
  ) => Promise<number>
  readonly find: <F extends Fields>(
    table: Declared<string, F>,
    where: NoInfer<Where<F>>,
  ) => Promise<Row<F> | null>
  readonly list: <F extends Fields>(
    table: Declared<string, F>,
    query: NoInfer<ListQuery<F>>,
  ) => Promise<readonly Row<F>[]>
}

export interface DbWriter extends DbReader {
  readonly create: <F extends Fields>(
    table: Table<string, F>,
    values: NoInfer<NewRow<F>>,
  ) => Promise<Row<F>>
  /** Les lignes créées, dans l'ordre reçu. */
  readonly createMany: <F extends Fields>(
    table: Table<string, F>,
    rows: readonly NoInfer<NewRow<F>>[],
  ) => Promise<readonly Row<F>[]>
  readonly deleteMany: <F extends Fields>(
    table: Table<string, F>,
    where: NoInfer<Where<F>>,
  ) => Promise<number>
  readonly updateMany: <F extends Fields>(
    table: Declared<string, F>,
    change: { readonly set: NoInfer<Change<F>>; readonly where: NoInfer<Where<F>> },
  ) => Promise<number>
}

export interface TransactionWriter extends DbWriter {
  /** Enregistre un événement du plugin, avec les données de la transaction. */
  readonly publish: Publish
}

export type Transaction<Repository = unknown> = <Result>(
  run: (tx: TransactionWriter & { readonly repository: Repository }) => Promise<Result>,
) => Promise<Result>

/** Une valeur absente serait ignorée par l'ORM, sans que le plugin le voie. */
const given = (values: Readonly<Record<string, Value | undefined>>): Values =>
  Object.fromEntries(
    Object.entries(values).map(([name, value]) => {
      if (value === undefined) {
        throw new DatabaseError('WHERE_EMPTY', `${name} is undefined`)
      }
      return [name, value] as const
    }),
  )

/** Ce qu'une liste demande : un filtre, un ordre, une page. */
export interface ListQuery<F> {
  readonly limit: number
  /** Les lignes sautées avant la première rendue. */
  readonly offset?: number
  /** Ni un document ni une référence : ils ne s'ordonnent pas. */
  readonly sortBy?: { readonly direction: 'asc' | 'desc'; readonly field: Sortable<F> }
  readonly where?: Where<F>
}

/** Sans ces refus, une limite de 0 serait remplacée par celle de l'adaptateur. */
const checkPage = (table: Declared, { limit, offset = 0, sortBy }: ListQuery<Fields>): Page => {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new DatabaseError('LIMIT_INVALID', `${limit} is not a positive integer`)
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new DatabaseError('OFFSET_INVALID', `${offset} is not a positive integer or zero`)
  }
  if (sortBy && !Object.hasOwn(table.fields, sortBy.field)) {
    throw new DatabaseError('FIELD_UNDECLARED', `${table.name}.${sortBy.field}`)
  }
  const type = sortBy && table.fields[sortBy.field]?.type
  if (type === 'json' || type === 'ref') {
    throw new DatabaseError('OPERATOR_INVALID', `${table.name} sorted by a ${type}`)
  }
  if (sortBy && !['asc', 'desc'].includes(sortBy.direction)) {
    throw new DatabaseError('OPERATOR_INVALID', `${table.name} sorted ${sortBy.direction}`)
  }
  return { offset, sort: sortBy }
}

type Model = (table: Declared) => string

type Loose = Readonly<Record<string, Value | undefined>>

/** Un plugin ne nomme que les champs qu'il a déclarés. */
const declared = (table: Declared, values: Loose): Loose => {
  for (const name of Object.keys(values)) {
    if (!Object.hasOwn(table.fields, name)) {
      throw new DatabaseError('FIELD_UNDECLARED', `${table.name}.${name}`)
    }
  }
  return values
}

/** La ligne réduite aux champs déclarés : les autres ne sont pas à ce plugin. */
const visible = (table: Declared, row: StoredRow): StoredRow =>
  Object.fromEntries(Object.keys(table.fields).map((name) => [name, row[name] ?? null]))

/** Une extension ne crée ni ne supprime la ligne qu'elle complète. */
const owned = (table: Declared): void => {
  if (table.kind === 'extension') {
    throw new DatabaseError('TABLE_NOT_OWNED', `${table.plugin} only extends ${table.name}`)
  }
}

const readerOf = (model: Model, store: () => StoreReader): DbReader => {
  async function find<F extends Fields>(
    table: Declared<string, F>,
    where: Where<F>,
  ): Promise<Row<F> | null>
  async function find(table: Declared, where: object): Promise<StoredRow | null> {
    const row = await store().find(model(table), requiredFilterOf(table, where))
    return row && visible(table, row)
  }

  async function list<F extends Fields>(
    table: Declared<string, F>,
    query: ListQuery<F>,
  ): Promise<readonly Row<F>[]>
  async function list(table: Declared, query: ListQuery<Fields>): Promise<readonly StoredRow[]> {
    const page = checkPage(table, query)
    const where = filterOf(table, query.where ?? {})
    const rows = await store().list(model(table), where, query.limit, page)
    return rows.map((row) => visible(table, row))
  }

  return {
    count: async (table, where) => await store().count(model(table), filterOf(table, where ?? {})),
    find,
    list,
  }
}

/** Les champs ajoutés que cet appel écrit avec la ligne, par table. */
export type Pending = ReadonlyMap<string, Values>

const writerOf = (model: Model, store: StoreWriter, pending: Pending): DbWriter => {
  async function create<F extends Fields>(
    table: Table<string, F>,
    values: NewRow<F>,
  ): Promise<Row<F>>
  async function create(table: Table, values: Values): Promise<StoredRow> {
    owned(table)
    declared(table, values)
    const row = await store.create(model(table), { ...values, ...pending.get(table.name) })
    return visible(table, row)
  }

  async function createMany<F extends Fields>(
    table: Table<string, F>,
    rows: readonly NewRow<F>[],
  ): Promise<readonly Row<F>[]>
  async function createMany(table: Table, rows: readonly Values[]): Promise<readonly StoredRow[]> {
    owned(table)
    // Toutes les lignes sont vérifiées avant la première écriture.
    const added = pending.get(table.name)
    const values = rows.map((row) => {
      declared(table, row)
      return { ...row, ...added }
    })
    if (values.length === 0) {
      return []
    }
    const created = await store.createMany(model(table), values)
    return created.map((row) => visible(table, row))
  }

  return {
    ...readerOf(model, () => store),
    create,
    createMany,
    deleteMany: async (table, where) => {
      owned(table)
      return await store.deleteMany(model(table), requiredFilterOf(table, where, { writing: true }))
    },
    updateMany: async (table, { set, where }) =>
      await store.updateMany(
        model(table),
        requiredFilterOf(table, where, { writing: true }),
        given(declared(table, set)),
      ),
  }
}

/** Ce que le cœur fait autour de la transaction d'un plugin. */
export interface Guard {
  /** En tout premier dans la transaction. */
  readonly begin: (tx: StoreWriter) => Promise<void>
  /** Avant d'ouvrir la transaction. */
  readonly prepare: () => Promise<void>
  /** Après la validation d'une transaction qui a publié. */
  readonly published: () => void
}

/** Ce qui rattache la transaction d'un écouteur à l'événement qu'il traite. */
export interface Listening {
  readonly causationId: string
  /** Marque l'événement comme passé, dans la même transaction. */
  readonly complete: (tx: StoreWriter) => Promise<void>
  /** Vrai dès qu'une transaction de l'écouteur est validée. */
  completed: boolean
}

/** D'où vient un appel : de l'application, de quelqu'un, ou d'un événement. */
export interface Origin {
  readonly author?: Ref | undefined
  readonly listening?: Listening | undefined
  /** L'action à laquelle les hooks sont attachés. */
  readonly running?: Running | undefined
}

interface ScopeOptions {
  /** La commande en cours garde toutes ses écritures jusqu'à sa sortie. */
  readonly atomic?: boolean
  readonly now?: Clock
}

export interface DatabaseScope {
  readonly db: DbReader
  /** Une transaction de cet appel est-elle ouverte ? */
  readonly isOpen: () => boolean
  /** Les fonctions du repository du plugin, lues hors transaction. */
  readonly repository: object
  /** Termine la transaction d'une commande atomique : validée, ou annulée avec `failure`. */
  readonly settle: (failure?: Failure) => Promise<void>
  readonly transaction: Transaction
}

/** Une erreur, quelle qu'elle soit. */
export interface Failure {
  readonly error: unknown
}

/** Ce que reçoit le bloc d'une transaction. */
type Writer = Parameters<Parameters<Transaction>[0]>[0]

/** La transaction qu'une commande atomique garde ouverte. */
interface Held {
  readonly committed: Promise<void>
  readonly decide: (failure?: Failure) => void
  readonly writer: Promise<Writer>
}

/** Un plugin ne nomme que ses propres tables. */
const modelOf = (owner: Plugin): Model => {
  const tables = new Set<Declared>(owner.tables)
  return (table) => {
    if (!tables.has(table)) {
      throw new DatabaseError('TABLE_UNDECLARED', `${owner.contract.id} uses ${table.name}`)
    }
    return table.kind === 'extension' ? table.base.name : table.name
  }
}

/** La transaction d'un autre, vue par le plugin d'un hook : ses tables seulement. */
export const hookWriterOf = (owner: Plugin, tx: StoreWriter): DbWriter =>
  writerOf(modelOf(owner), tx, new Map())

/**
 * La base vue par un appel. L'état est propre à l'appel : deux appels en même
 * temps ne se gênent pas, sans dépendre d'une fonction de Node.
 */
export const databaseOf = (
  owner: Plugin,
  store: Store | undefined,
  pending: Pending,
  guard: Guard,
  { author, listening, running: tracked }: Origin = {},
  resolved?: ResolvedRepository,
  { atomic = false, now = () => new Date() }: ScopeOptions = {},
): DatabaseScope => {
  const plugin = owner.contract.id
  let open = false
  const model = modelOf(owner)
  const present = (): Store => {
    if (!store) {
      throw new DatabaseError('TABLE_UNDECLARED', `${plugin} has no table`)
    }
    return store
  }
  const outside = (): Store => {
    if (open) {
      throw new DatabaseError('DB_IN_TRANSACTION', `${plugin}: use tx inside a transaction`)
    }
    return present()
  }

  const repositoryOn = (reader: () => StoreReader): object =>
    resolved ? repositoryCalls(plugin, resolved, reader) : Object.freeze({})

  /** Une transaction de la base, avec le tour du plugin et ses événements. */
  const commit = async <T>(work: (writer: Writer) => Promise<T>): Promise<T> => {
    const base = present()
    const outbox = outboxOf(owner, now, { author, causationId: listening?.causationId })
    try {
      await guard.prepare()
      let written = 0
      const result = await base.transaction(async (tx) => {
        await guard.begin(tx)
        await listening?.complete(tx)
        const writer = {
          ...writerOf(model, tx, pending),
          publish: outbox.publish,
          repository: repositoryOn(() => tx),
        }
        const value = await work(writer)
        await tracked?.beforeCommit(tx, await outbox.announced())
        written = await outbox.flush(tx)
        return value
      })
      tracked?.committed()
      if (listening) {
        listening.completed = true
      }
      if (written > 0) {
        guard.published()
      }
      return result
    } finally {
      outbox.close()
    }
  }

  let held: Held | undefined
  let running = false
  let doomed: Failure | undefined

  const hold = (): Held => {
    let decide: Held['decide'] = () => undefined
    const decision = new Promise<void>((resolve, reject) => {
      decide = (failure) => (failure ? reject(failure.error) : resolve())
    })
    let ready: (writer: Writer) => void = () => undefined
    let refuse: (error: unknown) => void = () => undefined
    const writer = new Promise<Writer>((resolve, reject) => {
      ready = resolve
      refuse = reject
    })
    const committed = commit(async (opened) => {
      ready(opened)
      await decision
    })
    // Si la base refuse d'ouvrir, l'appel qui attend le premier accès le sait.
    committed.catch(refuse)
    return { committed, decide, writer }
  }

  const atomicTransaction: Transaction = async (run) => {
    if (running) {
      throw new DatabaseError('TRANSACTION_OPEN', `${plugin}: one transaction at a time`)
    }
    running = true
    open = true
    held ??= hold()
    try {
      return await run(await held.writer)
    } catch (error) {
      // Un bloc en échec condamne toute la commande, même si elle rattrape l'erreur.
      doomed ??= { error }
      throw error
    } finally {
      running = false
    }
  }

  const settle = async (failure?: Failure): Promise<void> => {
    const current = held
    if (!current) {
      return
    }
    held = undefined
    open = false
    const reason = failure ?? doomed
    current.decide(reason)
    try {
      await current.committed
    } catch (error) {
      // `failure` est déjà entre les mains de l'appelant.
      if (!failure) {
        throw error
      }
    }
  }

  const transaction: Transaction = async (run) => {
    if (open) {
      throw new DatabaseError('TRANSACTION_OPEN', `${plugin}: one transaction at a time`)
    }
    if (listening?.completed) {
      throw new DatabaseError(
        'LISTENER_TRANSACTION_REPEATED',
        `${plugin}: one transaction per event`,
      )
    }
    open = true
    try {
      return await commit(run)
    } finally {
      open = false
    }
  }

  return {
    db: readerOf(model, outside),
    repository: repositoryOn(outside),
    isOpen: () => open,
    settle,
    transaction: atomic ? atomicTransaction : transaction,
  }
}
