/**
 * Une requête web devient un appel au nom de l'appelant : mêmes schémas, mêmes
 * règles d'accès, mêmes événements.
 */
import type { Ref } from '../access.js'
import { AccessError, isRef } from '../access.js'
import { BillingError } from '../billing-error.js'
import type { PublishedRoute } from '../create-billing.js'
import { CompositionError } from '../errors.js'
import { PUBLIC_DIRECTORY, servedFile } from '../files.js'
import type { Metadata } from '../hooks.js'
import { ValidationError } from '../validation.js'
import type { Accepting } from './accept.js'
import { answer } from './accept.js'
import { inputOf } from './input.js'
import type { Route } from './routes.js'
import { BODY_METHODS, isRecord, ordered, paramsIn } from './routes.js'

export type HttpHandler = (
  request: Request,
  /** Qui envoie la requête, tel que le middleware de l'application l'a reconnu. */
  options: {
    readonly caller: Ref | null | undefined
    /** Gardé avec l'action, pour les hooks : adresse, identifiant de requête. */
    readonly metadata?: Metadata | undefined
  },
) => Promise<Response>

export interface OpenedOperation {
  /** Une page publique : servie sans appelant ni jeton. */
  readonly anyone?:
    | ((input: unknown, accepted: () => void, metadata?: Metadata) => Promise<unknown>)
    | undefined
  /** Ce que le registre en montre ; une page n'est pas une fonction. */
  readonly listing?: Omit<PublishedRoute, 'method' | 'operation' | 'path'> | undefined
  /** La page de refus d'une page gardée qui en déclare une. */
  readonly refused?: ((status: 401 | 404, rest: string) => Promise<Response>) | undefined
  readonly route: Route
  /** `accepted` est appelé quand l'entrée de l'appelant a passé son schéma. */
  readonly run: (
    input: unknown,
    caller: Ref,
    accepted: () => void,
    metadata?: Metadata,
  ) => Promise<unknown>
  /** Le même appel, ouvert par un jeton plutôt que par un appelant. */
  readonly token?:
    | {
        readonly header: string
        readonly run: (
          input: unknown,
          value: string,
          accepted: () => void,
          metadata?: Metadata,
        ) => Promise<unknown>
      }
    | undefined
}

export interface HttpOptions {
  readonly basePath?: string | undefined
  /** Les autres sites dont le navigateur peut appeler. */
  readonly trustedOrigins?: readonly string[] | undefined
}

const DEFAULT_BASE_PATH = '/api/billing'
const TRAILING_SLASHES = /\/+$/u

/** Le préfixe des adresses, sans barre finale. */
export const basePathOf = ({ basePath = DEFAULT_BASE_PATH }: HttpOptions): string =>
  basePath.replace(TRAILING_SLASHES, '')

const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body ?? null), {
    headers: { 'cache-control': 'no-store', 'content-type': 'application/json' },
    status,
  })

const failure = (status: number, code: string, message: string, more?: object): Response =>
  reply(status, { code, message, ...more })

const notFound = (): Response => {
  const { code, message } = new AccessError()
  return failure(404, code, message)
}

const stepOf = (step: unknown): unknown => (isRecord(step) && 'key' in step ? step.key : step)

const answerTo = (error: unknown, accepted: boolean, operation: string): Response => {
  if (error instanceof AccessError) {
    return notFound()
  }
  if (error instanceof BillingError) {
    return failure(422, error.code, error.message)
  }
  // Une entrée refusée plus loin, entre deux plugins, est une erreur de programme.
  if (error instanceof ValidationError && error.code === 'INPUT_INVALID' && !accepted) {
    const issues = error.issues.map(({ message, path }) => ({ message, path: path?.map(stepOf) }))
    return failure(400, error.code, error.message, { issues })
  }
  console.error('better-billing: request failed', { error, operation })
  return failure(500, 'INTERNAL_ERROR', 'INTERNAL_ERROR: the request could not be handled')
}

const originOf = (value: string): string => {
  const origin = URL.canParse(value) ? new URL(value).origin : 'null'
  if (origin === 'null') {
    throw new CompositionError('TRUSTED_ORIGIN_INVALID', value)
  }
  return origin
}

const isJson = (request: Request): boolean => {
  const [media = ''] = (request.headers.get('content-type') ?? '').split(';')
  return media.trim().toLowerCase() === 'application/json'
}

/** Une fonction ne lit que du JSON ; un formulaire de page doit dire son origine. */
const bodyRefusal = (
  request: Request,
  { served }: Route,
  origin: string | null,
): Response | undefined => {
  if (!BODY_METHODS.has(request.method)) {
    return
  }
  if (served) {
    return origin === null
      ? failure(403, 'ORIGIN_REFUSED', 'ORIGIN_REFUSED: unknown origin')
      : undefined
  }
  if (!isJson(request)) {
    return failure(415, 'CONTENT_TYPE_UNSUPPORTED', 'CONTENT_TYPE_UNSUPPORTED: send JSON')
  }
}

const requestInput = async (
  request: Request,
  url: URL,
  route: Route,
  { params, rest }: { readonly params: ReadonlyMap<string, string>; readonly rest: string },
): Promise<unknown> => {
  if (route.served) {
    return { request, rest }
  }
  return route.page ? rest : await inputOf(request, url, route, params)
}

/** Par le jeton quand la requête en porte un, sinon au nom de l'appelant. */
const tokenOf = (found: OpenedOperation | undefined, request: Request): string | null =>
  found?.token ? request.headers.get(found.token.header) : null

const perform = async (
  { anyone, run, token: rule }: OpenedOperation,
  input: unknown,
  {
    caller,
    metadata,
    token,
  }: {
    readonly caller: Ref | null | undefined
    readonly metadata: Metadata | undefined
    readonly token: string | null | undefined
  },
  accepted: () => void,
): Promise<unknown> => {
  if (anyone) {
    return await anyone(input, accepted, metadata)
  }
  if (token && rule) {
    return await rule.run(input, token, accepted, metadata)
  }
  return isRef(caller) ? await run(input, caller, accepted, metadata) : undefined
}

export const httpHandler = (
  operations: readonly OpenedOperation[],
  options: HttpOptions,
  accepting: readonly Accepting[] = [],
): HttpHandler => {
  const { trustedOrigins = [] } = options
  const opened = ordered(operations)
  const trusted = new Set(trustedOrigins.map(originOf))
  // Le préfixe le plus long d'abord : il est le plus précis.
  const entries = [...accepting].sort((a, b) => b.prefix.length - a.prefix.length)

  const publicPrefix = `${basePathOf(options)}/${PUBLIC_DIRECTORY}/`
  const fileAt = (method: string, pathname: string): Response | undefined =>
    method === 'GET' && pathname.startsWith(publicPrefix)
      ? servedFile(pathname.slice(publicPrefix.length))
      : undefined

  type Found = OpenedOperation & {
    readonly params: ReadonlyMap<string, string>
    readonly rest: string
  }

  const find = (method: string, pathname: string): Found | undefined => {
    const pieces = pathname.slice(1).split('/')
    for (const operation of opened) {
      const params = operation.route.method === method && paramsIn(operation.route, pieces)
      if (params) {
        const rest = pieces.slice(operation.route.segments.length).join('/')
        return { ...operation, params, rest }
      }
    }
  }

  /** Un navigateur qui demande une page voit celle du plugin ; les autres, du JSON. */
  const denied = async (
    request: Request,
    found: Found | undefined,
    status: 401 | 404,
    json: Response,
  ): Promise<Response> => {
    const wantsPage =
      request.method === 'GET' && (request.headers.get('accept') ?? '').includes('text/html')
    if (!(wantsPage && found?.refused)) {
      return json
    }
    try {
      return await found.refused(status, found.rest)
    } catch (error) {
      console.error('better-billing: refusal page failed', { error })
      return json
    }
  }

  const handle: HttpHandler = async (request, { caller, metadata }) => {
    const url = new URL(request.url)
    const found = find(request.method, url.pathname)
    // Une fonction passe avant ; sinon la commande qui reconnaît son appelant.
    const entry =
      !found &&
      entries.find(
        ({ prefix }) =>
          url.pathname.startsWith(`${prefix}/`) && url.pathname.length > prefix.length + 1,
      )
    if (entry) {
      const rest = url.pathname.slice(entry.prefix.length + 1)
      return await answer(entry, rest, request, metadata)
    }
    const origin = request.headers.get('origin')
    if (origin !== null && origin !== url.origin && !trusted.has(origin)) {
      return failure(403, 'ORIGIN_REFUSED', 'ORIGIN_REFUSED: unknown origin')
    }
    const token = tokenOf(found, request)
    if (!(token || found?.anyone || isRef(caller))) {
      const json = failure(401, 'UNAUTHENTICATED', 'UNAUTHENTICATED: no caller')
      return await denied(request, found, 401, json)
    }
    if (!found) {
      return notFound()
    }
    const refused = bodyRefusal(request, found.route, origin)
    if (refused) {
      return refused
    }
    const { params, rest, route } = found
    let accepted = false
    try {
      const input = await requestInput(request, url, route, { params, rest })
      const result = await perform(found, input, { caller, metadata, token }, () => {
        accepted = true
      })
      return result instanceof Response ? result : reply(200, result)
    } catch (error) {
      const json = answerTo(error, accepted, route.operation)
      return error instanceof AccessError ? await denied(request, found, 404, json) : json
    }
  }

  // Un fichier public ne demande ni appelant ni origine.
  return async (request, context) =>
    fileAt(request.method, new URL(request.url).pathname) ?? (await handle(request, context))
}
