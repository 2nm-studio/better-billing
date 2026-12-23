/**
 * Ce que les adaptateurs partagent. Le moteur réutilisé a la même forme pour
 * chaque ORM : le traduire vers le port ne se fait qu'ici.
 */
import type { DBAdapter } from '@better-auth/core/db/adapter'
import { planSchema } from '../database/generate.js'
import type { BillingOptions, DatabaseSettings } from '../database/options.js'
import type {
  SchemaTable,
  StoreReader,
  StoreWriter,
  TableDescription,
  Values,
} from '../database/port.js'
import type { FieldType } from '../database/table.js'
import { CompositionError } from '../errors.js'

/** Noms que le moteur garde pour ses propres tables. */
const RESERVED = new Set(['account', 'session', 'user', 'verification'])

const TYPES = {
  boolean: 'boolean',
  enum: 'string',
  id: 'string',
  integer: 'number',
  string: 'string',
} as const satisfies Record<FieldType, 'boolean' | 'number' | 'string'>

export const checkReserved = ({
  modelName,
  name,
}: Pick<TableDescription, 'modelName' | 'name'>): void => {
  if (RESERVED.has(name) || RESERVED.has(modelName)) {
    throw new CompositionError('TABLE_RESERVED', RESERVED.has(name) ? name : modelName)
  }
}

/** Les tables à générer, noms réservés compris dans les refus. */
export const tablesToWrite = (
  { plugins, schema }: BillingOptions,
  naming: { readonly camelCase?: boolean | undefined } = {},
): readonly SchemaTable[] => {
  const tables = planSchema(plugins, { ...naming, schema })
  for (const { modelName, tableName } of tables) {
    checkReserved({ modelName, name: tableName })
  }
  return tables
}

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
  for (const table of tables) {
    checkReserved(table)
  }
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

/** La description des tables dans la forme que le moteur attend. */
export const optionsOf = (
  tables: readonly TableDescription[],
  { generateId }: DatabaseSettings,
) => ({
  // Leur vérification porte aussi sur leurs propres tables : `checkSchema` la remplace.
  advanced: {
    database: { validateSchema: false, ...(generateId === undefined ? {} : { generateId }) },
  },
  plugins: [
    {
      id: 'better-billing',
      schema: Object.fromEntries(
        tables.map(({ fields, modelName, name }) => [
          name,
          {
            fields: Object.fromEntries(
              Object.entries(fields).map(
                ([logical, { column, defaultValue, references, required, type }]) => [
                  logical,
                  {
                    fieldName: column,
                    required,
                    type: TYPES[type],
                    ...(defaultValue === undefined ? {} : { defaultValue }),
                    // Sans le lien, un identifiant `serial` ne serait pas reconverti en nombre.
                    ...(references === undefined ? {} : { references }),
                  },
                ],
              ),
            ),
            modelName,
          },
        ]),
      ),
    },
  ],
})

const conditions = (where: Values) =>
  Object.entries(where).map(([field, value]) => ({ field, value }))

export type Engine = Omit<DBAdapter, 'transaction'>

export const readerOf = (adapter: Engine): StoreReader => ({
  count: async (model, where) => await adapter.count({ model, where: conditions(where) }),
  find: async (model, where) =>
    await adapter.findOne<Record<string, unknown>>({ model, where: conditions(where) }),
  list: async (model, where, limit) =>
    await adapter.findMany<Record<string, unknown>>({ limit, model, where: conditions(where) }),
})

export const writerOf = (adapter: Engine): StoreWriter => ({
  ...readerOf(adapter),
  create: async (model, data) =>
    await adapter.create<Record<string, unknown>>({ data: { ...data }, model }),
  deleteMany: async (model, where) => await adapter.deleteMany({ model, where: conditions(where) }),
  increment: async (model, where, field, by) => {
    const row = await adapter.incrementOne<Record<string, unknown>>({
      increment: { [field]: by },
      model,
      where: conditions(where),
    })
    return row ? Number(row[field]) : null
  },
  updateMany: async (model, where, set) =>
    await adapter.updateMany({ model, update: { ...set }, where: conditions(where) }),
})
