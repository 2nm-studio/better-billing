/** Les index et les liens : refusés au démarrage quand la base ne pourrait pas les tenir. */
import { CompositionError } from '../errors.js'
import type { Plugin } from '../plugin.js'
import type { TableDescription } from './port.js'
import type { Declared } from './table.js'

const MAX_INDEX_FIELDS = 16

export const checkIndexes = ({ fields, indexes, name }: Declared): void => {
  for (const index of indexes) {
    const listed: readonly string[] = index.fields
    const refused =
      listed.length === 0 ||
      listed.length > MAX_INDEX_FIELDS ||
      new Set(listed).size !== listed.length ||
      // Une base ne traite pas l'absence de valeur comme une autre : pas d'unicité sur elle.
      listed.some(
        (field) =>
          !fields[field] ||
          fields[field].type === 'json' ||
          (index.unique && !fields[field].required),
      )
    if (refused) {
      throw new CompositionError('INDEX_INVALID', `${name} (${listed.join(', ')})`)
    }
  }
}

/** Un lien déclaré : par qui, et depuis quel champ. */
export interface Link {
  /** Absent : l'application, qui peut viser toute table composée. */
  readonly by: Plugin | undefined
  readonly field: string
  readonly table: string
}

const isUnique = ({ fields, indexes }: TableDescription, field: string): boolean =>
  field === 'id' ||
  fields[field]?.unique === true ||
  indexes.some((index) => index.unique && index.fields.length === 1 && index.fields[0] === field)

const checkLink = (
  link: Link,
  tables: ReadonlyMap<string, TableDescription>,
  owners: ReadonlyMap<string, string>,
): void => {
  const source = tables.get(link.table)?.fields[link.field]
  const references = source?.references
  if (!(source && references)) {
    return
  }
  const where = `${link.table}.${link.field}`
  const target = tables.get(references.model)
  if (!target) {
    throw new CompositionError('TABLE_MISSING', `${where} references ${references.model}`)
  }
  const owner = owners.get(references.model)
  const by = link.by?.contract.id
  if (link.by && owner !== by && !link.by.requires.some((needed) => needed.plugin === owner)) {
    throw new CompositionError('DEPENDENCY_UNDECLARED', `${by} references ${references.model}`)
  }
  const wanted = references.field === 'id' ? 'string' : target.fields[references.field]?.type
  if (
    !isUnique(target, references.field) ||
    wanted !== source.type ||
    (references.onDelete === 'set null' && source.required)
  ) {
    throw new CompositionError('REFERENCE_INVALID', `${where} references ${references.model}`)
  }
}

export const checkLinks = (
  links: readonly Link[],
  tables: ReadonlyMap<string, TableDescription>,
  owners: ReadonlyMap<string, string>,
): void => {
  for (const link of links) {
    checkLink(link, tables, owners)
  }
}
