/** Réalise le port avec Drizzle, et écrit le fichier de schéma. */
import type { Table as DrizzleTable } from 'drizzle-orm'
import { getTableColumns } from 'drizzle-orm'
import type {
  MySqlColumn,
  MySqlDatabase,
  MySqlQueryResultHKT,
  MySqlTable,
  PreparedQueryHKTBase,
} from 'drizzle-orm/mysql-core'
import type { PgColumn, PgDatabase, PgQueryResultHKT, PgTable } from 'drizzle-orm/pg-core'
import type { BillingOptions, GenerateId } from '../database/options.js'
import type { DatabaseAdapter, SchemaColumn, SchemaTable } from '../database/port.js'
import type { FieldType } from '../database/table.js'
import { CompositionError } from '../errors.js'
import type { DrizzleContext, RepositoryPiece, RepositoryTables } from '../repository.js'
import type { Provider } from './drizzle-driver.js'
import { drizzleDriver, isDatabase } from './drizzle-driver.js'
import type { OrmColumns } from './engine.js'
import { checkSchema, tablesToWrite } from './engine.js'
import { storeOf } from './store.js'

/** Comment s'écrit une colonne : `builder('nom', config)chain`. */
interface Spec {
  readonly builder: string
  readonly chain?: string | undefined
  readonly config?: string | undefined
}

interface Dialect {
  /** Le type qu'un lien vers sa propre table, ou vers une table suivante, doit annoncer. */
  readonly anyColumn: string
  /** Les types qui changent quand la colonne porte une contrainte. */
  readonly constrained?: Dialect['types']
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
    anyColumn: 'AnyMySqlColumn',
    // MySQL ne contraint pas une colonne `text`.
    constrained: {
      boolean: { builder: 'boolean' },
      enum: { builder: 'varchar', config: '{ length: 255 }' },
      integer: { builder: 'int' },
      string: { builder: 'varchar', config: '{ length: 255 }' },
    },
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
    anyColumn: 'AnyPgColumn',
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
    anyColumn: 'AnySQLiteColumn',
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

/** `uuid` et `serial` changent aussi le type des colonnes qui visent un identifiant. */
const idLink = ({ id }: Dialect, generateId: GenerateId | undefined): Spec => {
  if (generateId === 'serial') {
    return { builder: id.serial.builder, config: id.serial.config }
  }
  const spec = generateId === 'uuid' && id.uuid ? id.uuid : id.text
  return { builder: spec.builder, config: spec.config }
}

const isConstrained = (column: SchemaColumn, { indexes }: SchemaTable): boolean =>
  column.unique !== undefined ||
  column.references !== undefined ||
  indexes.some((index) => index.fieldNames.includes(column.fieldName))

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
  return schemaFile(tables, DIALECTS[provider], options.advanced?.database?.generateId)
}

const schemaFile = (
  tables: readonly SchemaTable[],
  dialect: Dialect,
  generateId: GenerateId | undefined,
): string => {
  const id = idOf(dialect, generateId)
  const builders = new Set([dialect.table])
  const types = new Set<string>()

  const referenceOf = (
    { references, unique }: SchemaColumn,
    { modelName, tableName }: SchemaTable,
    position: number,
    columnName: string,
  ): string => {
    const own =
      unique === `${tableName}_${columnName}_unique` ? '.unique()' : `.unique('${unique}')`
    const constraint = unique ? own : ''
    if (!references) {
      return constraint
    }
    const target = tables.findIndex((table) => table.modelName === references.model)
    // Sans annonce, TypeScript ne sait pas typer deux tables qui se désignent.
    const annotated = references.model === modelName || target > position
    if (annotated) {
      types.add(dialect.anyColumn)
    }
    const returns = annotated ? `: ${dialect.anyColumn}` : ''
    const link = `.references(()${returns} => ${references.model}.${references.field}, { onDelete: '${references.onDelete}' })`
    return `${constraint}${link}`
  }

  const specOf = (column: SchemaColumn, table: SchemaTable, position: number): Spec => {
    const { defaultValue, references, required, type } = column
    if (type === 'id') {
      builders.add(id.builder)
      return id
    }
    let kinds = isConstrained(column, table) ? dialect.constrained : undefined
    kinds ??= defaultValue === undefined ? undefined : dialect.defaulted
    const spec = references?.toId ? idLink(dialect, generateId) : (kinds ?? dialect.types)[type]
    builders.add(spec.builder)
    const notNull = required ? '.notNull()' : ''
    const fallback = defaultValue === undefined ? '' : `.default(${literal(defaultValue)})`
    const constraints = referenceOf(column, table, position, column.columnName)
    return { ...spec, chain: `${notNull}${fallback}${constraints}` }
  }

  const indexLine = ({ fieldNames, name, unique }: SchemaTable['indexes'][number]): string => {
    const builder = unique ? 'uniqueIndex' : 'index'
    builders.add(builder)
    const listed = fieldNames.map((field) => `table.${field}`).join(', ')
    return `  ${builder}('${name}').on(${listed}),\n`
  }

  const blocks = tables.map((table, position) => {
    const { columns, indexes, modelName, tableName } = table
    const lines = columns
      .map((column) => columnLine(column, specOf(column, table, position)))
      .join('')
    const extra = indexes.length === 0 ? '' : `, (table) => [\n${indexes.map(indexLine).join('')}]`
    return `\nexport const ${modelName} = ${dialect.table}('${tableName}', {\n${lines}}${extra})\n`
  })
  const listed = (names: ReadonlySet<string>) =>
    [...names].sort((a, b) => a.localeCompare(b)).join(', ')
  const sql = id.chain?.includes('sql`') ? "import { sql } from 'drizzle-orm'\n" : ''
  const typed =
    types.size === 0 ? '' : `import type { ${listed(types)} } from '${dialect.module}'\n`
  return `${HEADER}${sql}${typed}import { ${listed(builders)} } from '${dialect.module}'\n${blocks.join('')}`
}

export interface DrizzleContextOf<Tables extends RepositoryTables, Db, Table, Column> {
  readonly columns: {
    readonly [Alias in keyof Tables]: {
      readonly [Name in keyof Tables[Alias]['fields']]: Column
    }
  }
  readonly db: Db
  readonly tables: { readonly [Alias in keyof Tables]: Table }
}

declare module '../repository.js' {
  interface DrizzleContexts<Tables extends RepositoryTables> {
    readonly mysql: DrizzleContextOf<
      Tables,
      MySqlDatabase<MySqlQueryResultHKT, PreparedQueryHKTBase>,
      MySqlTable,
      MySqlColumn
    >
    readonly pg: DrizzleContextOf<Tables, PgDatabase<PgQueryResultHKT>, PgTable, PgColumn>
  }
}

/**
 * Ce que reçoit le code Drizzle d'un repository : la base ou la transaction,
 * vos tables, et vos colonnes sous les noms du plugin. Le code d'un repository
 * le reçoit sans annotation ; ce type sert à vos propres fonctions.
 */
export type DrizzleRepositoryContext<R extends Pick<RepositoryPiece, 'tables'>> = DrizzleContext<
  R['tables']
>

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
  db: object,
  { provider, schema }: { readonly provider: Provider; readonly schema: Schema },
): DatabaseAdapter => ({
  connect: (tables, settings) => {
    checkSchema(tables, (model) => columnsIn(schema, model), settings)
    if (!isDatabase(db)) {
      throw new CompositionError('SCHEMA_MISMATCH', 'the object given is not a Drizzle database')
    }
    return storeOf(tables, settings, drizzleDriver(db, provider, schema))
  },
})
