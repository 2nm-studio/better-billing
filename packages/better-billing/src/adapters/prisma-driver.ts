/** Écrit et lit avec le client Prisma. */
import { DbNull } from '@prisma/client/runtime/client'
import { DatabaseError } from '../core/database/errors.js'
import type { StoredRow } from '../core/database/port.js'
import type { Clause, Driver, Native } from './store.js'
import { literal, oneByOne } from './store.js'

interface Filter {
  readonly where: object
}

interface Model {
  readonly count: (query: Filter) => Promise<number>
  readonly create: (query: { readonly data: Native }) => Promise<StoredRow>
  /** Absent de MySQL. */
  readonly createManyAndReturn: (query: {
    readonly data: readonly Native[]
  }) => Promise<StoredRow[]>
  readonly deleteMany: (query: Filter) => Promise<{ readonly count: number }>
  readonly findFirst: (query: Filter) => Promise<StoredRow | null>
  readonly findMany: (
    query: Filter & {
      readonly orderBy: readonly object[]
      readonly skip: number
      readonly take: number
    },
  ) => Promise<StoredRow[]>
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

const NAMES = {
  contains: 'contains',
  ends_with: 'endsWith',
  eq: 'equals',
  gt: 'gt',
  gte: 'gte',
  in: 'in',
  lt: 'lt',
  lte: 'lte',
  ne: 'not',
  not_in: 'notIn',
  starts_with: 'startsWith',
} as const

/**
 * Prisma passe par `like` pour chercher un texte, sans échapper `%` ni `_` : c'est
 * à faire ici. Sur PostgreSQL, `equals` et `not` sans les majuscules aussi ; MySQL
 * les compare tels quels, comme `in` et `notIn`.
 */
const PATTERN_ALWAYS = new Set(['contains', 'ends_with', 'starts_with'])
const PATTERN_INSENSITIVE = new Set(['eq', 'ne'])

/** La valeur telle que Prisma doit la recevoir. */
const operandOf = (
  { insensitive, operator, value }: Exclude<Clause, { readonly any: unknown }>,
  provider: 'mysql' | 'postgresql' | 'sqlite',
): unknown => {
  const pattern =
    PATTERN_ALWAYS.has(operator) ||
    (insensitive && provider === 'postgresql' && PATTERN_INSENSITIVE.has(operator))
  // SQLite n'a pas de caractère d'échappement sans qu'on le lui dise.
  if (!pattern || provider === 'sqlite') {
    return value
  }
  return typeof value === 'string' ? literal(value) : value
}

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

  const filterOf = (clauses: readonly Clause[]): object => ({
    AND: clauses.map((clause) => {
      if ('any' in clause) {
        return { OR: clause.any.map(filterOf) }
      }
      const { column, insensitive, operator } = clause
      // MySQL compare sans les majuscules par son classement, et refuse `mode`.
      const mode = insensitive && provider === 'postgresql' ? { mode: 'insensitive' } : {}
      return { [column]: { [NAMES[operator]]: operandOf(clause, provider), ...mode } }
    }),
  })

  return {
    // Le client Prisma nomme lui-même ses champs : on donne les noms, pas des objets.
    context: (wanted) => ({
      columns: Object.fromEntries(
        Object.entries(wanted).map(([alias, { columns }]) => [alias, columns]),
      ),
      db: client,
      models: Object.fromEntries(
        Object.entries(wanted).map(([alias, { model }]) => [alias, clientName(model)]),
      ),
    }),
    count: async (name, where) => await modelOf(name).count({ where: filterOf(where) }),
    create: async (name, values) => await modelOf(name).create({ data: values }),
    createMany: async (name, rows) => {
      const model = modelOf(name)
      return provider === 'mysql'
        ? await oneByOne(rows, async (data) => await model.create({ data }))
        : await model.createManyAndReturn({ data: rows })
    },
    deleteMany: async (name, where) => {
      const { count } = await modelOf(name).deleteMany({ where: filterOf(where) })
      return count
    },
    find: async (name, where) => await modelOf(name).findFirst({ where: filterOf(where) }),
    increment: async (name, where, column, by) => {
      const model = modelOf(name)
      if (provider === 'mysql') {
        // Sur MySQL, la première lecture ordinaire fige ce que la transaction verra.
        // Une écriture d'abord fait attendre son tour avant d'avoir rien lu.
        await model.updateMany({ data: { [column]: { increment: 0 } }, where: filterOf(where) })
      }
      const target = await model.findFirst({ where: filterOf(where) })
      if (!target) {
        return null
      }
      const one = { id: target.id }
      // La condition est répétée : elle est revérifiée après avoir attendu la ligne.
      const { count } = await model.updateMany({
        data: { [column]: { increment: by } },
        where: { AND: [filterOf(where), one] },
      })
      return count === 0 ? null : await model.findFirst({ where: one })
    },
    list: async (name, where, { limit, offset, order }) =>
      await modelOf(name).findMany({
        orderBy: order.map(({ column, direction, nullable }) => ({
          [column]: nullable ? { nulls: 'last', sort: direction } : direction,
        })),
        skip: offset,
        take: limit,
        where: filterOf(where),
      }),
    makesUuid: provider === 'postgresql',
    native: (_model, _column, type, value) => {
      // Sans cela, Prisma écrirait le texte JSON `null`, et non une colonne vide.
      if (type === 'json' && value === null) {
        return DbNull
      }
      // Prisma refuse un jour sans son heure.
      return type === 'date' && typeof value === 'string'
        ? new Date(`${value}T00:00:00.000Z`)
        : value
    },
    orm: 'prisma',
    transaction: async (run) =>
      await root.$transaction(async (tx) => await run(prismaDriver(tx, root, provider))),
    updateMany: async (name, where, set) => {
      const { count } = await modelOf(name).updateMany({ data: set, where: filterOf(where) })
      return count
    },
  }
}
