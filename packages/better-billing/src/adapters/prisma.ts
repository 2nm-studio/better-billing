/**
 * Réalise le port avec Prisma. La lecture et l'écriture sont confiées à un
 * adaptateur existant ; aucun de ses types ne sort de ce dossier.
 */
import { prismaAdapter as engine } from '@better-auth/prisma-adapter'
import { produceSchema } from '@mrleebo/prisma-ast'
import type { BillingOptions, GenerateId } from '../database/options.js'
import type { DatabaseAdapter, SchemaColumn } from '../database/port.js'
import type { FieldType } from '../database/table.js'
import { CompositionError } from '../errors.js'
import type { OrmColumns } from './engine.js'
import { checkSchema, optionsOf, readerOf, tablesToWrite, writerOf } from './engine.js'
import type { Builder, Target } from './prisma-constraints.js'
import { addIndexes, addRelations } from './prisma-constraints.js'

type Provider = 'mysql' | 'postgresql' | 'sqlite'

const TYPES = {
  boolean: 'Boolean',
  enum: 'String',
  id: 'String',
  integer: 'Int',
  string: 'String',
} as const satisfies Record<FieldType, string>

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

const attributesOf = (
  { columnName, defaultValue, fieldName, references, type, unique }: SchemaColumn,
  generateId: GenerateId | undefined,
  provider: Provider,
): string[] => {
  const uuid = references?.toId && generateId === 'uuid' && provider === 'postgresql'
  const plain = [
    ...(defaultValue === undefined ? [] : [`default(${JSON.stringify(defaultValue)})`]),
    ...(unique ? [`unique(map: "${unique}")`] : []),
    ...(uuid ? ['db.Uuid'] : []),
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
  { columns, found, model }: Target,
  generateId: GenerateId | undefined,
  provider: Provider,
): boolean => {
  const existing = found ? builder.findByType('model', { name: model }) : null
  const missing = columns.filter(
    ({ fieldName }) =>
      !(existing && builder.findByType('field', { name: fieldName, within: existing.properties })),
  )
  for (const column of missing) {
    const field = builder.model(model).field(column.fieldName, typeOf(column, generateId))
    // L'unicité d'un champ neuf s'écrit sur lui.
    for (const attribute of attributesOf(column, generateId, provider)) {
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

/** Le client expose le modèle `Transaction` sous `transaction`. */
const clientName = (model: string): string => model.charAt(0).toLowerCase() + model.slice(1)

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

export const prismaAdapter = (
  client: Parameters<typeof engine>[0],
  { provider }: { readonly provider: Provider },
): DatabaseAdapter => ({
  connect: (tables, settings) => {
    checkSchema(tables, (model) => modelsOf(client).get(clientName(model)), settings)
    const adapter = engine(client, { provider, transaction: true })(optionsOf(tables, settings))

    return {
      ...readerOf(adapter),
      transaction: async (run) => await adapter.transaction(async (tx) => await run(writerOf(tx))),
    }
  },
})
