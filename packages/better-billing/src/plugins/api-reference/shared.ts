/** Ce que les deux documents ont en commun. */
import type { ContractSummary, Registry } from '../../core/index.js'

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

const GENERAL = 'general'

/** Le nom complet d'un tag : préfixé par son plugin, jamais mélangé. */
export const tagName = (plugin: string, tag: string | undefined): string =>
  `${plugin}.${tag ?? GENERAL}`

export interface TagGroup {
  readonly name: string
  readonly tags: readonly TagEntry[]
}

export interface TagEntry {
  readonly description?: string | undefined
  readonly displayName: string
  readonly name: string
}

const entryOf = (
  plugin: string,
  tag: string,
  about: ContractSummary,
  nested: boolean,
): TagEntry => {
  if (tag === tagName(plugin, undefined)) {
    // Sans groupes, le tag du plugin est le seul niveau : il porte son nom.
    return nested
      ? { displayName: 'Général', name: tag }
      : { description: about.description, displayName: about.title ?? plugin, name: tag }
  }
  const declared = about.tags?.[tag.slice(plugin.length + 1)]
  return { description: declared?.description, displayName: declared?.title ?? tag, name: tag }
}

/** Vrai quand un tag déclaré sert : sinon le document reste à un seul niveau. */
export const nests = (used: readonly { readonly tag?: string | undefined }[]): boolean =>
  used.some(({ tag }) => tag)

/** Un groupe par plugin, avec les seuls tags employés, « Général » en dernier. */
export const tagGroups = (
  contracts: Registry['contracts'],
  used: readonly { readonly plugin: string; readonly tag?: string | undefined }[],
): readonly TagGroup[] => {
  const nested = nests(used)
  return [...contracts].flatMap(([plugin, about]) => {
    const names = new Set(
      used.filter((piece) => piece.plugin === plugin).map(({ tag }) => tagName(plugin, tag)),
    )
    if (names.size === 0) {
      return []
    }
    const general = tagName(plugin, undefined)
    const declared = Object.keys(about.tags ?? {}).map((tag) => tagName(plugin, tag))
    const tags = [...declared, general]
      .filter((name) => names.has(name))
      .map((name) => entryOf(plugin, name, about, nested))
    return [{ name: about.title ?? plugin, tags }]
  })
}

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
