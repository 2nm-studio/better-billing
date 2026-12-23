/** Ce que les adaptateurs partagent pour générer et vérifier un schéma. */
import { planSchema } from '../database/generate.js'
import type { BillingOptions, DatabaseSettings } from '../database/options.js'
import type { SchemaTable, TableDescription } from '../database/port.js'
import { CompositionError } from '../errors.js'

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

/** Plusieurs tables logiques peuvent vivre dans le même modèle. */
const writtenByModel = (tables: readonly TableDescription[]) => {
  const models = new Map<string, Set<string>>()
  for (const { disableMigration, fields, modelName } of tables) {
    if (disableMigration) {
      continue
    }
    const columns = models.get(modelName) ?? new Set(['id'])
    for (const { column } of Object.values(fields)) {
      columns.add(column)
    }
    models.set(modelName, columns)
  }
  return models
}

const differences = (model: string, written: ReadonlySet<string>, declared?: OrmColumns) => {
  if (!declared) {
    return [`no table ${model}`]
  }
  const missing = [...written]
    .filter((column) => !declared.has(column))
    .map((column) => `${model} has no ${column}`)
  const unwritten = [...declared]
    .filter(([column, required]) => required && !written.has(column))
    .map(([column]) => `${model}.${column} is required and never written`)
  return [...missing, ...unwritten]
}

/** Refuse un schéma d'ORM qui ne peut pas porter les tables, en disant tout. */
export const checkSchema = (
  tables: readonly TableDescription[],
  columnsOf: (model: string) => OrmColumns | undefined,
  { validateSchema = true }: DatabaseSettings,
): void => {
  if (!validateSchema) {
    return
  }
  const findings = [...writtenByModel(tables)].flatMap(([model, written]) =>
    differences(model, written, columnsOf(model)),
  )
  if (findings.length > 0) {
    throw new CompositionError('SCHEMA_MISMATCH', findings.join('; '))
  }
}
