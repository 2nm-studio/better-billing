/**
 * Ce qu'un type de champ accepte, sous quelle forme le code l'écrit et le
 * relit. Une valeur que la colonne ne garderait pas telle quelle est refusée.
 */
import { isRef } from '../access.js'
import type { StandardSchema } from '../schema.js'
import { DatabaseError } from './errors.js'
import type { FieldType, Value } from './table.js'

/** Les deux colonnes d'une référence. */
export const refNames = (name: string) => ({ id: `${name}Id`, type: `${name}Type` })

/** Les noms d'un champ dans le schéma de l'ORM : une référence en occupe deux. */
export const ormNamesOf = (type: FieldType, name: string): readonly string[] =>
  type === 'ref' ? [refNames(name).type, refNames(name).id] : [name]

const DAY = /^\d{4}-\d{2}-\d{2}$/u
/** ISO 8601 avec son fuseau : sans lui, l'instant dépendrait de la machine. */
const INSTANT = /^(?<day>\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/u
/** `AAAA-MM-JJTHH:MM:SS.mmmZ` : au-delà, l'année a débordé. */
const INSTANT_LENGTH = 24

const isDay = (value: unknown): value is string => {
  if (typeof value !== 'string' || !DAY.test(value)) {
    return false
  }
  // `2027-02-30` devient le 2 mars : ce jour n'existe pas.
  const time = Date.parse(`${value}T00:00:00.000Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value)
}

/** L'instant en UTC, à la milliseconde. */
const instantOf = (value: unknown): string | undefined => {
  const day = typeof value === 'string' ? INSTANT.exec(value)?.groups?.day : undefined
  if (typeof value !== 'string' || !isDay(day)) {
    return
  }
  const time = Date.parse(value)
  const instant = Number.isNaN(time) ? '' : new Date(time).toISOString()
  return instant.length === INSTANT_LENGTH ? instant : undefined
}

const REASONS = {
  bigint: 'an integer a JavaScript number holds exactly is expected',
  date: 'a day that exists, written YYYY-MM-DD, is expected',
  ref: 'a type and an id, both filled, are expected',
  timestamp: 'an ISO 8601 instant with its time zone is expected',
} as const

/** Les types dont chaque valeur est vérifiée, aussi dans une condition. */
export type Checked = keyof typeof REASONS

export const isChecked = (type: FieldType): type is Checked => Object.hasOwn(REASONS, type)

const normalized = (type: Checked, value: unknown): Value | undefined => {
  if (type === 'timestamp') {
    return instantOf(value)
  }
  if (type === 'date') {
    return isDay(value) ? value : undefined
  }
  if (type === 'bigint') {
    return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined
  }
  return isRef(value) ? { id: value.id, type: value.type } : undefined
}

/** La valeur sous la forme que la base garde ; `label` désigne le champ. */
export const checkedValue = (label: string, type: Checked, value: unknown): Value => {
  if (value === null) {
    return null
  }
  const kept = normalized(type, value)
  if (kept === undefined) {
    throw new DatabaseError('VALUE_INVALID', `${label}: ${REASONS[type]}`)
  }
  return kept
}

const isPlain = (value: object): boolean => {
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

/** Ce que JSON rend tel qu'il l'a reçu : ni date, ni `bigint`, ni `NaN`. */
const isJson = (value: unknown): boolean => {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return true
  }
  if (typeof value === 'number') {
    return Number.isFinite(value)
  }
  if (typeof value !== 'object') {
    return false
  }
  if (Array.isArray(value)) {
    return value.every(isJson)
  }
  return isPlain(value) && Object.values(value).every((item) => item === undefined || isJson(item))
}

/** Le document tel que son schéma le rend : un objet ou un tableau. */
const documentOf = async (
  label: string,
  schema: StandardSchema<unknown, unknown>,
  value: unknown,
): Promise<Value> => {
  if (value === null) {
    return null
  }
  const result = await schema['~standard'].validate(value)
  if (result.issues) {
    const reasons = result.issues.map(({ message }) => message).join(', ')
    throw new DatabaseError('VALUE_INVALID', `${label}: ${reasons}`)
  }
  const kept: unknown = result.value
  if (typeof kept !== 'object' || kept === null || !isJson(kept)) {
    throw new DatabaseError('VALUE_INVALID', `${label}: a JSON object or array is expected`)
  }
  return kept
}

interface Kind {
  readonly schema?: StandardSchema<unknown, unknown> | undefined
  readonly type: FieldType
}

/** Ce qu'une écriture doit donner à la base ; les autres types passent tels quels. */
export const writtenValue = async (
  label: string,
  { schema, type }: Kind,
  value: Value,
): Promise<Value> => {
  if (type === 'json' && schema) {
    return await documentOf(label, schema, value)
  }
  return isChecked(type) ? checkedValue(label, type, value) : value
}
