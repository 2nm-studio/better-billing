import { CompositionError } from '../errors.js'
import type { Plugin } from '../plugin.js'
import type { TableDescription } from './port.js'
import type { Renames, Table } from './table.js'

const describeTable = (table: Table, rename: Renames[string] = {}): TableDescription => {
  const renamed = rename.fields ?? {}
  for (const name of Object.keys(renamed)) {
    if (name === 'id' || !Object.hasOwn(table.fields, name)) {
      throw new CompositionError('RENAME_UNKNOWN', `${table.name}.${name}`)
    }
  }
  const taken = new Set(['id'])
  const fields = Object.entries(table.fields)
    .filter(([name]) => name !== 'id')
    .map(([name, { required, type }]) => {
      const column = renamed[name] ?? name
      if (taken.has(column)) {
        throw new CompositionError('COLUMN_DUPLICATE', `${table.name}.${column}`)
      }
      taken.add(column)
      return [name, { column, required, type }] as const
    })

  return {
    disableMigration: table.disableMigration,
    fields: Object.fromEntries(fields),
    modelName: rename.modelName ?? table.name,
    name: table.name,
  }
}

const tablesOf = (plugin: Plugin): readonly (readonly [Table, TableDescription])[] => {
  const { id } = plugin.contract
  for (const name of Object.keys(plugin.schema)) {
    if (!plugin.tables.some((table) => table.name === name)) {
      throw new CompositionError('RENAME_UNKNOWN', `${id} has no table ${name}`)
    }
  }
  return plugin.tables.map((table) => {
    if (table.plugin !== id) {
      throw new CompositionError('TABLE_NOT_OWNED', `${id} declares ${table.name}`)
    }
    return [table, describeTable(table, plugin.schema[table.name])] as const
  })
}

/** Les tables composées, avec les renommages de l'application. */
export const describeTables = (
  plugins: readonly Plugin[],
): ReadonlyMap<Table, TableDescription> => {
  const tables = new Map(plugins.flatMap(tablesOf))
  const names = new Set<string>()
  const models = new Set<string>()
  for (const { modelName, name } of tables.values()) {
    if (names.has(name) || models.has(modelName)) {
      throw new CompositionError('TABLE_DUPLICATE', name)
    }
    names.add(name)
    models.add(modelName)
  }
  return tables
}
