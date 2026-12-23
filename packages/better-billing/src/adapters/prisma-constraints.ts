/**
 * Les contraintes d'un schéma Prisma : unicité, index et relations. Ce que
 * l'application a déjà écrit n'est jamais réécrit.
 */
import type { produceSchema } from '@mrleebo/prisma-ast'
import type { SchemaColumn, SchemaTable } from '../core/database/port.js'
import type { OnDelete } from '../core/database/table.js'

export type Builder = Parameters<Parameters<typeof produceSchema>[1]>[0]

/** Une table à écrire et le modèle Prisma qui la porte. */
export interface Target extends SchemaTable {
  /** Le modèle était dans le schéma de l'application. */
  readonly found: boolean
  readonly model: string
}

const ACTIONS = {
  cascade: 'Cascade',
  'no action': 'NoAction',
  restrict: 'Restrict',
  'set default': 'SetDefault',
  'set null': 'SetNull',
} as const satisfies Record<OnDelete, string>

const ID_SUFFIX = /(?<=.)Id$/u
/** Un attribut ajouté dans la même passe porte ses arguments dans son nom. */
const ATTRIBUTE_UNIQUE = /^(?:unique|id)(?:\(|$)/u

const property = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined

const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])

const clientName = (model: string): string => model.charAt(0).toLowerCase() + model.slice(1)

const propertiesOf = (builder: Builder, model: string): readonly unknown[] =>
  listOf(builder.findByType('model', { name: model })?.properties)

const fieldsOf = (builder: Builder, model: string): readonly unknown[] =>
  propertiesOf(builder, model).filter((entry) => property(entry, 'type') === 'field')

const hasField = (builder: Builder, model: string, name: string): boolean =>
  fieldsOf(builder, model).some((field) => property(field, 'name') === name)

/** Les champs que désigne un attribut : `[a, b]` ou `fields: [a, b]`. */
const namedBy = (attribute: unknown): readonly string[] => {
  const values = listOf(property(attribute, 'args')).map((argument) => property(argument, 'value'))
  const keyed = values.find((value) => property(value, 'key') === 'fields')
  const array = keyed ? property(keyed, 'value') : values[0]
  return listOf(property(array, 'args')).map((entry) =>
    typeof entry === 'string' ? entry : String(property(entry, 'name')),
  )
}

/** Les champs de ce modèle qui ont déjà une relation. */
const linkedIn = (builder: Builder, model: string): ReadonlySet<string> =>
  new Set(
    fieldsOf(builder, model)
      .flatMap((field) => listOf(property(field, 'attributes')))
      .filter((attribute) => property(attribute, 'name') === 'relation')
      .flatMap(namedBy),
  )

const signature = (unique: boolean, fields: readonly string[]): string =>
  `${unique ? 'unique' : 'index'}:${fields.join(',')}`

/** Les unicités et les index que ce modèle déclare déjà. */
const constraintsIn = (builder: Builder, model: string): ReadonlySet<string> => {
  const onFields = fieldsOf(builder, model).flatMap((field) =>
    listOf(property(field, 'attributes'))
      .map((attribute) => property(attribute, 'name'))
      .filter((name) => ATTRIBUTE_UNIQUE.test(String(name)))
      .map(() => signature(true, [String(property(field, 'name'))])),
  )
  const onModel = propertiesOf(builder, model)
    .filter((entry) => property(entry, 'type') === 'attribute')
    .map((entry) => signature(property(entry, 'name') !== 'index', namedBy(entry)))
  return new Set([...onFields, ...onModel])
}

/** Les index manquants, et l'unicité d'un champ que l'application avait déjà. */
export const addIndexes = (builder: Builder, target: Target): boolean => {
  const declared = constraintsIn(builder, target.model)
  const unique = target.columns
    .filter((column) => column.unique)
    .map((column) => ({ fieldNames: [column.fieldName], name: column.unique, unique: true }))
  const missing = [...unique, ...target.indexes].filter(
    (index) =>
      !(
        declared.has(signature(index.unique, index.fieldNames)) ||
        declared.has(signature(true, index.fieldNames))
      ),
  )
  for (const index of missing) {
    const kind = index.unique ? 'unique' : 'index'
    builder
      .model(target.model)
      .blockAttribute(`${kind}([${index.fieldNames.join(', ')}], map: "${index.name}")`)
  }
  return missing.length > 0
}

const addRelation = (
  builder: Builder,
  source: Target,
  target: Target,
  column: SchemaColumn,
  ambiguous: boolean,
): boolean => {
  const { fieldName, references, required, unique } = column
  if (!references || linkedIn(builder, source.model).has(fieldName)) {
    return false
  }
  const short = ID_SUFFIX.test(fieldName) ? fieldName.replace(ID_SUFFIX, '') : `${fieldName}_link`
  const forward = hasField(builder, source.model, short) ? `${fieldName}_link` : short
  const plain = clientName(source.model)
  const named = ambiguous || hasField(builder, target.model, plain)
  const back = named ? `${plain}_${forward}` : plain
  const label = named ? `"${source.model}_${forward}", ` : ''

  builder
    .model(source.model)
    .field(forward, required ? target.model : `${target.model}?`)
    .attribute(
      `relation(${label}fields: [${fieldName}], references: [${references.field}], onDelete: ${ACTIONS[references.onDelete]})`,
    )
  const reverse = builder
    .model(target.model)
    .field(back, unique ? `${source.model}?` : `${source.model}[]`)
  if (named) {
    reverse.attribute(`relation("${source.model}_${forward}")`)
  }
  return true
}

/** Les relations manquantes, des deux côtés. */
export const addRelations = (builder: Builder, targets: readonly Target[]): boolean => {
  const links = targets.flatMap((source) =>
    source.columns.flatMap((column) => {
      const target = targets.find((table) => table.modelName === column.references?.model)
      return target ? [{ column, source, target }] : []
    }),
  )
  const pair = (a: string, b: string): string =>
    [a, b].sort((left, right) => left.localeCompare(right)).join(' ')
  const between = links.map(({ source, target }) => pair(source.model, target.model))
  let added = false
  for (const [position, { column, source, target }] of links.entries()) {
    const own = between[position]
    // Deux relations entre les mêmes modèles doivent être nommées.
    const ambiguous = source === target || between.filter((other) => other === own).length > 1
    added = addRelation(builder, source, target, column, ambiguous) || added
  }
  return added
}
