/**
 * Ce que tous les ORM font de la même façon : traduire les noms, créer les
 * identifiants, poser les valeurs par défaut. Un pilote ne sait qu'écrire et
 * lire des lignes, sous les noms de l'ORM.
 */

import { DatabaseError } from '../database/errors.js'
import type { DatabaseSettings, GenerateId } from '../database/options.js'
import type {
  Store,
  StoredRow,
  StoreReader,
  StoreWriter,
  TableDescription,
  Values,
} from '../database/port.js'
import type { Value } from '../database/table.js'

export interface Driver {
  readonly count: (model: string, where: Values) => Promise<number>
  readonly create: (model: string, values: Values) => Promise<StoredRow>
  readonly deleteMany: (model: string, where: Values) => Promise<number>
  readonly find: (model: string, where: Values) => Promise<StoredRow | null>
  /** Ajoute `by` à une seule ligne et la rend, ou `null` sans ligne. */
  readonly increment: (
    model: string,
    where: Values,
    column: string,
    by: number,
  ) => Promise<StoredRow | null>
  readonly list: (model: string, where: Values, limit: number) => Promise<readonly StoredRow[]>
  /** La base crée elle-même les identifiants `uuid`. */
  readonly makesUuid: boolean
  readonly transaction: <Result>(run: (tx: Driver) => Promise<Result>) => Promise<Result>
  readonly updateMany: (model: string, where: Values, set: Values) => Promise<number>
}

type Field = TableDescription['fields'][string]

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
  return { changed, columnOf, columns, fresh, outward }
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
      const { columns, model } = open(name)
      return await driver.count(model, columns(where))
    },
    find: async (name, where) => {
      const { columns, model, outward } = open(name)
      const row = await driver.find(model, columns(where))
      return row && outward(row)
    },
    list: async (name, where, limit) => {
      const { columns, model, outward } = open(name)
      const rows = await driver.list(model, columns(where), limit)
      return rows.map(outward)
    },
  })

  const writer = (driver: Driver): StoreWriter => ({
    ...reader(driver),
    create: async (name, values) => {
      const { fresh, model, outward } = open(name)
      // Un identifiant fourni est ignoré : un appelant ne le choisit pas.
      const id = newId(generateId, name, driver)
      return outward(
        await driver.create(model, { ...(id === undefined ? {} : { id }), ...fresh(values) }),
      )
    },
    deleteMany: async (name, where) => {
      const { columns, model } = open(name)
      return await driver.deleteMany(model, columns(where))
    },
    increment: async (name, where, field, by) => {
      const { columnOf, columns, model } = open(name)
      const column = columnOf(field)
      const row = await driver.increment(model, columns(where), column, by)
      return row ? Number(row[column]) : null
    },
    updateMany: async (name, where, set) => {
      const { changed, columns, model } = open(name)
      return await driver.updateMany(model, columns(where), changed(set))
    },
  })

  return {
    ...reader(root),
    transaction: async (run) => await root.transaction(async (tx) => await run(writer(tx))),
  }
}
