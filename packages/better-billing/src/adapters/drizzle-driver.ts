/**
 * Écrit et lit avec Drizzle. Les trois dialectes ne diffèrent que sur une
 * chose : MySQL ne rend pas les lignes qu'une écriture touche.
 */
import type { Column, SQL, SQLWrapper, Table } from 'drizzle-orm'
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from 'drizzle-orm'
import { DatabaseError } from '../core/database/errors.js'
import type { StoredRow } from '../core/database/port.js'
import type { Clause, Driver, Native } from './store.js'
import { literal, oneByOne } from './store.js'

/** Ce que ce pilote demande à Drizzle, commun à ses trois dialectes. */
interface Query extends PromiseLike<StoredRow[]>, SQLWrapper {
  readonly for: (strength: 'update') => PromiseLike<StoredRow[]>
  readonly limit: (limit: number) => Query
  readonly offset: (offset: number) => Query
  readonly orderBy: (...order: SQL[]) => Query
}

interface Write extends PromiseLike<unknown> {
  readonly returning: (fields?: Record<string, Column>) => PromiseLike<StoredRow[]>
}

interface Insert extends Write {
  readonly $returningId: () => PromiseLike<StoredRow[]>
}

interface Filtered<Result> {
  readonly where: (condition: SQL | undefined) => Result
}

export interface Database {
  readonly delete: (table: Table) => Filtered<Write>
  readonly insert: (table: Table) => {
    readonly values: (values: Record<string, unknown> | Record<string, unknown>[]) => Insert
  }
  readonly select: (fields?: Record<string, Column | SQL>) => {
    readonly from: (table: Table) => Filtered<Query>
  }
  readonly transaction: <Result>(run: (tx: Database) => Promise<Result>) => Promise<Result>
  readonly update: (table: Table) => {
    readonly set: (values: Record<string, unknown>) => Filtered<Write>
  }
}

export type Provider = 'mysql' | 'pg' | 'sqlite'

const METHODS = ['delete', 'insert', 'select', 'transaction', 'update']

export const isDatabase = (value: object): value is Database =>
  METHODS.every((method) => typeof Reflect.get(value, method) === 'function')

/** Le nombre de lignes touchées, tel que les pilotes MySQL l'annoncent. */
const affected = (result: unknown): number => {
  const header: unknown = Array.isArray(result) ? result[0] : result
  if (typeof header === 'object' && header !== null) {
    const rows: unknown = Reflect.get(header, 'affectedRows') ?? Reflect.get(header, 'rowsAffected')
    if (typeof rows === 'number') {
      return rows
    }
  }
  throw new DatabaseError('ROW_UNREADABLE', 'the driver does not say how many rows it changed')
}

const PATTERNS = {
  contains: (text: string) => `%${text}%`,
  ends_with: (text: string) => `%${text}`,
  starts_with: (text: string) => `${text}%`,
}

const ORDERINGS = { gt, gte, lt, lte }

/** Une comparaison, telle que Drizzle l'écrit. */
const comparisonOf = (
  column: Column,
  { insensitive, operator, value }: Exclude<Clause, { readonly any: unknown }>,
  provider: Provider,
): SQL => {
  // Sans `lower`, la colonne convertit elle-même les valeurs qu'on lui compare.
  const subject: SQLWrapper = insensitive ? sql`lower(${column})` : column
  const operand = (item: unknown) => (insensitive ? sql`lower(${item})` : item)
  if (operator === 'eq') {
    return value === null ? isNull(column) : eq(subject, operand(value))
  }
  if (operator === 'ne') {
    return value === null ? isNotNull(column) : ne(subject, operand(value))
  }
  if (operator === 'in' || operator === 'not_in') {
    const items = (Array.isArray(value) ? value : []).map(operand)
    return operator === 'in' ? inArray(subject, items) : notInArray(subject, items)
  }
  if (operator === 'contains' || operator === 'ends_with' || operator === 'starts_with') {
    const pattern = operand(PATTERNS[operator](literal(String(value))))
    // SQLite est le seul à ne pas échapper avec `\` sans le dire.
    return provider === 'sqlite'
      ? sql`${subject} like ${pattern} escape '\\'`
      : sql`${subject} like ${pattern}`
  }
  return ORDERINGS[operator](subject, operand(value))
}

export const drizzleDriver = (
  db: Database,
  provider: Provider,
  schema: Readonly<Record<string, Table>>,
): Driver => {
  const tableOf = (model: string): Table => {
    const table = Object.hasOwn(schema, model) ? schema[model] : undefined
    if (!table) {
      throw new DatabaseError('TABLE_UNDECLARED', `the Drizzle schema has no ${model}`)
    }
    return table
  }
  const columnOf = (table: Table, name: string): Column => {
    const column = getTableColumns(table)[name]
    if (!column) {
      throw new DatabaseError('FIELD_UNDECLARED', `the Drizzle schema has no column ${name}`)
    }
    return column
  }
  const matching = (table: Table, where: readonly Clause[]): SQL | undefined =>
    and(
      ...where.map((clause) =>
        'any' in clause
          ? or(...clause.any.map((branch) => matching(table, branch)))
          : comparisonOf(columnOf(table, clause.column), clause, provider),
      ),
    )
  const rows = (table: Table, condition: SQL | undefined): Query =>
    db.select().from(table).where(condition)
  const first = async (table: Table, condition: SQL | undefined): Promise<StoredRow | null> => {
    const [row] = await rows(table, condition).limit(1)
    return row ?? null
  }
  /** Le nombre de lignes qu'une écriture a touchées. */
  const touched = async (table: Table, write: Write): Promise<number> => {
    if (provider === 'mysql') {
      return affected(await write)
    }
    const changed = await write.returning({ id: columnOf(table, 'id') })
    return changed.length
  }

  const create = async (model: string, values: Native): Promise<StoredRow> => {
    const table = tableOf(model)
    const insert = db.insert(table).values({ ...values })
    if (provider === 'mysql') {
      // Sans identifiant fourni, seule la base connaît celui qu'elle a créé.
      let { id } = values
      if (id === undefined) {
        const [made] = await insert.$returningId()
        id = made?.id as typeof id
      } else {
        await insert
      }
      const row = id === undefined ? null : await first(table, eq(columnOf(table, 'id'), id))
      if (row) {
        return row
      }
    } else {
      const [row] = await insert.returning()
      if (row) {
        return row
      }
    }
    throw new DatabaseError('ROW_UNREADABLE', `${model}: the new row cannot be read back`)
  }

  const createMany = async (
    model: string,
    values: readonly Native[],
  ): Promise<readonly StoredRow[]> => {
    const table = tableOf(model)
    const insert = () => db.insert(table).values(values.map((row) => ({ ...row })))
    if (provider !== 'mysql') {
      return await insert().returning()
    }
    // MySQL ne rend pas les lignes écrites : on les relit par leurs identifiants.
    if (values.some(({ id }) => id === undefined)) {
      return await oneByOne(values, async (row) => await create(model, row))
    }
    await insert()
    const ids = values.map(({ id }) => id)
    return await rows(table, inArray(columnOf(table, 'id'), ids))
  }

  const increment = async (
    model: string,
    where: readonly Clause[],
    name: string,
    by: number,
  ): Promise<StoredRow | null> => {
    const table = tableOf(model)
    const id = columnOf(table, 'id')
    const set = { [name]: sql`${columnOf(table, name)} + ${by}` }
    const condition = matching(table, where)
    if (provider === 'mysql') {
      const [target] = await rows(table, condition).limit(1).for('update')
      if (!target) {
        return null
      }
      const one = eq(id, target.id)
      await db.update(table).set(set).where(one)
      return await first(table, one)
    }
    const target = db.select({ id }).from(table).where(condition).limit(1)
    // La condition est répétée : elle est revérifiée après avoir attendu la ligne.
    const [row] = await db
      .update(table)
      .set(set)
      .where(and(condition, inArray(id, target)))
      .returning()
    return row ?? null
  }

  return {
    context: (wanted) => {
      const found = Object.entries(wanted).map(([alias, { columns, model }]) => {
        const table = tableOf(model)
        const named = Object.entries(columns).map(
          ([field, column]) => [field, columnOf(table, column)] as const,
        )
        return { alias, columns: Object.fromEntries(named), table }
      })
      return {
        columns: Object.fromEntries(found.map(({ alias, columns }) => [alias, columns])),
        db,
        tables: Object.fromEntries(found.map(({ alias, table }) => [alias, table])),
      }
    },
    count: async (model, where) => {
      const table = tableOf(model)
      const [row] = await db.select({ total: count() }).from(table).where(matching(table, where))
      return Number(row?.total ?? 0)
    },
    create,
    createMany,
    deleteMany: async (model, where) => {
      const table = tableOf(model)
      return await touched(table, db.delete(table).where(matching(table, where)))
    },
    find: async (model, where) => {
      const table = tableOf(model)
      return await first(table, matching(table, where))
    },
    increment,
    list: async (model, where, { limit, offset, order }) => {
      const table = tableOf(model)
      const sorted = order.flatMap(({ column, direction, nullable }) => {
        const by = columnOf(table, column)
        const way = direction === 'desc' ? desc(by) : asc(by)
        // `false` avant `true` : les vides passent à la fin sur toutes les bases.
        return nullable ? [sql`${by} is null`, way] : [way]
      })
      return await rows(table, matching(table, where))
        .orderBy(...sorted)
        .limit(limit)
        .offset(offset)
    },
    makesUuid: provider === 'pg',
    // Une colonne écrite par l'application peut attendre un `number`.
    native: (model, name, _type, value) =>
      typeof value === 'bigint' && columnOf(tableOf(model), name).dataType === 'number'
        ? Number(value)
        : value,
    orm: 'drizzle',
    transaction: async (run) =>
      await db.transaction(async (tx) => await run(drizzleDriver(tx, provider, schema))),
    updateMany: async (model, where, set) => {
      const table = tableOf(model)
      return await touched(
        table,
        db
          .update(table)
          .set({ ...set })
          .where(matching(table, where)),
      )
    },
  }
}
