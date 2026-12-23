/** Écrit et lit avec le client Prisma. */
import { DatabaseError } from '../database/errors.js'
import type { StoredRow, Values } from '../database/port.js'
import type { Driver } from './store.js'
import { oneByOne } from './store.js'

interface Filter {
  readonly where: object
}

interface Model {
  readonly count: (query: Filter) => Promise<number>
  readonly create: (query: { readonly data: Values }) => Promise<StoredRow>
  /** Absent de MySQL. */
  readonly createManyAndReturn: (query: {
    readonly data: readonly Values[]
  }) => Promise<StoredRow[]>
  readonly deleteMany: (query: Filter) => Promise<{ readonly count: number }>
  readonly findFirst: (query: Filter) => Promise<StoredRow | null>
  readonly findMany: (query: Filter & { readonly take: number }) => Promise<StoredRow[]>
  readonly updateMany: (
    query: Filter & { readonly data: object },
  ) => Promise<{ readonly count: number }>
}

export interface Client {
  readonly $transaction: <Result>(run: (tx: object) => Promise<Result>) => Promise<Result>
}

export const isClient = (value: object): value is Client =>
  typeof Reflect.get(value, '$transaction') === 'function'

/** Le client expose le modèle `Transaction` sous `transaction`. */
export const clientName = (model: string): string => model.charAt(0).toLowerCase() + model.slice(1)

const isModel = (value: unknown): value is Model =>
  typeof value === 'object' && value !== null && 'findFirst' in value

/** `client` est le client, ou celui d'une transaction ouverte. */
export const prismaDriver = (
  client: object,
  root: Client,
  provider: 'mysql' | 'postgresql' | 'sqlite',
): Driver => {
  const modelOf = (name: string): Model => {
    const model: unknown = Reflect.get(client, clientName(name))
    if (!isModel(model)) {
      throw new DatabaseError('TABLE_UNDECLARED', `the Prisma client has no model ${name}`)
    }
    return model
  }

  return {
    context: () => ({ db: client }),
    count: async (name, where) => await modelOf(name).count({ where }),
    create: async (name, values) => await modelOf(name).create({ data: values }),
    createMany: async (name, rows) => {
      const model = modelOf(name)
      return provider === 'mysql'
        ? await oneByOne(rows, async (data) => await model.create({ data }))
        : await model.createManyAndReturn({ data: rows })
    },
    deleteMany: async (name, where) => {
      const { count } = await modelOf(name).deleteMany({ where })
      return count
    },
    find: async (name, where) => await modelOf(name).findFirst({ where }),
    increment: async (name, where, column, by) => {
      const model = modelOf(name)
      const target = await model.findFirst({ where })
      if (!target) {
        return null
      }
      const one = { id: target.id }
      // La condition est répétée : elle est revérifiée après avoir attendu la ligne.
      const { count } = await model.updateMany({
        data: { [column]: { increment: by } },
        where: { AND: [where, one] },
      })
      return count === 0 ? null : await model.findFirst({ where: one })
    },
    list: async (name, where, limit) => await modelOf(name).findMany({ take: limit, where }),
    makesUuid: provider === 'postgresql',
    orm: 'prisma',
    transaction: async (run) =>
      await root.$transaction(async (tx) => await run(prismaDriver(tx, root, provider))),
    updateMany: async (name, where, set) => {
      const { count } = await modelOf(name).updateMany({ data: set, where })
      return count
    },
  }
}
