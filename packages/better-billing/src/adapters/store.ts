/**
 * Ce que tous les ORM font de la même façon : traduire les noms, créer les
 * identifiants, poser les valeurs par défaut. Un pilote ne sait qu'écrire et
 * lire des lignes, sous les noms de l'ORM.
 */

import { DatabaseError } from '../database/errors.js'
import { isValue } from '../database/filter.js'
import type { DatabaseSettings, GenerateId } from '../database/options.js'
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
} from '../database/port.js'
import type { Value } from '../database/table.js'

/** Une comparaison sur une colonne, ou un choix entre plusieurs groupes. */
export type Clause =
  | {
      readonly column: string
      readonly insensitive: boolean
      readonly operator: Operator
      readonly value: Value | readonly Value[]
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

export interface Driver {
  readonly context: (tables: Readonly<Record<string, DriverTable>>) => object
  readonly count: (model: string, where: readonly Clause[]) => Promise<number>
  readonly create: (model: string, values: Values) => Promise<StoredRow>
  /** Une ligne au moins ; l'ordre rendu est libre. */
  readonly createMany: (model: string, rows: readonly Values[]) => Promise<readonly StoredRow[]>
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
  readonly orm: string
  readonly transaction: <Result>(run: (tx: Driver) => Promise<Result>) => Promise<Result>
  readonly updateMany: (model: string, where: readonly Clause[], set: Values) => Promise<number>
}

type Field = TableDescription['fields'][string]

/** `%` et `_` cherchés comme des caractères dans un motif `like`. */
export const literal = (text: Value): string => String(text).replaceAll(/[\\%_]/gu, '\\$&')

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
const inOrder = (asked: readonly Values[], rows: readonly StoredRow[]): readonly StoredRow[] => {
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

/** Les traductions d'une table : noms et identifiants, à l'aller et au retour. */
const translationOf = ({ fields, name: model }: TableDescription, serial: boolean) => {
  const fieldOf = (name: string): Field | undefined => {
    if (name !== 'id' && !Object.hasOwn(fields, name)) {
      throw new DatabaseError('FIELD_UNDECLARED', `${model}.${name}`)
    }
    return fields[name]
  }
  const columnOf = (name: string): string => fieldOf(name)?.column ?? name
  const inward = (name: string, value: Value): Value => {
    if (!(serial && value !== null && pointsAtId(name, fieldOf(name)))) {
      return value
    }
    // Les numéros commencent à 1 : 0 ne désigne aucune ligne.
    const number = Number(value)
    return Number.isSafeInteger(number) ? number : 0
  }
  const columns = (values: Values): Values =>
    Object.fromEntries(
      Object.entries(values).map(([name, value]) => [columnOf(name), inward(name, value)]),
    )
  const outward = (row: StoredRow): StoredRow =>
    Object.fromEntries(
      ['id', ...Object.keys(fields)].map((name) => {
        const value = row[columnOf(name)]
        const isId = pointsAtId(name, fields[name]) && value !== undefined && value !== null
        return [name, isId ? String(value) : value]
      }),
    )
  /** Les champs déclarés d'une ligne neuve, les valeurs par défaut posées. */
  const fresh = (values: Values): Values =>
    Object.fromEntries(
      Object.entries(fields).flatMap(([name, { column, defaultValue, required }]) => {
        const given = values[name]
        const absent = given === undefined || (required && given === null)
        const fallback = typeof defaultValue === 'function' ? defaultValue() : defaultValue
        const value = absent && fallback !== undefined ? fallback : given
        return value === undefined ? [] : [[column, inward(name, value)]]
      }),
    )
  const changed = (set: Values): Values => {
    const { id: _kept, ...rest } = set
    return columns(rest)
  }
  const comparisons = (name: string, given: Value | Comparison): readonly Clause[] => {
    const column = columnOf(name)
    if (isValue(given)) {
      return [{ column, insensitive: false, operator: 'eq', value: inward(name, given) }]
    }
    const { mode, ...operators } = given
    return Object.entries(operators).map(([operator, value]) => ({
      column,
      insensitive: mode === 'insensitive',
      // Vérifiés avant le port : il ne reste que des opérateurs.
      operator: operator as Operator,
      value: isValue(value) ? inward(name, value) : value.map((item) => inward(name, item)),
    }))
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
  return { changed, clauses, columnOf, columns, fresh, orderOf, outward }
}

/** Le port, réalisé sur un pilote. */
export const storeOf = (
  tables: readonly TableDescription[],
  { generateId }: DatabaseSettings,
  root: Driver,
): Store => {
  const byName = new Map(tables.map((table) => [table.name, table]))
  const open = (name: string) => {
    const table = byName.get(name)
    if (!table) {
      throw new DatabaseError('TABLE_UNDECLARED', name)
    }
    return { ...translationOf(table, generateId === 'serial'), model: table.modelName }
  }

  const reader = (driver: Driver): StoreReader => ({
    count: async (name, where) => {
      const { clauses, model } = open(name)
      return await driver.count(model, clauses(where))
    },
    find: async (name, where) => {
      const { clauses, model, outward } = open(name)
      const row = await driver.find(model, clauses(where))
      return row && outward(row)
    },
    list: async (name, where, limit, page = {}) => {
      const { clauses, model, orderOf, outward } = open(name)
      const slice = { limit, offset: page.offset ?? 0, order: orderOf(page) }
      const rows = await driver.list(model, clauses(where), slice)
      return rows.map(outward)
    },
    repositoryContext: (wanted) =>
      driver.context(
        Object.fromEntries(
          Object.entries(wanted).map(([alias, { fields, table }]) => {
            const { columnOf, model } = open(table)
            const columns = Object.fromEntries(fields.map((name) => [name, columnOf(name)]))
            return [alias, { columns, model }]
          }),
        ),
      ),
  })

  /** La ligne à écrire : un identifiant fourni est ignoré, un appelant ne le choisit pas. */
  const newRow = (name: string, values: Values, driver: Driver): Values => {
    const id = newId(generateId, name, driver)
    return { ...(id === undefined ? {} : { id }), ...open(name).fresh(values) }
  }

  const writer = (driver: Driver): StoreWriter => ({
    ...reader(driver),
    create: async (name, values) => {
      const { model, outward } = open(name)
      return outward(await driver.create(model, newRow(name, values, driver)))
    },
    createMany: async (name, rows) => {
      const { model, outward } = open(name)
      const asked = rows.map((values) => newRow(name, values, driver))
      const created = await oneByOne(
        batchesOf(asked),
        async (batch) => await driver.createMany(model, batch),
      )
      return inOrder(asked, created.flat()).map(outward)
    },
    deleteMany: async (name, where) => {
      const { clauses, model } = open(name)
      return await driver.deleteMany(model, clauses(where))
    },
    increment: async (name, where, field, by) => {
      const { clauses, columnOf, model } = open(name)
      const column = columnOf(field)
      const row = await driver.increment(model, clauses(where), column, by)
      return row ? Number(row[column]) : null
    },
    updateMany: async (name, where, set) => {
      const { changed, clauses, model } = open(name)
      return await driver.updateMany(model, clauses(where), changed(set))
    },
  })

  return {
    ...reader(root),
    orm: root.orm,
    transaction: async (run) => await root.transaction(async (tx) => await run(writer(tx))),
  }
}
