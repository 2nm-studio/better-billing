/** Ce que les deux documents ont en commun. */
import type { Registry } from '../../core/index.js'

export interface DocumentOptions {
  /** En tête du document. */
  readonly title?: string | undefined
  readonly version?: string | undefined
}

export type Json = Readonly<Record<string, unknown>>

export const TARGET = { target: 'draft-2020-12' } as const

export const infoOf = ({ title = 'Better Billing', version = '1.0.0' }: DocumentOptions): Json => ({
  title,
  version,
})

/** Sans tag, la pièce reste directement sous son plugin ; sinon son tag est préfixé. */
export const tagName = (plugin: string, tag: string | undefined): string =>
  tag ? `${plugin}.${tag}` : plugin

export interface TagEntry {
  readonly description?: string | undefined
  readonly name: string
  readonly parent?: string | undefined
  readonly summary: string
}

interface Grouped {
  readonly plugin: string
  readonly tag?: string | undefined
}

/** Chaque plugin employé, puis ses seuls sous-groupes employés. */
export const tagTree = (
  contracts: Registry['contracts'],
  used: readonly Grouped[],
): readonly TagEntry[] =>
  [...contracts].flatMap(([plugin, about]) => {
    const tags = new Set(used.filter((piece) => piece.plugin === plugin).map(({ tag }) => tag))
    if (tags.size === 0) {
      return []
    }
    const root = { description: about.description, name: plugin, summary: about.title ?? plugin }
    // L'ordre déclaré d'abord, puis les prestataires, qui n'ont rien déclaré.
    const order = new Set([...Object.keys(about.tags ?? {}), ...tags])
    const children = [...order].flatMap((tag) => {
      if (!(tag && tags.has(tag))) {
        return []
      }
      const declared = about.tags?.[tag]
      const name = tagName(plugin, tag)
      const summary = declared?.title ?? `${tag.charAt(0).toUpperCase()}${tag.slice(1)}`
      return [{ description: declared?.description, name, parent: plugin, summary }]
    })
    return [root, ...children]
  })

const REFERENCE = /^#(?=\/|$)/u
const DEFINITION = /^#\/\$defs\//u

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Un schéma écrit ses références depuis sa propre racine : posé dans un document,
 * ses définitions rejoignent `components.schemas` sous son nom.
 */
export const embedded = (schema: Json, name: string, schemas: Record<string, unknown>): unknown => {
  const rewrite = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(rewrite)
    }
    if (!isObject(value)) {
      return value
    }
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== '$schema' && key !== '$defs')
        .map(([key, entry]) => {
          if (key !== '$ref' || typeof entry !== 'string') {
            return [key, rewrite(entry)]
          }
          if (DEFINITION.test(entry)) {
            return [key, entry.replace(DEFINITION, `#/components/schemas/${name}.`)]
          }
          return [key, entry.replace(REFERENCE, `#/components/schemas/${name}`)]
        }),
    )
  }
  const { $defs } = schema
  for (const [key, definition] of Object.entries(isObject($defs) ? $defs : {})) {
    schemas[`${name}.${key}`] = rewrite(definition)
  }
  const root = rewrite(schema)
  // Un schéma qui renvoie à sa racine doit y être rangé.
  if (JSON.stringify(schema).includes('"$ref":"#"')) {
    schemas[name] = root
    return { $ref: `#/components/schemas/${name}` }
  }
  return root
}

export const jsonPage = (body: unknown) => ({
  body: JSON.stringify(body),
  contentType: 'application/json',
})
