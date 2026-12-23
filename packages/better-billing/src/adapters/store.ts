/**
 * Ce que tous les ORM font de la même façon : traduire les noms, créer les
 * identifiants, poser les valeurs par défaut. Un pilote ne sait qu'écrire et
 * lire des lignes, sous les noms de l'ORM.
 */

import type { Ref } from '../core/access.js'
import { isRef } from '../core/access.js'
import { DatabaseError } from '../core/database/errors.js'
import { isValue } from '../core/database/filter.js'
import type { DatabaseSettings, GenerateId } from '../core/database/options.js'
import type {
  Comparison,
  Filter,
  Operator,
  Page,
  Store,
  StoredRow,
  StoreReader,
  StoreWriter,
  TableDescription,
  Values,
} from '../core/database/port.js'
import type { FieldType, Value } from '../core/database/table.js'
import { ormNamesOf, refNames, writtenValue } from '../core/database/values.js'

/** Une comparaison sur une colonne, ou un choix entre plusieurs groupes. */
export type Clause =
  | {
      readonly column: string
      readonly insensitive: boolean
      readonly operator: Operator
      /** Sous la forme que l'ORM reçoit. */
      readonly value: unknown
    }
  | { readonly any: readonly (readonly Clause[])[] }

export interface Order {
  readonly column: string
  readonly direction: 'asc' | 'desc'
  /** La colonne peut être vide : les vides se rangent à la fin. */
  readonly nullable: boolean
}

export interface Slice {
  readonly limit: number
  readonly offset: number
  readonly order: readonly Order[]
}

/** Une table demandée par un repository, sous les noms de l'ORM. */
export interface DriverTable {
  readonly columns: Readonly<Record<string, string>>
  readonly model: string
}

/** Une ligne sous les noms et dans les formes de l'ORM. */
export type Native = Readonly<Record<string, unknown>>

export interface Driver {
  readonly context: (tables: Readonly<Record<string, DriverTable>>) => object
  readonly count: (model: string, where: readonly Clause[]) => Promise<number>
  readonly create: (model: string, values: Native) => Promise<StoredRow>
  /** Une ligne au moins ; l'ordre rendu est libre. */
  readonly createMany: (model: string, rows: readonly Native[]) => Promise<readonly StoredRow[]>
  readonly deleteMany: (model: string, where: readonly Clause[]) => Promise<number>
  readonly find: (model: string, where: readonly Clause[]) => Promise<StoredRow | null>
  /** Ajoute `by` à une seule ligne et la rend, ou `null` sans ligne. */
  readonly increment: (
    model: string,
    where: readonly Clause[],
    column: string,
    by: number,
  ) => Promise<StoredRow | null>
  readonly list: (
    model: string,
    where: readonly Clause[],
    slice: Slice,
  ) => Promise<readonly StoredRow[]>
  /** La base crée elle-même les identifiants `uuid`. */
  readonly makesUuid: boolean
  /** La valeur d'une colonne telle que cet ORM la reçoit. */
  readonly native: (model: string, column: string, type: FieldType, value: unknown) => unknown
  readonly orm: string
  readonly transaction: <Result>(run: (tx: Driver) => Promise<Result>) => Promise<Result>
  readonly updateMany: (model: string, where: readonly Clause[], set: Native) => Promise<number>
}

type Field = TableDescription['fields'][string]

/** `%` et `_` cherchés comme des caractères dans un motif `like`. */
export const literal = (text: unknown): string => String(text).replaceAll(/[\\%_]/gu, '\\$&')

/** Au-delà, une seule instruction dépasserait ce qu'une base accepte. */
const BATCH = 500

/** Un appel après l'autre : une transaction n'a qu'une connexion. */
export const oneByOne = async <Item, Result>(
  items: readonly Item[],
  run: (item: Item) => Promise<Result>,
): Promise<Result[]> =>
  await items.reduce<Promise<Result[]>>(async (done, item) => {
    const results = await done
    results.push(await run(item))
    return results
  }, Promise.resolve([]))

const batchesOf = <Item>(items: readonly Item[]): (readonly Item[])[] =>
  Array.from({ length: Math.ceil(items.length / BATCH) }, (_, index) =>
    items.slice(index * BATCH, (index + 1) * BATCH),
  )

/** Les lignes dans l'ordre demandé : une base ne le garantit pas. */
const inOrder = (asked: readonly Native[], rows: readonly StoredRow[]): readonly StoredRow[] => {
  // Sans identifiant à l'envoi, seule la base sait l'ordre.
  if (asked.some(({ id }) => id === undefined)) {
    return rows
  }
  const byId = new Map(rows.map((row) => [String(row.id), row]))
  return asked.map(({ id }) => {
    const row = byId.get(String(id))
    if (!row) {
      throw new DatabaseError('ROW_UNREADABLE', 'a new row cannot be read back')
    }
    return row
  })
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
const LENGTH = 32
/** Au-delà, un octet favoriserait les premiers caractères de l'alphabet. */
const LIMIT = 256 - (256 % ALPHABET.length)

const randomId = (): string => {
  let id = ''
  while (id.length < LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(LENGTH))) {
      if (byte < LIMIT && id.length < LENGTH) {
        id += ALPHABET.charAt(byte % ALPHABET.length)
      }
    }
  }
  return id
}

/** L'identifiant d'une ligne neuve ; rien quand la base ou l'application le crée. */
const newId = (
  generateId: GenerateId | undefined,
  model: string,
  { makesUuid }: Driver,
): string | undefined => {
  if (generateId === false || generateId === 'serial') {
    return
  }
  if (generateId === 'uuid') {
    return makesUuid ? undefined : crypto.randomUUID()
  }
  if (!generateId) {
    return randomId()
  }
  const made = generateId({ model })
  return made === false ? undefined : made
}

const pointsAtId = (name: string, field: Field | undefined): boolean =>
  name === 'id' || field?.references?.field === 'id'

const unreadable = (where: string, expected: string): DatabaseError =>
  new DatabaseError('ROW_UNREADABLE', `${where} does not hold ${expected}`)

/** La valeur telle que le code la relit, depuis ce que l'ORM a rendu. */
const decoded = (where: string, type: FieldType | undefined, value: unknown): unknown => {
  if (value === null || value === undefined) {
    return value
  }
  if (type === 'timestamp') {
    if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
      throw unreadable(where, 'an instant')
    }
    return value.toISOString()
  }
  if (type === 'date') {
    const day = value instanceof Date ? value.toISOString() : value
    if (typeof day !== 'string') {
      throw unreadable(where, 'a day')
    }
    return day.slice(0, 'AAAA-MM-JJ'.length)
  }
  if (type === 'bigint') {
    // Au-delà, le nombre rendu serait un autre que celui de la base.
    const number = Number(value)
    if (!Number.isSafeInteger(number)) {
      throw unreadable(where, 'an integer a JavaScript number keeps exactly')
    }
    return number
  }
  return value
}

/** La valeur dans la forme commune aux ORM, avant que le pilote ne l'ajuste. */
const encoded = (type: FieldType, value: unknown): unknown => {
  if (type === 'timestamp' && typeof value === 'string') {
    return new Date(value)
  }
  return type === 'bigint' && typeof value === 'number' ? BigInt(value) : value
}

const on = (column: string, operator: Operator, value: unknown): Clause => ({
  column,
  insensitive: false,
  operator,
  value,
})

/** Une référence se compare sur ses deux colonnes à la fois. */
const refClauses = (column: string, operator: Operator, value: unknown): readonly Clause[] => {
  const { id, type } = refNames(column)
  const both = (compare: Operator, ref: Ref | undefined): readonly Clause[] => [
    on(type, compare, ref?.type ?? null),
    on(id, compare, ref?.id ?? null),
  ]
  const differs = (ref: Ref): Clause => ({ any: both('ne', ref).map((clause) => [clause]) })
  if (operator === 'eq' || operator === 'ne') {
    const ref = isRef(value) ? value : undefined
    return operator === 'ne' && ref ? [differs(ref)] : both(operator, ref)
  }
  const refs = Array.isArray(value) ? value.filter(isRef) : []
  if (refs.length === 0) {
    return [on(type, operator, [])]
  }
  return operator === 'in' ? [{ any: refs.map((ref) => both('eq', ref)) }] : refs.map(differs)
}

/** Les traductions d'une table : noms, formes et identifiants, à l'aller et au retour. */
const translationOf = (
  { fields, modelName: model, name: table }: TableDescription,
  serial: boolean,
  driver: Driver,
) => {
  const fieldOf = (name: string): Field | undefined => {
    if (name !== 'id' && !Object.hasOwn(fields, name)) {
      throw new DatabaseError('FIELD_UNDECLARED', `${table}.${name}`)
    }
    return fields[name]
  }
  const columnOf = (name: string): string => fieldOf(name)?.column ?? name
  const inward = (name: string, value: unknown): unknown => {
    if (!(serial && value !== null && pointsAtId(name, fieldOf(name)))) {
      return value
    }
    // Les numéros commencent à 1 : 0 ne désigne aucune ligne.
    const number = Number(value)
    return Number.isSafeInteger(number) ? number : 0
  }
  const native = (name: string, value: unknown): unknown => {
    const type = fieldOf(name)?.type ?? 'id'
    return driver.native(model, columnOf(name), type, encoded(type, inward(name, value)))
  }
  /** Un champ du plugin, dans la ou les colonnes de l'ORM. */
  const written = ([name, value]: [string, Value]): [string, unknown][] => {
    if (fieldOf(name)?.type !== 'ref') {
      return [[columnOf(name), native(name, value)]]
    }
    const { id, type } = refNames(columnOf(name))
    const ref = isRef(value) ? value : undefined
    return [
      [type, ref?.type ?? null],
      [id, ref?.id ?? null],
    ]
  }
  const columns = (values: Values): Native =>
    Object.fromEntries(Object.entries(values).flatMap(written))
  /** Chaque valeur vérifiée : rien ne s'écrit si l'une d'elles est refusée. */
  const checked = async (values: Values): Promise<Values> =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(values).map(async ([name, value]) => {
          const field = fieldOf(name)
          const kept = field ? await writtenValue(`${table}.${name}`, field, value) : value
          return [name, kept] as const
        }),
      ),
    )
  const read = (row: StoredRow, name: string): unknown => {
    const field = fields[name]
    const column = field?.column ?? name
    if (field?.type === 'ref') {
      const names = refNames(column)
      const type = row[names.type]
      const id = row[names.id]
      if ((type ?? null) === null && (id ?? null) === null) {
        return null
      }
      if (typeof type !== 'string' || typeof id !== 'string') {
        throw unreadable(`${table}.${name}`, 'a whole reference')
      }
      return { id, type }
    }
    const value = decoded(`${table}.${name}`, field?.type, row[column])
    const isId = pointsAtId(name, field) && value !== undefined && value !== null
    return isId ? String(value) : value
  }
  const outward = (row: StoredRow): StoredRow =>
    Object.fromEntries(['id', ...Object.keys(fields)].map((name) => [name, read(row, name)]))
  /** Les champs déclarés d'une ligne neuve, les valeurs par défaut posées. */
  const filled = (values: Values): Values =>
    Object.fromEntries(
      Object.entries(fields).flatMap(([name, { defaultValue, required }]) => {
        const given = values[name]
        const absent = given === undefined || (required && given === null)
        const fallback = typeof defaultValue === 'function' ? defaultValue() : defaultValue
        const value = absent && fallback !== undefined ? fallback : given
        return value === undefined ? [] : [[name, value]]
      }),
    )
  const comparisons = (name: string, given: Value | Comparison): readonly Clause[] => {
    const isReference = fieldOf(name)?.type === 'ref'
    const compare = (operator: Operator, insensitive: boolean, value: unknown) => {
      if (isReference) {
        return refClauses(columnOf(name), operator, value)
      }
      const operand = Array.isArray(value)
        ? value.map((item: unknown) => native(name, item))
        : native(name, value)
      return [{ column: columnOf(name), insensitive, operator, value: operand }]
    }
    if (isValue(given) || isRef(given)) {
      return compare('eq', false, given)
    }
    const { mode, ...operators } = given as Comparison
    return Object.entries(operators).flatMap(([operator, value]) =>
      // Vérifiés avant le port : il ne reste que des opérateurs.
      compare(operator as Operator, mode === 'insensitive', value),
    )
  }
  const clauses = ({ OR, ...where }: Filter): readonly Clause[] => [
    ...Object.entries(where).flatMap(([name, given]) =>
      given === undefined ? [] : comparisons(name, given as Value | Comparison),
    ),
    ...(OR ? [{ any: OR.map((branch) => clauses(branch)) }] : []),
  ]
  /** L'ordre demandé, puis l'identifiant : deux pages ne se chevauchent pas. */
  const orderOf = ({ sort }: Page): readonly Order[] => {
    const asked = sort && {
      column: columnOf(sort.field),
      direction: sort.direction,
      nullable: fieldOf(sort.field)?.required === false,
    }
    const byId = { column: 'id', direction: 'asc', nullable: false } as const
    if (!asked) {
      return [byId]
    }
    return sort.field === 'id' ? [asked] : [asked, byId]
  }
  /** Les colonnes que reçoit le code d'un repository, sous les noms du plugin. */
  const aliases = (names: readonly string[]): Record<string, string> =>
    Object.fromEntries(
      names.flatMap((name) => {
        const type = fieldOf(name)?.type ?? 'id'
        const orm = ormNamesOf(type, columnOf(name))
        return ormNamesOf(type, name).map((alias, index) => [alias, String(orm[index])])
      }),
    )
  return { aliases, checked, clauses, columnOf, columns, filled, orderOf, outward }
}

/** Le port, réalisé sur un pilote. */
export const storeOf = (
  tables: readonly TableDescription[],
  { generateId }: DatabaseSettings,
  root: Driver,
): Store => {
  const byName = new Map(tables.map((table) => [table.name, table]))
  const open = (name: string, driver: Driver) => {
    const table = byName.get(name)
    if (!table) {
      throw new DatabaseError('TABLE_UNDECLARED', name)
    }
    const translation = translationOf(table, generateId === 'serial', driver)
    return { ...translation, model: table.modelName }
  }

  const reader = (driver: Driver): StoreReader => ({
    count: async (name, where) => {
      const { clauses, model } = open(name, driver)
      return await driver.count(model, clauses(where))
    },
    find: async (name, where) => {
      const { clauses, model, outward } = open(name, driver)
      const row = await driver.find(model, clauses(where))
      return row && outward(row)
    },
    list: async (name, where, limit, page = {}) => {
      const { clauses, model, orderOf, outward } = open(name, driver)
      const slice = { limit, offset: page.offset ?? 0, order: orderOf(page) }
      const rows = await driver.list(model, clauses(where), slice)
      return rows.map(outward)
    },
    repositoryContext: (wanted) =>
      driver.context(
        Object.fromEntries(
          Object.entries(wanted).map(([alias, { fields, table }]) => {
            const { aliases, model } = open(table, driver)
            return [alias, { columns: aliases(fields), model }]
          }),
        ),
      ),
  })

  /** La ligne à écrire : un identifiant fourni est ignoré, un appelant ne le choisit pas. */
  const newRow = async (name: string, values: Values, driver: Driver): Promise<Native> => {
    const id = newId(generateId, name, driver)
    const { checked, columns, filled } = open(name, driver)
    return { ...(id === undefined ? {} : { id }), ...columns(await checked(filled(values))) }
  }

  const writer = (driver: Driver): StoreWriter => ({
    ...reader(driver),
    create: async (name, values) => {
      const { model, outward } = open(name, driver)
      return outward(await driver.create(model, await newRow(name, values, driver)))
    },
    createMany: async (name, rows) => {
      const { model, outward } = open(name, driver)
      // Toutes les lignes sont vérifiées avant la première écriture.
      const asked = await Promise.all(
        rows.map(async (values) => await newRow(name, values, driver)),
      )
      const created = await oneByOne(
        batchesOf(asked),
        async (batch) => await driver.createMany(model, batch),
      )
      return inOrder(asked, created.flat()).map(outward)
    },
    deleteMany: async (name, where) => {
      const { clauses, model } = open(name, driver)
      return await driver.deleteMany(model, clauses(where))
    },
    increment: async (name, where, field, by) => {
      const { clauses, columnOf, model, outward } = open(name, driver)
      const row = await driver.increment(model, clauses(where), columnOf(field), by)
      return row ? Number(outward(row)[field]) : null
    },
    updateMany: async (name, where, set) => {
      const { checked, clauses, columns, model } = open(name, driver)
      const { id: _kept, ...rest } = set
      return await driver.updateMany(model, clauses(where), columns(await checked(rest)))
    },
  })

  return {
    ...reader(root),
    orm: root.orm,
    transaction: async (run) => await root.transaction(async (tx) => await run(writer(tx))),
  }
}
