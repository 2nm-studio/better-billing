/**
 * Ce qu'un schéma généré doit contenir, sans rien savoir de l'ORM. Les
 * adaptateurs n'ont plus qu'à l'écrire.
 */
import { indexPlugins, sortByDependencies } from '../checks.js'
import { CompositionError } from '../errors.js'
import type { Plugin } from '../plugin.js'
import { describeTables } from './describe.js'
import { indexName } from './index-name.js'
import type { SchemaColumn, SchemaTable, TableDescription } from './port.js'
import type { SchemaOptions, Table } from './table.js'
import { ormNamesOf } from './values.js'

const WORD_END = /(?<end>[a-z0-9])(?<start>[A-Z])/gu
const ACRONYM_END = /(?<end>[A-Z]+)(?<start>[A-Z][a-z])/gu
/** Ce que TypeScript, Prisma et PostgreSQL acceptent tous sans guillemets. */
const IDENTIFIER = /^[A-Za-z]\w*$/u
/** Au-delà, PostgreSQL coupe le nom sans le dire. */
const MAX_LENGTH = 63

const snakeCase = (name: string): string =>
  name.replace(ACRONYM_END, '$<end>_$<start>').replace(WORD_END, '$<end>_$<start>').toLowerCase()

const checked = (name: string): string => {
  if (!IDENTIFIER.test(name)) {
    throw new CompositionError('IDENTIFIER_INVALID', name)
  }
  if (name.length > MAX_LENGTH) {
    throw new CompositionError('IDENTIFIER_TOO_LONG', name)
  }
  return name
}

type Cased = (name: string) => string

type ByName = ReadonlyMap<string, TableDescription>

/** Un lien vers une table non générée reste à la charge de l'application. */
const linkOf = (
  { references }: TableDescription['fields'][string],
  tables: ByName,
): SchemaColumn['references'] => {
  const target = references && tables.get(references.model)
  if (!(references && target) || target.disableMigration) {
    return
  }
  return {
    field: target.fields[references.field]?.column ?? references.field,
    model: target.modelName,
    onDelete: references.onDelete,
    toId: references.field === 'id',
  }
}

const columnsOf = (
  table: Table,
  description: TableDescription,
  tables: ByName,
  cased: Cased,
): readonly SchemaColumn[] => {
  const taken = new Set<string>()
  const tableName = cased(description.modelName)
  // Les champs du plugin dans leur ordre, puis les champs ajoutés.
  return [...Object.keys(table.fields), ...Object.keys(description.added)].flatMap((name) => {
    // `id` n'est pas dans la description : la bibliothèque le remplit, sans renommage.
    const described = description.fields[name]
    const type = described?.type ?? 'id'
    const value = described?.defaultValue
    // Ceux d'un document et d'une référence sont posés par la bibliothèque seule.
    const written = type === 'json' || type === 'ref' || typeof value === 'function'
    return ormNamesOf(type, described?.column ?? name).map((fieldName): SchemaColumn => {
      const columnName = checked(cased(fieldName))
      if (taken.has(columnName)) {
        throw new CompositionError('COLUMN_DUPLICATE', `${table.name}.${columnName}`)
      }
      taken.add(columnName)
      return {
        columnName,
        defaultValue: written || value === null ? undefined : value,
        fieldName: checked(fieldName),
        references: described && linkOf(described, tables),
        required: described?.required ?? true,
        // Les deux colonnes d'une référence sont des textes.
        type: type === 'ref' ? 'string' : type,
        unique:
          described?.unique && type !== 'ref'
            ? indexName(tableName, [columnName], true)
            : undefined,
      }
    })
  })
}

/** Les index à écrire, ceux d'un seul champ compris, avec leurs noms. */
const indexesOf = (
  { fields, indexes }: TableDescription,
  columns: readonly SchemaColumn[],
  tableName: string,
  names: Set<string>,
): SchemaTable['indexes'] => {
  // L'unicité d'une référence porte sur ses deux colonnes : c'est un index.
  const single = Object.entries(fields)
    .filter(([, { index, type, unique }]) => (type === 'ref' ? index || unique : index && !unique))
    .map(([name, { type, unique }]) => ({
      fields: [name],
      name: undefined,
      unique: type === 'ref' && Boolean(unique),
    }))
  return [...single, ...indexes].map((index) => {
    const listed = index.fields.flatMap((field) => {
      const described = fields[field]
      return ormNamesOf(described?.type ?? 'id', described?.column ?? field).map((wanted) =>
        columns.find((column) => column.fieldName === wanted),
      )
    })
    const columnNames = listed.map((column) => column?.columnName ?? '')
    const name = index.name ?? indexName(tableName, columnNames, index.unique)
    if (names.has(name)) {
      throw new CompositionError('INDEX_INVALID', `${name} twice`)
    }
    names.add(checked(name))
    return {
      fieldNames: listed.map((column) => column?.fieldName ?? ''),
      name,
      unique: index.unique,
    }
  })
}

/**
 * Les tables à écrire, avec leurs noms en base : ceux de l'application, en
 * `snake_case` sauf avec `camelCase`.
 */
export const planSchema = (
  plugins: readonly Plugin[],
  {
    camelCase = false,
    schema,
  }: { readonly camelCase?: boolean | undefined; readonly schema?: SchemaOptions | undefined } = {},
): readonly SchemaTable[] => {
  const cased = (name: string): string => (camelCase ? name : snakeCase(name))
  const tables = describeTables(sortByDependencies(indexPlugins(plugins)), schema)
  const byName = new Map([...tables.values()].map((described) => [described.name, described]))
  const taken = new Set<string>()
  const names = new Set<string>()
  return [...tables]
    .filter(([, description]) => !description.disableMigration)
    .map(([table, description]) => {
      const tableName = checked(cased(description.modelName))
      if (taken.has(tableName)) {
        throw new CompositionError('TABLE_DUPLICATE', tableName)
      }
      taken.add(tableName)
      const columns = columnsOf(table, description, byName, cased)
      return {
        columns,
        indexes: indexesOf(description, columns, tableName, names),
        modelName: checked(description.modelName),
        tableName,
      }
    })
}
