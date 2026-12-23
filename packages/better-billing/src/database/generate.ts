/**
 * Ce qu'un schéma généré doit contenir, sans rien savoir de l'ORM. Les
 * adaptateurs n'ont plus qu'à l'écrire.
 */
import { indexPlugins, sortByDependencies } from '../checks.js'
import { CompositionError } from '../errors.js'
import type { Plugin } from '../plugin.js'
import { describeTables } from './describe.js'
import type { SchemaColumn, SchemaTable, TableDescription } from './port.js'
import type { Table } from './table.js'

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

const columnsOf = (
  table: Table,
  description: TableDescription,
  cased: (name: string) => string,
): readonly SchemaColumn[] => {
  const taken = new Set<string>()
  // Les champs du plugin dans leur ordre, puis les champs ajoutés.
  return [...Object.keys(table.fields), ...Object.keys(description.added)].map((name) => {
    const described = description.fields[name]
    const value = described?.defaultValue
    const fieldName = described?.column ?? name
    const columnName = checked(cased(fieldName))
    if (taken.has(columnName)) {
      throw new CompositionError('COLUMN_DUPLICATE', `${table.name}.${columnName}`)
    }
    taken.add(columnName)
    // `id` n'est pas dans la description : la bibliothèque le remplit, sans renommage.
    return {
      columnName,
      defaultValue: typeof value === 'function' || value === null ? undefined : value,
      fieldName: checked(fieldName),
      required: described?.required ?? true,
      type: described?.type ?? 'id',
    }
  })
}

/**
 * Les tables à écrire, avec leurs noms en base : ceux de l'application, en
 * `snake_case` sauf avec `camelCase`.
 */
export const planSchema = (
  plugins: readonly Plugin[],
  { camelCase = false }: { readonly camelCase?: boolean | undefined } = {},
): readonly SchemaTable[] => {
  const cased = (name: string): string => (camelCase ? name : snakeCase(name))
  const tables = describeTables(sortByDependencies(indexPlugins(plugins)))
  const taken = new Set<string>()
  return [...tables]
    .filter(([, description]) => !description.disableMigration)
    .map(([table, description]) => {
      const tableName = checked(cased(description.modelName))
      if (taken.has(tableName)) {
        throw new CompositionError('TABLE_DUPLICATE', tableName)
      }
      taken.add(tableName)
      return {
        columns: columnsOf(table, description, cased),
        modelName: checked(description.modelName),
        tableName,
      }
    })
}
