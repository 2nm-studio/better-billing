/** Réalise le port avec Prisma, et complète le schéma. */
import { getSchema, produceSchema } from '@mrleebo/prisma-ast'
import type { BillingOptions, GenerateId } from '../core/database/options.js'
import type { DatabaseAdapter, SchemaColumn, SchemaTable } from '../core/database/port.js'
import type { FieldType } from '../core/database/table.js'
import { CompositionError } from '../core/errors.js'
import type { Misfit, OrmColumns } from './engine.js'
import { checkSchema, isKeyed, tablesToWrite } from './engine.js'
import type { Builder, Target } from './prisma-constraints.js'
import { addIndexes, addRelations } from './prisma-constraints.js'
import { clientName, isClient, prismaDriver } from './prisma-driver.js'
import { storeOf } from './store.js'

type Provider = 'mysql' | 'postgresql' | 'sqlite'

const TYPES = {
  bigint: 'BigInt',
  boolean: 'Boolean',
  date: 'DateTime',
  enum: 'String',
  id: 'String',
  integer: 'Int',
  json: 'Json',
  string: 'String',
  timestamp: 'DateTime',
} as const satisfies Record<Exclude<FieldType, 'ref'>, string>

/** Prisma n'accepte pour un `DateTime` qu'un instant complet. */
const defaultOf = ({ defaultValue, type }: SchemaColumn): string => {
  if (type === 'date') {
    return JSON.stringify(`${String(defaultValue)}T00:00:00Z`)
  }
  if (type === 'timestamp') {
    return JSON.stringify(new Date(String(defaultValue)).toISOString())
  }
  return JSON.stringify(defaultValue)
}

/** Un schéma neuf ; l'application y complète `generator` et `datasource`. */
const emptySchema = (provider: Provider): string =>
  `generator client {\n  provider = "prisma-client"\n}\n\ndatasource db {\n  provider = "${provider}"\n}\n`

const typeOf = (
  { references, required, type }: SchemaColumn,
  generateId: GenerateId | undefined,
): string => {
  if (type === 'id') {
    return generateId === 'serial' ? 'Int' : TYPES.id
  }
  const scalar = references?.toId && generateId === 'serial' ? 'Int' : TYPES[type]
  return required ? scalar : `${scalar}?`
}

const idAttributes = (generateId: GenerateId | undefined, provider: Provider): string[] => {
  if (generateId === 'serial') {
    return ['id', 'default(autoincrement())']
  }
  if (generateId === 'uuid' && provider === 'postgresql') {
    return ['id', 'default(dbgenerated("pg_catalog.gen_random_uuid()"))', 'db.Uuid']
  }
  return ['id']
}

/**
 * Sans précision, Prisma écrit un texte en `varchar(191)` sur MySQL : trop court
 * pour un événement. Une colonne indexée ou avec une valeur fixe garde une
 * longueur, la même qu'avec Drizzle.
 */
const mysqlText = (column: SchemaColumn, table: SchemaTable): string[] => {
  const { defaultValue, references, type } = column
  if (type !== 'string' || references?.toId) {
    return []
  }
  return [isKeyed(column, table) || defaultValue !== undefined ? 'db.VarChar(255)' : 'db.Text']
}

const attributesOf = (
  column: SchemaColumn,
  table: SchemaTable,
  generateId: GenerateId | undefined,
  provider: Provider,
): string[] => {
  const { columnName, defaultValue, fieldName, references, type, unique } = column
  const uuid = references?.toId && generateId === 'uuid' && provider === 'postgresql'
  const plain = [
    ...(defaultValue === undefined ? [] : [`default(${defaultOf(column)})`]),
    ...(unique ? [`unique(map: "${unique}")`] : []),
    ...(uuid ? ['db.Uuid'] : []),
    // SQLite n'a pas de type pour un jour seul.
    ...(type === 'date' && provider !== 'sqlite' ? ['db.Date'] : []),
    ...(provider === 'mysql' ? mysqlText(column, table) : []),
  ]
  const attributes = type === 'id' ? idAttributes(generateId, provider) : plain
  return fieldName === columnName ? attributes : [...attributes, `map("${columnName}")`]
}

/** La remise en forme sépare un `///` de ce qu'il documente ; Prisma l'oublie alors. */
const DETACHED_DOC = /^(?<doc>[ \t]*\/\/\/[^\n]*)\n(?:[ \t]*\n)+/gmu

const capitalize = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1)

/** Le modèle, créé au besoin, et les colonnes qui lui manquent. */
const addColumns = (
  builder: Builder,
  target: Target,
  generateId: GenerateId | undefined,
  provider: Provider,
): boolean => {
  const { columns, found, model } = target
  const existing = found ? builder.findByType('model', { name: model }) : null
  const missing = columns.filter(
    ({ fieldName }) =>
      !(existing && builder.findByType('field', { name: fieldName, within: existing.properties })),
  )
  for (const column of missing) {
    const field = builder.model(model).field(column.fieldName, typeOf(column, generateId))
    // L'unicité d'un champ neuf s'écrit sur lui.
    for (const attribute of attributesOf(column, target, generateId, provider)) {
      field.attribute(attribute)
    }
  }
  return missing.length > 0
}

/**
 * Le schéma Prisma complété des tables de ces options : les modèles absents sont
 * ajoutés, les modèles présents reçoivent les champs qui leur manquent, et rien
 * d'autre n'y change. Sans `schema`, un fichier neuf.
 */
export const prismaSchema = (
  options: BillingOptions,
  { provider, schema }: { readonly provider: Provider; readonly schema?: string },
): string => {
  const tables = tablesToWrite(options)
  const generateId = options.advanced?.database?.generateId
  const source = schema ?? emptySchema(provider)
  let added = false

  const completed = produceSchema(source, (builder) => {
    const targets = tables.map((table): Target => {
      const { modelName } = table
      const found =
        builder.findByType('model', { name: capitalize(modelName) }) ??
        builder.findByType('model', { name: modelName })
      return { ...table, found: Boolean(found), model: found?.name ?? capitalize(modelName) }
    })
    for (const target of targets) {
      added = addColumns(builder, target, generateId, provider) || added
    }
    added = addRelations(builder, targets) || added
    for (const target of targets) {
      added = addIndexes(builder, target) || added
      // Le nom en base d'un modèle présent reste celui de l'application.
      if (!target.found && target.model !== target.tableName) {
        builder.model(target.model).blockAttribute(`map("${target.tableName}")`)
      }
    }
  })

  // Rien à ajouter : le texte reçu est rendu tel quel, sans remise en forme.
  return added || schema === undefined ? completed.replace(DETACHED_DOC, '$<doc>\n') : source
}

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null

const property = (value: unknown, key: string): unknown =>
  isObject(value) ? Reflect.get(value, key) : undefined

/**
 * Un champ dont le client ne dit pas s'il est obligatoire est tenu pour
 * facultatif : on signale alors un manque, jamais une colonne en trop.
 */
const columnsOf = (fields: unknown): OrmColumns => {
  const scalars = (Array.isArray(fields) ? fields : []).filter(
    (field) => property(field, 'kind') !== 'object',
  )
  return new Map(
    scalars.map((field) => [
      String(property(field, 'name')),
      property(field, 'isRequired') === true &&
        property(field, 'hasDefaultValue') !== true &&
        property(field, 'isUpdatedAt') !== true,
    ]),
  )
}

/** Les modèles que porte le client généré, partie que Prisma ne documente pas. */
const modelsOf = (client: unknown): ReadonlyMap<string, OrmColumns> => {
  const models = property(property(client, '_runtimeDataModel'), 'models')
  if (!isObject(models)) {
    throw new CompositionError('SCHEMA_MISMATCH', 'cannot read the models of the Prisma client')
  }
  return new Map(
    Object.entries(models).map(([model, description]) => [
      clientName(model),
      columnsOf(property(description, 'fields')),
    ]),
  )
}

/** Les champs `@db.Timestamptz`, lus dans le schéma que le client porte. */
const zonedFields = (client: unknown): ReadonlySet<string> => {
  const source = property(property(client, '_engineConfig'), 'inlineSchema')
  if (typeof source !== 'string') {
    return new Set()
  }
  return new Set(
    getSchema(source).list.flatMap((block) =>
      block.type === 'model'
        ? block.properties.flatMap((field) =>
            field.type === 'field' &&
            field.attributes?.some(
              (attribute) => attribute.group === 'db' && attribute.name === 'Timestamptz',
            )
              ? [`${clientName(block.name)}.${field.name}`]
              : [],
          )
        : [],
    ),
  )
}

/** Avec `timestamptz`, Prisma décale l'instant selon le fuseau de la connexion. */
const misfitIn = (client: unknown): Misfit => {
  let zoned: ReadonlySet<string> | undefined
  return (model, column, type) => {
    if (type !== 'timestamp') {
      return
    }
    zoned ??= zonedFields(client)
    if (zoned.has(`${clientName(model)}.${column}`)) {
      return 'an instant cannot be `@db.Timestamptz` with Prisma'
    }
  }
}

export const prismaAdapter = (
  client: object,
  { provider }: { readonly provider: Provider },
): DatabaseAdapter => ({
  connect: (tables, settings) => {
    const columns = (model: string) => modelsOf(client).get(clientName(model))
    checkSchema(tables, columns, settings, misfitIn(client))
    if (!isClient(client)) {
      throw new CompositionError('SCHEMA_MISMATCH', 'the object given is not a Prisma client')
    }
    return storeOf(tables, settings, prismaDriver(client, client, provider))
  },
})
