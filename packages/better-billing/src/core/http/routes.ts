/**
 * Les adresses des fonctions ouvertes. Tout ce qui peut être refusé l'est au
 * démarrage, à partir de la déclaration et du schéma d'entrée.
 */

import type { Operation } from '../contract.js'
import { CompositionError } from '../errors.js'
import type { Accept, PublicAddress } from './accept.js'

export type HttpMethod = 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT'

/** `true` : la méthode vient du genre de la fonction, le chemin de son nom. */
export type HttpRoute<Received = unknown> =
  | true
  | {
      /** Elle reconnaît son appelant ; `method` et `path` sont alors ignorés. */
      readonly accept?: Accept<Received> | undefined
      /** Avec `accept` : les adresses à montrer dans la documentation. */
      readonly addresses?: readonly PublicAddress[] | undefined
      readonly method?: HttpMethod | undefined
      /** Sous `basePath/plugin/` ; `:champ` remplit ce champ de l'entrée. */
      readonly path?: string | undefined
    }

type Kind = 'boolean' | 'integer' | 'number' | 'text'

/** Comment lire un champ écrit dans une adresse. */
export interface Field {
  readonly kind: Kind
  readonly list: boolean
}

interface Segment {
  readonly param: boolean
  readonly text: string
}

export interface Route {
  readonly fields: ReadonlyMap<string, Field>
  readonly method: HttpMethod
  /** `plugin.fonction`. */
  readonly operation: string
  /** Une page : son entrée ne se lit pas dans la requête. */
  readonly page?: boolean | undefined
  /** Le préfixe, puis le chemin. */
  readonly segments: readonly Segment[]
  /** Une page servie sur requête : elle lit la requête elle-même. */
  readonly served?: boolean | undefined
  /** Accepte tout ce qui suit les morceaux. */
  readonly wildcard?: boolean | undefined
}

/** Les morceaux fixes d'un préfixe écrit par l'application ou un plugin. */
export const prefixOf = (path: string, name: string): readonly string[] => {
  const trimmed = path.replace(TRAILING_SLASHES, '')
  if (trimmed === '') {
    return []
  }
  if (!trimmed.startsWith('/')) {
    throw new CompositionError('HTTP_ROUTE_INVALID', `${name}: "${path}" must start with "/"`)
  }
  const pieces = trimmed.slice(1).split('/')
  if (!pieces.every((piece) => FIXED.test(piece))) {
    throw new CompositionError('HTTP_ROUTE_INVALID', `${name}: unreadable path "${path}"`)
  }
  return pieces
}

/** Remplace le nom du plugin, premier morceau, par son préfixe. */
export const mountedAt = (route: Route, prefix: readonly string[]): Route => ({
  ...route,
  segments: [...prefix.map((text) => ({ param: false, text })), ...route.segments.slice(1)],
})

/** Les méthodes qui portent leur entrée dans un corps. */
export const BODY_METHODS: ReadonlySet<string> = new Set(['PATCH', 'POST', 'PUT'])
const METHODS: ReadonlySet<string> = new Set(['DELETE', 'GET', ...BODY_METHODS])

const TRAILING_SLASHES = /\/+$/u
const FIXED = /^[A-Za-z0-9_.~-]+$/u
const PARAM = /^:[A-Za-z_][A-Za-z0-9_]*$/u
const LEADING_SLASH = /^\//u
const WORD_END = /(?<last>[a-z0-9])(?<next>[A-Z])/gu
const ACRONYM_END = /(?<last>[A-Z])(?<next>[A-Z][a-z])/gu

export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Le schéma sans son « ou null » : une adresse ne sait pas écrire `null`. */
const withoutNull = (schema: unknown): Readonly<Record<string, unknown>> => {
  if (!isRecord(schema)) {
    return {}
  }
  const variants = schema.anyOf ?? schema.oneOf
  if (!Array.isArray(variants)) {
    return schema
  }
  const rest = variants.filter((variant) => !(isRecord(variant) && variant.type === 'null'))
  return rest.length === 1 ? withoutNull(rest[0]) : {}
}

const typeOf = (schema: Readonly<Record<string, unknown>>): unknown => {
  const { type } = schema
  if (!Array.isArray(type)) {
    return type
  }
  const rest = type.filter((name) => name !== 'null')
  return rest.length === 1 ? rest[0] : undefined
}

const kindOf = (type: unknown): Kind =>
  type === 'boolean' || type === 'integer' || type === 'number' ? type : 'text'

/** `nested` : un objet, ou une liste d'objets, qu'une adresse ne sait pas écrire. */
const fieldOf = (property: unknown): Field & { readonly nested: boolean } => {
  const schema = withoutNull(property)
  const type = typeOf(schema)
  const list = type === 'array'
  const value = list ? typeOf(withoutNull(schema.items)) : type
  return { kind: kindOf(value), list, nested: value === 'object' || value === 'array' }
}

const inputFields = (operation: Operation, name: string) => {
  const schema = operation.input['~standard'].jsonSchema.input({ target: 'draft-2020-12' })
  if (schema.type !== 'object') {
    throw new CompositionError('HTTP_INPUT_INVALID', `${name}: the input is not an object`)
  }
  const properties = isRecord(schema.properties) ? schema.properties : {}
  return new Map(Object.entries(properties).map(([key, property]) => [key, fieldOf(property)]))
}

const segmentOf = (piece: string, name: string): Segment => {
  if (PARAM.test(piece)) {
    return { param: true, text: piece.slice(1) }
  }
  if (FIXED.test(piece)) {
    return { param: false, text: piece }
  }
  throw new CompositionError('HTTP_ROUTE_INVALID', `${name}: unreadable piece "${piece}"`)
}

/** `getDocument` devient `get-document`. */
const dashed = (name: string): string =>
  name
    .replaceAll(WORD_END, '$<last>-$<next>')
    .replaceAll(ACRONYM_END, '$<last>-$<next>')
    .toLowerCase()

const paramsOf = (segments: readonly Segment[]): readonly string[] =>
  segments.filter(({ param }) => param).map(({ text }) => text)

export const routeOf = (
  plugin: string,
  operation: Operation,
  http: HttpRoute<never>,
  /** Le prestataire, quand la fonction est la sienne. */
  instance?: string,
): Route => {
  const owner = instance ? [plugin, instance] : [plugin]
  const name = [...owner, operation.name].join('.')
  const declared = http === true ? {} : http
  const method = declared.method ?? (operation.kind === 'command' ? 'POST' : 'GET')
  if (!METHODS.has(method)) {
    throw new CompositionError('HTTP_ROUTE_INVALID', `${name}: unknown method ${method}`)
  }
  const path = (declared.path ?? dashed(operation.name)).replace(LEADING_SLASH, '')
  const segments = path.split('/').map((piece) => segmentOf(piece, name))
  const params = paramsOf(segments)
  if (new Set(params).size !== params.length) {
    throw new CompositionError('HTTP_ROUTE_INVALID', `${name}: a field is named twice`)
  }
  const fields = inputFields(operation, name)
  for (const param of params) {
    if (!fields.has(param)) {
      throw new CompositionError('HTTP_INPUT_INVALID', `${name}: no input field "${param}"`)
    }
  }
  if (!BODY_METHODS.has(method)) {
    for (const [field, { nested }] of fields) {
      if (nested) {
        throw new CompositionError(
          'HTTP_INPUT_INVALID',
          `${name}: "${field}" cannot be written in an address, use a method with a body`,
        )
      }
    }
  }
  return {
    fields,
    method,
    operation: name,
    segments: [...owner.map((text) => ({ param: false, text })), ...segments],
  }
}

/** L'adresse d'une page : toujours en lecture, sans champ. */
export const pageRouteOf = (plugin: string, name: string, path: string): Route => {
  const operation = `${plugin}.${name}`
  const pieces = path === '' ? [] : path.replace(LEADING_SLASH, '').split('/')
  const wildcard = pieces.at(-1) === '*'
  if (wildcard) {
    pieces.pop()
  }
  const segments = [plugin, ...pieces].map((piece) => segmentOf(piece, operation))
  return { fields: new Map(), method: 'GET', operation, page: true, segments, wildcard }
}

const shapeOf = ({ method, segments, wildcard }: Route): string =>
  `${method} ${segments.map(({ param, text }) => (param ? ':' : text)).join('/')}${wildcard ? '/*' : ''}`

/** `0` pour un morceau fixe, `1` pour un variable : le fixe passe devant. */
const rankOf = ({ segments }: Route): string =>
  segments.map(({ param }) => (param ? '1' : '0')).join('')

/** Refuse deux adresses identiques et range les plus précises en tête. */
export const ordered = <Opened extends { readonly route: Route }>(
  opened: readonly Opened[],
): readonly Opened[] => {
  const taken = new Map<string, string>()
  for (const { route } of opened) {
    const shape = shapeOf(route)
    const other = taken.get(shape)
    if (other) {
      throw new CompositionError('HTTP_ADDRESS_CONFLICT', `${other} and ${route.operation}`)
    }
    taken.set(shape, route.operation)
  }
  // Un chemin libre passe en dernier, le plus long d'abord.
  return [...opened].sort(
    (a, b) =>
      Number(a.route.wildcard ?? false) - Number(b.route.wildcard ?? false) ||
      (a.route.wildcard ? b.route.segments.length - a.route.segments.length : 0) ||
      rankOf(a.route).localeCompare(rankOf(b.route)),
  )
}

/** Les morceaux variables, encore tels que l'adresse les écrit. */
export const paramsIn = (
  { segments, wildcard }: Route,
  pieces: readonly string[],
): ReadonlyMap<string, string> | undefined => {
  if (wildcard ? pieces.length < segments.length : pieces.length !== segments.length) {
    return
  }
  const params = new Map<string, string>()
  for (const [index, { param, text }] of segments.entries()) {
    const piece = pieces[index]
    if (!(piece && (param || piece === text))) {
      return
    }
    if (param) {
      params.set(text, piece)
    }
  }
  return params
}
