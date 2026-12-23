/** Le chemin, les paramètres et le corps d'une requête forment un seul objet. */
import { ValidationError } from '../validation.js'
import type { Field, Route } from './routes.js'
import { BODY_METHODS, isRecord } from './routes.js'

const NUMBER = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/u

/** Une entrée illisible est refusée comme une entrée que le schéma refuse. */
const unreadable = (
  operation: string,
  message: string,
  { field, cause }: { readonly field?: string; readonly cause?: unknown } = {},
): ValidationError => {
  const path = field === undefined ? [] : [field]
  return new ValidationError('INPUT_INVALID', operation, [{ message, path }], { cause })
}

/** Un texte qui ne se lit pas comme annoncé reste du texte : le schéma juge. */
const converted = (kind: Field['kind'], text: string): unknown => {
  if (kind === 'boolean' && (text === 'true' || text === 'false')) {
    return text === 'true'
  }
  if ((kind === 'integer' || kind === 'number') && NUMBER.test(text)) {
    const value = Number(text)
    const exact = kind === 'integer' ? Number.isSafeInteger(value) : Number.isFinite(value)
    return exact ? value : text
  }
  return text
}

const decoded = (text: string, operation: string, field: string): string => {
  try {
    return decodeURIComponent(text)
  } catch (cause) {
    throw unreadable(operation, 'the address is badly encoded', { cause, field })
  }
}

/** Ce que l'adresse écrit, champ par champ. */
const addressOf = (url: URL, route: Route, params: ReadonlyMap<string, string>) => {
  const { method, operation } = route
  const written = new Map<string, string[]>()
  for (const [name, text] of params) {
    written.set(name, [decoded(text, operation, name)])
  }
  if (BODY_METHODS.has(method)) {
    return written
  }
  for (const [name, text] of url.searchParams) {
    if (params.has(name)) {
      throw unreadable(operation, 'the field is given twice', { field: name })
    }
    written.set(name, [...(written.get(name) ?? []), text])
  }
  return written
}

const typed = (route: Route, name: string, texts: readonly string[]): unknown => {
  const field = route.fields.get(name)
  const kind = field?.kind ?? 'text'
  if (field?.list) {
    return texts.map((written) => converted(kind, written))
  }
  const [text = '', ...others] = texts
  if (others.length > 0) {
    throw unreadable(route.operation, 'the field is given twice', { field: name })
  }
  return converted(kind, text)
}

const bodyOf = async (
  request: Request,
  operation: string,
): Promise<Readonly<Record<string, unknown>>> => {
  const text = await request.text()
  if (text === '') {
    return {}
  }
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch (cause) {
    throw unreadable(operation, 'the body is not JSON', { cause })
  }
  if (!isRecord(body)) {
    throw unreadable(operation, 'the body is not a JSON object')
  }
  return body
}

export const inputOf = async (
  request: Request,
  url: URL,
  route: Route,
  params: ReadonlyMap<string, string>,
): Promise<Readonly<Record<string, unknown>>> => {
  const written = Object.fromEntries(
    [...addressOf(url, route, params)].map(([name, texts]) => [name, typed(route, name, texts)]),
  )
  if (!BODY_METHODS.has(route.method)) {
    return written
  }
  const body = await bodyOf(request, route.operation)
  for (const name of params.keys()) {
    if (Object.hasOwn(body, name)) {
      throw unreadable(route.operation, 'the field is given twice', { field: name })
    }
  }
  return { ...body, ...written }
}
