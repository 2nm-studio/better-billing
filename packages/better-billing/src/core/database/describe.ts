import { CompositionError } from '../errors.js'
import { coreTables } from '../events/tables.js'
import type { Plugin } from '../plugin.js'
import { fieldTypeOf } from './additions.js'
import type { Link } from './constraints.js'
import { checkIndexes, checkLinks } from './constraints.js'
import type { AddedField, TableDescription } from './port.js'
import type { AdditionalField, Extension, Field, Reference, SchemaOptions, Table } from './table.js'
import { ormNamesOf } from './values.js'

/** Un champ à décrire, avec le nom de colonne que l'application lui donne. */
interface Source {
  readonly added: AddedField | undefined
  /** Le plugin qui déclare le champ ; absent pour l'application. */
  readonly by: Plugin | undefined
  readonly column: string
  readonly defaultValue: TableDescription['fields'][string]['defaultValue']
  readonly index: boolean | undefined
  readonly name: string
  readonly references: Reference | undefined
  readonly required: boolean
  readonly schema: Field['schema']
  readonly type: Field['type']
  readonly unique: boolean | undefined
}

type Renamed = Readonly<Record<string, string>>

const declaredBy = (
  by: Plugin,
  field: Field,
  name: string,
  renamed: Renamed,
  added: boolean,
): Source => ({
  by,
  added: added
    ? {
        input: field.options?.input ?? true,
        returned: field.options?.returned ?? true,
        values: field.values,
      }
    : undefined,
  column: renamed[name] ?? name,
  defaultValue: field.options?.defaultValue,
  index: field.options?.index,
  name,
  references: field.options?.references,
  required: field.required,
  schema: field.schema,
  type: field.type,
  unique: field.options?.unique,
})

const askedBy = (field: AdditionalField, name: string, renamed: Renamed): Source => ({
  added: {
    input: field.input ?? true,
    returned: field.returned ?? true,
    values: typeof field.type === 'string' ? undefined : field.type,
  },
  by: undefined,
  column: renamed[name] ?? name,
  defaultValue: field.defaultValue,
  index: field.index,
  name,
  references: field.references,
  required: field.required ?? true,
  schema: field.schema,
  type: fieldTypeOf(field.type),
  unique: field.unique,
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
      return fields.map(([name, field]) => declaredBy(plugin, field, name, renamed, true))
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

/** Ce que les types interdisent, redit pour du JavaScript. */
const checkShape = (table: string, source: Source): void => {
  const { index, name, references, schema, type, unique } = source
  const where = `${table}.${name}`
  if (type === 'json' && !schema) {
    throw new CompositionError('FIELD_INVALID', `${where} needs a schema`)
  }
  if (type === 'json' && (index || unique)) {
    throw new CompositionError('INDEX_INVALID', `${where} is a JSON document`)
  }
  if (references && (type === 'json' || type === 'ref')) {
    throw new CompositionError('REFERENCE_INVALID', `${where} cannot reference a table`)
  }
}

const describedField = ({
  column,
  defaultValue,
  index,
  references,
  required,
  schema,
  type,
  unique,
}: Source): TableDescription['fields'][string] => ({
  column,
  defaultValue,
  index,
  references: references && { ...references, onDelete: references.onDelete ?? 'cascade' },
  required,
  schema,
  type,
  unique,
})

/** Les index de la table, ceux des extensions compris, chacun sur ses propres champs. */
const indexesOf = (table: Table, plugins: readonly Plugin[]): TableDescription['indexes'] => {
  const declarations = [
    table,
    ...plugins.flatMap(extensionsOf).filter((extension) => extension.base === table),
  ]
  return declarations.flatMap((declared) => {
    checkIndexes(declared)
    return declared.indexes.map(({ fields, name, unique }) => ({
      fields,
      name,
      unique: unique ?? false,
    }))
  })
}

const describeTable = (
  owner: Plugin,
  table: Table,
  plugins: readonly Plugin[],
): { readonly description: TableDescription; readonly links: readonly Link[] } => {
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
    ...own.map(([name, field]) => declaredBy(owner, field, name, renamed, false)),
    ...plugins.flatMap((plugin) => sourcesFrom(plugin, table)),
    ...asked.map(([name, field]) => askedBy(field, name, renamed)),
  ]
  const names = new Set(['id'])
  const columns = new Set(['id'])
  for (const source of sources) {
    const { column, name, type } = source
    checkShape(table.name, source)
    const taken = ormNamesOf(type, column)
    if (names.has(name) || taken.some((one) => columns.has(one))) {
      throw new CompositionError('COLUMN_DUPLICATE', `${table.name}.${column}`)
    }
    names.add(name)
    for (const one of taken) {
      columns.add(one)
    }
  }
  checkFillable(owner, table, sources)

  const description = {
    added: Object.fromEntries(
      sources.flatMap(({ added, name }) => (added ? [[name, added] as const] : [])),
    ),
    disableMigration: table.disableMigration,
    fields: Object.fromEntries(sources.map((source) => [source.name, describedField(source)])),
    indexes: indexesOf(table, plugins),
    modelName: options.modelName ?? table.name,
    name: table.name,
  }
  const links = sources
    .filter((source) => source.references)
    .map(({ by, name }) => ({ by, field: name, table: table.name }))
  return { description, links }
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
  schema?: SchemaOptions,
): ReadonlyMap<Table, TableDescription> => {
  const tables = new Map<Table, TableDescription>()
  const names = new Set<string>()
  const models = new Set<string>()
  const links: Link[] = []
  const owners = [...plugins, coreTables(plugins, schema)]
  for (const plugin of owners) {
    const { id } = plugin.contract
    checkSchemaOptions(plugin)
    checkTargets(plugin)
    for (const table of tablesOf(plugin)) {
      if (table.plugin !== id) {
        throw new CompositionError('TABLE_NOT_OWNED', `${id} declares ${table.name}`)
      }
      const { description, links: declared } = describeTable(plugin, table, plugins)
      links.push(...declared)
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
  checkLinks(
    links,
    new Map([...tables.values()].map((description) => [description.name, description])),
    new Map([...tables.keys()].map((table) => [table.name, table.plugin])),
  )
  return tables
}
