/**
 * Réalise le port avec Drizzle. La lecture et l'écriture sont confiées à un
 * adaptateur existant ; aucun de ses types ne sort de ce dossier.
 */
import { drizzleAdapter as engine } from '@better-auth/drizzle-adapter'
import type { Table as DrizzleTable } from 'drizzle-orm'
import { getTableColumns } from 'drizzle-orm'
import type { BillingOptions, GenerateId } from '../database/options.js'
import type { DatabaseAdapter, SchemaColumn, SchemaTable } from '../database/port.js'
import type { FieldType } from '../database/table.js'
import type { OrmColumns } from './engine.js'
import { checkSchema, optionsOf, readerOf, tablesToWrite, writerOf } from './engine.js'

type Provider = 'mysql' | 'pg' | 'sqlite'

/** Comment s'écrit une colonne : `builder('nom', config)chain`. */
interface Spec {
  readonly builder: string
  readonly chain?: string
  readonly config?: string
}

interface Dialect {
  /** Les types qui changent quand la colonne a une valeur par défaut. */
  readonly defaulted?: Dialect['types']
  readonly id: { readonly serial: Spec; readonly text: Spec; readonly uuid?: Spec }
  readonly module: string
  readonly table: string
  readonly types: Readonly<Record<Exclude<FieldType, 'id'>, Spec>>
}

const TEXT: Spec = { builder: 'text' }
const PRIMARY = '.primaryKey()'

const DIALECTS: Readonly<Record<Provider, Dialect>> = {
  mysql: {
    // MySQL refuse une valeur par défaut sur une colonne `text`.
    defaulted: {
      boolean: { builder: 'boolean' },
      enum: { builder: 'varchar', config: '{ length: 255 }' },
      integer: { builder: 'int' },
      string: { builder: 'varchar', config: '{ length: 255 }' },
    },
    id: {
      serial: { builder: 'int', chain: `.autoincrement()${PRIMARY}` },
      text: { builder: 'varchar', chain: PRIMARY, config: '{ length: 36 }' },
    },
    module: 'drizzle-orm/mysql-core',
    table: 'mysqlTable',
    types: {
      boolean: { builder: 'boolean' },
      enum: TEXT,
      integer: { builder: 'int' },
      string: TEXT,
    },
  },
  pg: {
    id: {
      serial: { builder: 'integer', chain: `.generatedByDefaultAsIdentity()${PRIMARY}` },
      text: { ...TEXT, chain: PRIMARY },
      uuid: { builder: 'uuid', chain: `.default(sql\`pg_catalog.gen_random_uuid()\`)${PRIMARY}` },
    },
    module: 'drizzle-orm/pg-core',
    table: 'pgTable',
    types: {
      boolean: { builder: 'boolean' },
      enum: TEXT,
      integer: { builder: 'integer' },
      string: TEXT,
    },
  },
  sqlite: {
    id: {
      serial: {
        builder: 'integer',
        chain: '.primaryKey({ autoIncrement: true })',
        config: "{ mode: 'number' }",
      },
      text: { ...TEXT, chain: PRIMARY },
    },
    module: 'drizzle-orm/sqlite-core',
    table: 'sqliteTable',
    types: {
      boolean: { builder: 'integer', config: "{ mode: 'boolean' }" },
      enum: TEXT,
      integer: { builder: 'integer' },
      string: TEXT,
    },
  },
}

const idOf = ({ id }: Dialect, generateId: GenerateId | undefined): Spec => {
  if (generateId === 'serial') {
    return id.serial
  }
  return generateId === 'uuid' && id.uuid ? id.uuid : id.text
}

const columnLine = ({ columnName, fieldName }: SchemaColumn, spec: Spec): string => {
  const config = spec.config ? `, ${spec.config}` : ''
  return `  ${fieldName}: ${spec.builder}('${columnName}'${config})${spec.chain ?? ''},\n`
}

const literal = (value: boolean | number | string): string =>
  typeof value === 'string'
    ? `'${JSON.stringify(value).slice(1, -1).replaceAll("'", "\\'")}'`
    : String(value)

const HEADER = '// Généré par Better Billing : une nouvelle génération réécrit ce fichier.\n'

/**
 * Le fichier de schéma Drizzle de ces options. `camelCase` garde les noms tels
 * quels en base.
 */
export const drizzleSchema = (
  options: BillingOptions,
  { camelCase, provider }: { readonly camelCase?: boolean; readonly provider: Provider },
): string => {
  const tables = tablesToWrite(options, { camelCase })
  if (tables.length === 0) {
    return HEADER
  }
  const dialect = DIALECTS[provider]
  const id = idOf(dialect, options.advanced?.database?.generateId)
  const builders = new Set([dialect.table])
  const specOf = ({ defaultValue, required, type }: SchemaColumn): Spec => {
    if (type === 'id') {
      builders.add(id.builder)
      return id
    }
    const types = defaultValue === undefined ? undefined : dialect.defaulted
    const spec = (types ?? dialect.types)[type]
    builders.add(spec.builder)
    const notNull = required ? '.notNull()' : ''
    const fallback = defaultValue === undefined ? '' : `.default(${literal(defaultValue)})`
    return { ...spec, chain: `${notNull}${fallback}` }
  }
  const blocks = tables.map(({ columns, modelName, tableName }: SchemaTable) => {
    const lines = columns.map((column) => columnLine(column, specOf(column))).join('')
    return `\nexport const ${modelName} = ${dialect.table}('${tableName}', {\n${lines}})\n`
  })
  const names = [...builders].sort((a, b) => a.localeCompare(b)).join(', ')
  const sql = id.chain?.includes('sql`') ? "import { sql } from 'drizzle-orm'\n" : ''
  return `${HEADER}${sql}import { ${names} } from '${dialect.module}'\n${blocks.join('')}`
}

type Schema = Readonly<Record<string, DrizzleTable>>

const columnsIn = (schema: Schema, model: string): OrmColumns | undefined => {
  const declared = Object.hasOwn(schema, model) ? schema[model] : undefined
  if (!declared) {
    return
  }
  return new Map(
    Object.entries(getTableColumns(declared)).map(([name, column]) => [
      name,
      column.notNull &&
        !column.hasDefault &&
        column.generated === undefined &&
        column.generatedIdentity === undefined,
    ]),
  )
}

export const drizzleAdapter = (
  db: Parameters<typeof engine>[0],
  { provider, schema }: { readonly provider: Provider; readonly schema: Schema },
): DatabaseAdapter => ({
  connect: (tables, settings) => {
    checkSchema(tables, (model) => columnsIn(schema, model), settings)
    const adapter = engine(db, {
      provider,
      schema: { ...schema },
      transaction: true,
    })(optionsOf(tables, settings))

    return {
      ...readerOf(adapter),
      transaction: async (run) => await adapter.transaction(async (tx) => await run(writerOf(tx))),
    }
  },
})
