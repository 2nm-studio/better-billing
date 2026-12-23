import { CompositionError } from '../errors.js'
import type { Plugin } from '../plugin.js'
import { fieldTypeOf } from './additions.js'
import type { AddedField, TableDescription } from './port.js'
import type { AdditionalField, Extension, Field, SchemaOptions, Table } from './table.js'

/** Un champ à décrire, avec le nom de colonne que l'application lui donne. */
interface Source {
  readonly added: AddedField | undefined
  readonly column: string
  readonly defaultValue: TableDescription['fields'][string]['defaultValue']
  readonly name: string
  readonly required: boolean
  readonly type: Field['type']
}

type Renamed = Readonly<Record<string, string>>

const declaredBy = (field: Field, name: string, renamed: Renamed, added: boolean): Source => ({
  added: added
    ? {
        input: field.options?.input ?? true,
        returned: field.options?.returned ?? true,
        values: field.values,
      }
    : undefined,
  column: renamed[name] ?? name,
  defaultValue: field.options?.defaultValue,
  name,
  required: field.required,
  type: field.type,
})

const askedBy = (field: AdditionalField, name: string, renamed: Renamed): Source => ({
  added: {
    input: field.input ?? true,
    returned: field.returned ?? true,
    values: typeof field.type === 'string' ? undefined : field.type,
  },
  column: renamed[name] ?? name,
  defaultValue: field.defaultValue,
  name,
  required: field.required ?? true,
  type: fieldTypeOf(field.type),
})

const checkRenamed = (table: string, renamed: Renamed, names: readonly string[]): void => {
  for (const name of Object.keys(renamed)) {
    if (name === 'id' || !names.includes(name)) {
      throw new CompositionError('RENAME_UNKNOWN', `${table}.${name}`)
    }
  }
}

const ownFields = (fields: Table['fields']): readonly (readonly [string, Field])[] =>
  Object.entries(fields).filter(([name]) => name !== 'id')

const extensionsOf = (plugin: Plugin): readonly Extension[] =>
  plugin.tables.filter((table) => table.kind === 'extension')

const tablesOf = (plugin: Plugin): readonly Table[] =>
  plugin.tables.filter((table) => table.kind === 'table')

const checkSchemaOptions = (plugin: Plugin): void => {
  const { id } = plugin.contract
  for (const name of Object.keys(plugin.schema)) {
    if (!plugin.tables.some((table) => table.name === name)) {
      throw new CompositionError('RENAME_UNKNOWN', `${id} has no table ${name}`)
    }
  }
  for (const { name } of extensionsOf(plugin)) {
    // Celui qui ajoute ne renomme que ses colonnes.
    const options: SchemaOptions[string] = plugin.schema[name] ?? {}
    if (options.modelName !== undefined || options.additionalFields !== undefined) {
      throw new CompositionError('RENAME_UNKNOWN', `${id} does not own ${name}`)
    }
  }
}

const sourcesFrom = (plugin: Plugin, table: Table): readonly Source[] =>
  extensionsOf(plugin)
    .filter((extension) => extension.base === table)
    .flatMap((extension) => {
      const { id } = plugin.contract
      if (!plugin.requires.some((needed) => needed.plugin === table.plugin)) {
        throw new CompositionError('DEPENDENCY_UNDECLARED', `${id} extends ${table.name}`)
      }
      const renamed = plugin.schema[table.name]?.fields ?? {}
      const fields = ownFields(extension.fields)
      checkRenamed(
        table.name,
        renamed,
        fields.map(([name]) => name),
      )
      return fields.map(([name, field]) => declaredBy(field, name, renamed, true))
    })

/** Un champ obligatoire que rien ne remplit ferait échouer toute création. */
const checkFillable = (owner: Plugin, table: Table, sources: readonly Source[]): void => {
  const written = owner.contract.pieces.some(
    (piece) => (piece.kind === 'command' || piece.kind === 'query') && piece.writes === table,
  )
  for (const { added, defaultValue, name, required } of sources) {
    if (added && required && defaultValue === undefined && !(added.input && written)) {
      throw new CompositionError('FIELD_UNFILLABLE', `${table.name}.${name}`)
    }
  }
}

const describeTable = (
  owner: Plugin,
  table: Table,
  plugins: readonly Plugin[],
): TableDescription => {
  const options: SchemaOptions[string] = owner.schema[table.name] ?? {}
  const renamed = options.fields ?? {}
  const own = ownFields(table.fields)
  const asked = Object.entries(options.additionalFields ?? {})
  checkRenamed(
    table.name,
    renamed,
    [...own, ...asked].map(([name]) => name),
  )

  const sources = [
    ...own.map(([name, field]) => declaredBy(field, name, renamed, false)),
    ...plugins.flatMap((plugin) => sourcesFrom(plugin, table)),
    ...asked.map(([name, field]) => askedBy(field, name, renamed)),
  ]
  const names = new Set(['id'])
  const columns = new Set(['id'])
  for (const { column, name } of sources) {
    if (names.has(name) || columns.has(column)) {
      throw new CompositionError('COLUMN_DUPLICATE', `${table.name}.${column}`)
    }
    names.add(name)
    columns.add(column)
  }
  checkFillable(owner, table, sources)

  return {
    added: Object.fromEntries(
      sources.flatMap(({ added, name }) => (added ? [[name, added] as const] : [])),
    ),
    disableMigration: table.disableMigration,
    fields: Object.fromEntries(
      sources.map(({ column, defaultValue, name, required, type }) => [
        name,
        { column, defaultValue, required, type },
      ]),
    ),
    modelName: options.modelName ?? table.name,
    name: table.name,
  }
}

/** Une opération ne remplit et ne rend que les tables de son plugin. */
const checkTargets = (plugin: Plugin): void => {
  const owned: readonly unknown[] = tablesOf(plugin)
  for (const piece of plugin.contract.pieces) {
    if (piece.kind !== 'command' && piece.kind !== 'query') {
      continue
    }
    for (const table of [piece.writes, piece.returns]) {
      if (table && !owned.includes(table)) {
        throw new CompositionError(
          'TABLE_NOT_OWNED',
          `${plugin.contract.id}.${piece.name} targets ${table.name}`,
        )
      }
    }
  }
}

/** Les tables composées, avec les champs ajoutés et les noms de l'application. */
export const describeTables = (
  plugins: readonly Plugin[],
): ReadonlyMap<Table, TableDescription> => {
  const tables = new Map<Table, TableDescription>()
  const names = new Set<string>()
  const models = new Set<string>()
  for (const plugin of plugins) {
    const { id } = plugin.contract
    checkSchemaOptions(plugin)
    checkTargets(plugin)
    for (const table of tablesOf(plugin)) {
      if (table.plugin !== id) {
        throw new CompositionError('TABLE_NOT_OWNED', `${id} declares ${table.name}`)
      }
      const description = describeTable(plugin, table, plugins)
      if (names.has(description.name) || models.has(description.modelName)) {
        throw new CompositionError('TABLE_DUPLICATE', description.name)
      }
      names.add(description.name)
      models.add(description.modelName)
      tables.set(table, description)
    }
  }
  for (const extension of plugins.flatMap(extensionsOf)) {
    if (!tables.has(extension.base)) {
      throw new CompositionError('TABLE_MISSING', `${extension.plugin} extends ${extension.name}`)
    }
  }
  return tables
}
