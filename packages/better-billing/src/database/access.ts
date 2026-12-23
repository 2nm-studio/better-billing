/** Ce qu'un traitement voit de la base : les tables de son plugin, et elles seules. */
import { DatabaseError } from './errors.js'
import type { Store, StoredRow, StoreReader, StoreWriter, Values } from './port.js'
import type { Change, Fields, NewRow, Row, Table, Value, Where } from './table.js'

export interface DbReader {
  readonly count: <F extends Fields>(
    table: Table<string, F>,
    where?: NoInfer<Where<F>>,
  ) => Promise<number>
  readonly find: <F extends Fields>(
    table: Table<string, F>,
    where: NoInfer<Where<F>>,
  ) => Promise<Row<F> | null>
  readonly list: <F extends Fields>(
    table: Table<string, F>,
    query: { readonly limit: number; readonly where?: NoInfer<Where<F>> },
  ) => Promise<readonly Row<F>[]>
}

export interface DbWriter extends DbReader {
  readonly create: <F extends Fields>(
    table: Table<string, F>,
    values: NoInfer<NewRow<F>>,
  ) => Promise<Row<F>>
  readonly deleteMany: <F extends Fields>(
    table: Table<string, F>,
    where: NoInfer<Where<F>>,
  ) => Promise<number>
  readonly updateMany: <F extends Fields>(
    table: Table<string, F>,
    change: { readonly set: NoInfer<Change<F>>; readonly where: NoInfer<Where<F>> },
  ) => Promise<number>
}

export type Transaction = <Result>(run: (tx: DbWriter) => Promise<Result>) => Promise<Result>

/** Une condition sans valeur serait ignorée, et toucherait d'autres lignes. */
const conditions = (where: Readonly<Record<string, Value | undefined>>): Values => {
  const entries = Object.entries(where).map(([name, value]) => {
    if (value === undefined) {
      throw new DatabaseError('WHERE_EMPTY', `${name} is undefined`)
    }
    return [name, value] as const
  })
  return Object.fromEntries(entries)
}

const required = (where: Readonly<Record<string, Value | undefined>>): Values => {
  const values = conditions(where)
  if (Object.keys(values).length === 0) {
    throw new DatabaseError('WHERE_EMPTY', 'a condition is required')
  }
  return values
}

type Model = (table: Table) => string

type Loose = Readonly<Record<string, Value | undefined>>

const readerOf = (model: Model, store: () => StoreReader): DbReader => {
  async function find<F extends Fields>(
    table: Table<string, F>,
    where: Where<F>,
  ): Promise<Row<F> | null>
  async function find(table: Table, where: Loose): Promise<StoredRow | null> {
    return await store().find(model(table), required(where))
  }

  async function list<F extends Fields>(
    table: Table<string, F>,
    query: { readonly limit: number; readonly where?: Where<F> },
  ): Promise<readonly Row<F>[]>
  async function list(
    table: Table,
    query: { readonly limit: number; readonly where?: Loose },
  ): Promise<readonly StoredRow[]> {
    // Sans ce refus, une limite de 0 serait remplacée par celle de l'adaptateur.
    if (!Number.isInteger(query.limit) || query.limit < 1) {
      throw new DatabaseError('LIMIT_INVALID', `${query.limit} is not a positive integer`)
    }
    return await store().list(model(table), conditions(query.where ?? {}), query.limit)
  }

  return {
    count: async (table, where) => await store().count(model(table), conditions(where ?? {})),
    find,
    list,
  }
}

const writerOf = (model: Model, store: StoreWriter): DbWriter => {
  async function create<F extends Fields>(
    table: Table<string, F>,
    values: NewRow<F>,
  ): Promise<Row<F>>
  async function create(table: Table, values: Values): Promise<StoredRow> {
    return await store.create(model(table), values)
  }

  return {
    ...readerOf(model, () => store),
    create,
    deleteMany: async (table, where) => await store.deleteMany(model(table), required(where)),
    updateMany: async (table, { set, where }) =>
      await store.updateMany(model(table), required(where), conditions(set)),
  }
}

export interface DatabaseScope {
  readonly db: DbReader
  /** Une transaction de cet appel est-elle ouverte ? */
  readonly isOpen: () => boolean
  readonly transaction: Transaction
}

/**
 * La base vue par un appel. L'état est propre à l'appel : deux appels en même
 * temps ne se gênent pas, sans dépendre d'une fonction de Node.
 */
export const databaseOf = (
  plugin: string,
  tables: ReadonlySet<Table>,
  store: Store | undefined,
): DatabaseScope => {
  let open = false
  const model: Model = (table) => {
    if (!tables.has(table)) {
      throw new DatabaseError('TABLE_UNDECLARED', `${plugin} uses ${table.name}`)
    }
    return table.name
  }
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

  return {
    db: readerOf(model, outside),
    isOpen: () => open,
    transaction: async (run) => {
      if (open) {
        throw new DatabaseError('TRANSACTION_OPEN', `${plugin}: one transaction at a time`)
      }
      const base = present()
      open = true
      try {
        return await base.transaction(async (tx) => await run(writerOf(model, tx)))
      } finally {
        open = false
      }
    },
  }
}
