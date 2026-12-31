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
import { longForeignKeyName } from '../core/database/index-name.js'
import type { BillingOptions, GenerateId } from '../core/database/options.js'
import type { DatabaseAdapter, SchemaColumn, SchemaTable } from '../core/database/port.js'
import type { Field, FieldOptions, FieldType, Value } from '../core/database/table.js'
import { CompositionError } from '../core/errors.js'
import type { DrizzleContext, RepositoryPiece, RepositoryTables } from '../core/repository.js'
import type { Provider } from './drizzle-driver.js'
import { drizzleDriver, isDatabase } from './drizzle-driver.js'
import type { Misfit, OrmColumns } from './engine.js'
import { checkSchema, isKeyed, tablesToWrite } from './engine.js'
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
  readonly constrained?: Partial<Dialect['types']>
  /** Les types qui changent quand la colonne a une valeur par défaut. */
  readonly defaulted?: Partial<Dialect['types']>
  readonly id: { readonly serial: Spec; readonly text: Spec; readonly uuid?: Spec }
  readonly module: string
  readonly table: string
  readonly types: Readonly<Record<Exclude<FieldType, 'id' | 'ref'>, Spec>>
}

const TEXT: Spec = { builder: 'text' }
const PRIMARY = '.primaryKey()'
const INTEGER_64: Spec = { builder: 'bigint', config: "{ mode: 'bigint' }" }
const DAY: Spec = { builder: 'date', config: "{ mode: 'string' }" }
/** MySQL ne contraint pas une colonne `text`, ni ne lui donne de valeur par défaut. */
const KEYED_TEXT: Spec = { builder: 'varchar', config: '{ length: 255 }' }

const DIALECTS: Readonly<Record<Provider, Dialect>> = {
  mysql: {
    anyColumn: 'AnyMySqlColumn',
    constrained: { enum: KEYED_TEXT, string: KEYED_TEXT },
    defaulted: { enum: KEYED_TEXT, string: KEYED_TEXT },
    id: {
      serial: { builder: 'int', chain: `.autoincrement()${PRIMARY}` },
      text: { builder: 'varchar', chain: PRIMARY, config: '{ length: 36 }' },
    },
    module: 'drizzle-orm/mysql-core',
    table: 'mysqlTable',
    types: {
      bigint: INTEGER_64,
      boolean: { builder: 'boolean' },
      date: DAY,
      enum: TEXT,
      integer: { builder: 'int' },
      json: { builder: 'json' },
      string: TEXT,
      // `timestamp` s'arrête en 2038 ; sans précision, MySQL arrondit à la seconde.
      timestamp: { builder: 'datetime', config: '{ fsp: 3 }' },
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
      bigint: INTEGER_64,
      boolean: { builder: 'boolean' },
      date: DAY,
      enum: TEXT,
      integer: { builder: 'integer' },
      json: { builder: 'jsonb' },
      string: TEXT,
      // Sans fuseau, et rempli en UTC : les deux ORM y lisent le même instant.
      timestamp: { builder: 'timestamp', config: '{ precision: 3 }' },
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
      bigint: { builder: 'integer' },
      boolean: { builder: 'integer', config: "{ mode: 'boolean' }" },
      date: TEXT,
      enum: TEXT,
      integer: { builder: 'integer' },
      json: { builder: 'text', config: "{ mode: 'json' }" },
      string: TEXT,
      timestamp: { builder: 'integer', config: "{ mode: 'timestamp_ms' }" },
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

const literal = (value: boolean | number | string): string =>
  typeof value === 'string'
    ? `'${JSON.stringify(value).slice(1, -1).replaceAll("'", "\\'")}'`
    : String(value)

/** La valeur par défaut, telle que la colonne de ce type l'attend. */
const defaultCode = (
  type: FieldType,
  value: boolean | number | string,
  provider: Provider,
): string => {
  // Un `5n` ne passe pas dans les instantanés de drizzle-kit.
  if (type === 'bigint' && provider !== 'sqlite') {
    return `sql\`${value}\``
  }
  if (type === 'timestamp') {
    return `new Date(${literal(new Date(String(value)).toISOString())})`
  }
  return literal(value)
}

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
  return schemaFile(tables, provider, options.advanced?.database?.generateId)
}

const schemaFile = (
  tables: readonly SchemaTable[],
  provider: Provider,
  generateId: GenerateId | undefined,
): string => {
  const dialect = DIALECTS[provider]
  const id = idOf(dialect, generateId)
  const builders = new Set([dialect.table])
  const types = new Set<string>()

  /** Une clé au nom trop long se déclare avec la table, seul endroit où la nommer. */
  const namedKeyOf = (
    { columnName, fieldName, references }: SchemaColumn,
    { tableName }: SchemaTable,
  ): { readonly line: string } | undefined => {
    const target = references && tables.find((table) => table.modelName === references.model)
    if (!(references && target)) {
      return
    }
    const name = longForeignKeyName(
      { column: columnName, table: tableName },
      { column: references.field, table: target.tableName },
    )
    if (!name) {
      return
    }
    builders.add('foreignKey')
    const columns = `columns: [table.${fieldName}], foreignColumns: [${references.model}.${references.field}]`
    return {
      line: `  foreignKey({ name: '${name}', ${columns} }).onDelete('${references.onDelete}'),\n`,
    }
  }

  const referenceOf = (column: SchemaColumn, table: SchemaTable, position: number): string => {
    const { columnName, references, unique } = column
    const { modelName, tableName } = table
    const own =
      unique === `${tableName}_${columnName}_unique` ? '.unique()' : `.unique('${unique}')`
    const constraint = unique ? own : ''
    if (!references || namedKeyOf(column, table)) {
      return constraint
    }
    const target = tables.findIndex((other) => other.modelName === references.model)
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
    let kinds = isKeyed(column, table) ? dialect.constrained : undefined
    kinds ??= defaultValue === undefined ? undefined : dialect.defaulted
    const spec = references?.toId
      ? idLink(dialect, generateId)
      : (kinds?.[type] ?? dialect.types[type])
    builders.add(spec.builder)
    const notNull = required ? '.notNull()' : ''
    const fallback =
      defaultValue === undefined
        ? ''
        : `.default(${defaultCode(type, defaultValue as boolean | number | string, provider)})`
    const constraints = referenceOf(column, table, position)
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
    const extras = [
      ...columns.flatMap((column) => namedKeyOf(column, table)?.line ?? []),
      ...indexes.map(indexLine),
    ]
    const extra = extras.length === 0 ? '' : `, (table) => [\n${extras.join('')}]`
    return `\nexport const ${modelName} = ${dialect.table}('${tableName}', {\n${lines}}${extra})\n`
  })
  const listed = (names: ReadonlySet<string>) =>
    [...names].sort((a, b) => a.localeCompare(b)).join(', ')
  const sql = [id.chain ?? '', ...blocks].some((code) => code.includes('sql`'))
    ? "import { sql } from 'drizzle-orm'\n"
    : ''
  const typed =
    types.size === 0 ? '' : `import type { ${listed(types)} } from '${dialect.module}'\n`
  return `${HEADER}${sql}${typed}import { ${listed(builders)} } from '${dialect.module}'\n${blocks.join('')}`
}

/** Une référence a deux colonnes : `…Type` et `…Id`. */
type ColumnNames<F> = {
  [Name in keyof F & string]: F[Name] extends Field<Value, boolean, FieldOptions, 'ref'>
    ? `${Name}Id` | `${Name}Type`
    : Name
}[keyof F & string]

export interface DrizzleContextOf<Tables extends RepositoryTables, Db, Table, Column> {
  readonly columns: {
    readonly [Alias in keyof Tables]: {
      readonly [Name in ColumnNames<Tables[Alias]['fields']>]: Column
    }
  }
  readonly db: Db
  readonly tables: { readonly [Alias in keyof Tables]: Table }
}

declare module '../core/repository.js' {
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

const MILLISECONDS = /^datetime\([3-6]\)/u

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

/** Les colonnes qui rendraient une autre valeur que celle écrite. */
const misfitIn =
  (schema: Schema, provider: Provider): Misfit =>
  (model, name, type) => {
    const declared = schema[model]
    const column = declared && getTableColumns(declared)[name]
    if (!column) {
      return
    }
    if (type === 'date' && column.dataType !== 'string') {
      return "a day needs a string column, `mode: 'string'`"
    }
    if (type !== 'timestamp') {
      return
    }
    if (column.dataType !== 'date') {
      return 'an instant needs a column that gives a `Date`'
    }
    // Le type `timestamp` de MySQL s'arrête en 2038.
    if (provider === 'mysql' && !MILLISECONDS.test(column.getSQLType())) {
      return 'an instant needs `datetime` with `fsp: 3`'
    }
  }

export const drizzleAdapter = (
  db: object,
  { provider, schema }: { readonly provider: Provider; readonly schema: Schema },
): DatabaseAdapter => ({
  connect: (tables, settings) => {
    const columns = (model: string) => columnsIn(schema, model)
    checkSchema(tables, columns, settings, misfitIn(schema, provider))
    if (!isDatabase(db)) {
      throw new CompositionError('SCHEMA_MISMATCH', 'the object given is not a Drizzle database')
    }
    return storeOf(tables, settings, drizzleDriver(db, provider, schema))
  },
})
