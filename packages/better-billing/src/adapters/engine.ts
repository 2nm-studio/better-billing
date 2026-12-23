/** Ce que les adaptateurs partagent pour générer et vérifier un schéma. */
import { planSchema } from '../core/database/generate.js'
import type { BillingOptions, DatabaseSettings } from '../core/database/options.js'
import type { SchemaColumn, SchemaTable, TableDescription } from '../core/database/port.js'
import type { FieldType } from '../core/database/table.js'
import { ormNamesOf } from '../core/database/values.js'
import { CompositionError } from '../core/errors.js'

/** Les tables à générer. */
export const tablesToWrite = (
  { plugins, schema }: BillingOptions,
  naming: { readonly camelCase?: boolean | undefined } = {},
): readonly SchemaTable[] => planSchema(plugins, { ...naming, schema })

/**
 * Les colonnes d'une table telle que l'ORM la décrit, par nom de champ :
 * `true` quand une création doit la fournir.
 */
export type OrmColumns = ReadonlyMap<string, boolean>

type Written = ReadonlyMap<string, FieldType>

/** Plusieurs tables logiques peuvent vivre dans le même modèle. */
const writtenByModel = (tables: readonly TableDescription[]) => {
  const models = new Map<string, Map<string, FieldType>>()
  for (const { disableMigration, fields, modelName } of tables) {
    if (disableMigration) {
      continue
    }
    const columns = models.get(modelName) ?? new Map<string, FieldType>([['id', 'id']])
    for (const { column, type } of Object.values(fields)) {
      for (const name of ormNamesOf(type, column)) {
        columns.set(name, type === 'ref' ? 'string' : type)
      }
    }
    models.set(modelName, columns)
  }
  return models
}

/** Pourquoi une colonne déclarée ne garderait pas un champ de ce type. */
export type Misfit = (model: string, column: string, type: FieldType) => string | undefined

const differences = (model: string, written: Written, misfit: Misfit, declared?: OrmColumns) => {
  if (!declared) {
    return [`no table ${model}`]
  }
  const columns = [...written].flatMap(([column, type]) => {
    if (!declared.has(column)) {
      return [`${model} has no ${column}`]
    }
    const reason = misfit(model, column, type)
    return reason ? [`${model}.${column}: ${reason}`] : []
  })
  const unwritten = [...declared]
    .filter(([column, required]) => required && !written.has(column))
    .map(([column]) => `${model}.${column} is required and never written`)
  return [...columns, ...unwritten]
}

/** Refuse un schéma d'ORM qui ne peut pas porter les tables, en disant tout. */
export const checkSchema = (
  tables: readonly TableDescription[],
  columnsOf: (model: string) => OrmColumns | undefined,
  { validateSchema = true }: DatabaseSettings,
  misfit: Misfit,
): void => {
  if (!validateSchema) {
    return
  }
  const findings = [...writtenByModel(tables)].flatMap(([model, written]) =>
    differences(model, written, misfit, columnsOf(model)),
  )
  if (findings.length > 0) {
    throw new CompositionError('SCHEMA_MISMATCH', findings.join('; '))
  }
}

/**
 * Une colonne que la base indexe ou contraint : MySQL n'y accepte pas un texte
 * sans longueur.
 */
export const isKeyed = (column: SchemaColumn, { indexes }: SchemaTable): boolean =>
  column.unique !== undefined ||
  column.references !== undefined ||
  indexes.some((index) => index.fieldNames.includes(column.fieldName))
