/** Les conditions d'un plugin, vérifiées avant d'atteindre la base. */
import { DatabaseError } from './errors.js'
import type { Comparison, Filter, Operator } from './port.js'
import type { Declared, FieldType, Value } from './table.js'
import type { Checked } from './values.js'
import { checkedValue, isChecked } from './values.js'

const EQUALITY = ['eq', 'ne'] as const
const MEMBERSHIP = ['in', 'not_in'] as const
const ORDERING = ['gt', 'gte', 'lt', 'lte'] as const
const TEXT = ['contains', 'ends_with', 'starts_with'] as const
const ORDERED: readonly Operator[] = [...EQUALITY, ...MEMBERSHIP, ...ORDERING]

const ACCEPTED: Readonly<Record<FieldType, readonly Operator[]>> = {
  bigint: ORDERED,
  boolean: EQUALITY,
  date: ORDERED,
  enum: ORDERED,
  id: ORDERED,
  integer: ORDERED,
  // Vide ou rempli, sans regarder dedans.
  json: EQUALITY,
  ref: [...EQUALITY, ...MEMBERSHIP],
  string: [...ORDERED, ...TEXT],
  timestamp: ORDERED,
}

/** Une valeur simple : ni une référence, ni un document. */
export const isValue = (value: unknown): value is boolean | number | string | null =>
  value === null || ['boolean', 'number', 'string'].includes(typeof value)

const isValues = (value: unknown): value is readonly Value[] =>
  Array.isArray(value) && value.every((item) => item !== null && isValue(item))

/** Ce que chaque opérateur compare. */
const fits = (operator: Operator, value: unknown): value is Value | readonly Value[] => {
  if (operator === 'in' || operator === 'not_in') {
    return isValues(value)
  }
  if (operator === 'eq' || operator === 'ne') {
    return isValue(value)
  }
  if (TEXT.some((text) => text === operator)) {
    return typeof value === 'string'
  }
  return value !== null && isValue(value)
}

/** Une référence déjà vérifiée est un objet ; un document ne se compare qu'au vide. */
const fitting = (
  type: FieldType,
  operator: Operator,
  value: unknown,
): value is Value | readonly Value[] => {
  if (type === 'json') {
    return value === null
  }
  if (type === 'ref') {
    if (operator === 'eq' || operator === 'ne') {
      return typeof value === 'object'
    }
    return Array.isArray(value) && value.every((item) => item !== null)
  }
  return fits(operator, value)
}

interface Checking {
  readonly table: Declared
  /** Une écriture refuse une condition qui ne retient rien. */
  readonly writing: boolean
}

const typeOf = ({ table }: Checking, name: string): FieldType => {
  const found = Object.hasOwn(table.fields, name) ? table.fields[name] : undefined
  if (!found) {
    throw new DatabaseError('FIELD_UNDECLARED', `${table.name}.${name}`)
  }
  return found.type
}

/** La valeur d'une condition, vérifiée comme à l'écriture. */
const operandOf = (label: string, type: Checked, value: unknown): unknown =>
  Array.isArray(value)
    ? value.map((item: unknown) => checkedValue(label, type, item))
    : checkedValue(label, type, value)

const comparisonOf = (checking: Checking, name: string, given: object): Comparison => {
  const type = typeOf(checking, name)
  const label = `${checking.table.name}.${name}`
  const entries = Object.entries(given)
  if (entries.every(([operator]) => operator === 'mode')) {
    throw new DatabaseError('WHERE_EMPTY', `${label} has no comparison`)
  }
  return Object.fromEntries(
    entries.map(([operator, value]) => {
      if (value === undefined) {
        throw new DatabaseError('WHERE_EMPTY', `${label}.${operator} is undefined`)
      }
      if (operator === 'mode' && type === 'string' && value === 'insensitive') {
        return [operator, value]
      }
      const known = ACCEPTED[type].find((accepted) => accepted === operator)
      if (!known) {
        throw new DatabaseError('OPERATOR_INVALID', `${label}.${operator}`)
      }
      const operand = isChecked(type) ? operandOf(label, type, value) : value
      if (!fitting(type, known, operand)) {
        throw new DatabaseError('OPERATOR_INVALID', `${label}.${operator}`)
      }
      if (
        checking.writing &&
        known === 'not_in' &&
        Array.isArray(operand) &&
        operand.length === 0
      ) {
        throw new DatabaseError('WHERE_EMPTY', `${label}.not_in keeps every row`)
      }
      return [known, operand]
    }),
  )
}

const conditionOf = (checking: Checking, name: string, given: unknown): Value | Comparison => {
  const label = `${checking.table.name}.${name}`
  if (given === undefined) {
    throw new DatabaseError('WHERE_EMPTY', `${label} is undefined`)
  }
  if (isValue(given)) {
    const type = typeOf(checking, name)
    return isChecked(type) ? checkedValue(label, type, given) : given
  }
  if (typeof given !== 'object' || given === null || Array.isArray(given)) {
    throw new DatabaseError('OPERATOR_INVALID', label)
  }
  // Une référence donnée telle quelle, et non des comparaisons.
  if (typeOf(checking, name) === 'ref' && ('type' in given || 'id' in given)) {
    return checkedValue(label, 'ref', given)
  }
  return comparisonOf(checking, name, given)
}

const fieldsOf = (checking: Checking, where: object): Filter =>
  Object.fromEntries(
    Object.entries(where).map(([name, given]) => [name, conditionOf(checking, name, given)]),
  )

/** Un seul niveau : chaque branche de `OR` ne porte que des champs. */
const branchesOf = (checking: Checking, given: unknown): readonly Filter[] => {
  const label = `${checking.table.name}.OR`
  if (!Array.isArray(given) || given.length === 0) {
    throw new DatabaseError('WHERE_EMPTY', `${label} is empty`)
  }
  return given.map((branch: unknown) => {
    if (typeof branch !== 'object' || branch === null || Object.keys(branch).length === 0) {
      throw new DatabaseError('WHERE_EMPTY', `${label} has an empty branch`)
    }
    return fieldsOf(checking, branch)
  })
}

export const filterOf = (
  table: Declared,
  where: object,
  { writing = false }: { readonly writing?: boolean } = {},
): Filter => {
  const checking = { table, writing }
  const { OR, ...fields }: { readonly OR?: unknown } = where
  const filter = fieldsOf(checking, fields)
  return 'OR' in where ? { ...filter, OR: branchesOf(checking, OR) } : filter
}

/** Une écriture, ou `find`, sans aucune condition toucherait toute la table. */
export const requiredFilterOf = (
  table: Declared,
  where: object,
  options?: { readonly writing?: boolean },
): Filter => {
  const filter = filterOf(table, where, options)
  if (Object.keys(filter).length === 0) {
    throw new DatabaseError('WHERE_EMPTY', 'a condition is required')
  }
  return filter
}
