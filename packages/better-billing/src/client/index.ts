/**
 * Le SDK client : les fonctions du serveur, appelées à distance, donc toujours
 * sous les politiques. Rien d'ici n'embarque de code serveur.
 */
export type HttpMethod = 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT'

export interface ClientRoute {
  readonly method: HttpMethod
  /** L'adresse entière sur le serveur ; `{champ}` prend ce champ de l'entrée. */
  readonly path: string
}

/** L'adresse de chaque fonction, par `plugin.fonction` : le fichier généré la fournit. */
export type ClientApi = Readonly<Record<string, ClientRoute>>

/** Une réponse arrive en JSON : un instant y est un texte. */
type Wire<T> = T extends Date ? string : T extends object ? { [K in keyof T]: Wire<T[K]> } : T

export interface CallOptions {
  /** Le jeton d'une session de paiement : il ouvre cette session, sans compte. */
  readonly token?: string | undefined
}

export type ClientOf<Server> = {
  [K in keyof Server as K extends `$${string}` ? never : K]: Server[K] extends (
    ...input: infer Input
  ) => Promise<infer Output>
    ? (...input: [...Input, options?: CallOptions]) => Promise<Wire<Output>>
    : ClientOf<Server[K]>
}

export interface ClientOptions {
  readonly api: ClientApi
  /** Pour les cookies d'un autre site : `'include'`. */
  readonly credentials?: RequestCredentials | undefined
  readonly fetch?: ((url: string, init: RequestInit) => Promise<Response>) | undefined
  /** Le jeton, relu à chaque appel. */
  readonly headers?: (() => HeadersInit | Promise<HeadersInit>) | undefined
  /** Le nom de domaine du serveur, par exemple `https://exemple.com` : chaque adresse de `api` s'y ajoute. */
  readonly publicUrl: string
}

export interface Issue {
  readonly message: string
  readonly path?: readonly unknown[] | undefined
}

export class BillingClientError extends Error {
  override readonly name = 'BillingClientError'
  readonly code: string
  readonly issues: readonly Issue[]
  readonly status: number

  constructor(
    status: number,
    { code, issues = [], message }: { code: string; issues?: readonly Issue[]; message: string },
  ) {
    super(message)
    this.code = code
    this.issues = issues
    this.status = status
  }
}

const PATH_PARAM = /\{(?<name>[^}]+)\}/gu
const TRAILING_SLASHES = /\/+$/u
const WITH_BODY = new Set<HttpMethod>(['PATCH', 'POST', 'PUT'])

const written = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value)

const queryOf = (fields: ReadonlyMap<string, unknown>): string => {
  const query = new URLSearchParams()
  for (const [name, value] of fields) {
    for (const item of [value].flat()) {
      if (item !== undefined && item !== null) {
        query.append(name, written(item))
      }
    }
  }
  return query.size === 0 ? '' : `?${query}`
}

const refusalOf = async (response: Response): Promise<BillingClientError> => {
  // Une passerelle peut répondre autre chose que du JSON.
  const body = await response.json().catch(() => null)
  return new BillingClientError(response.status, {
    code: body?.code ?? 'HTTP_ERROR',
    issues: body?.issues,
    message: body?.message ?? `HTTP ${response.status}`,
  })
}

const send = async (
  options: ClientOptions,
  name: string,
  input: object,
  { token }: CallOptions,
): Promise<unknown> => {
  const route = options.api[name]
  if (!route) {
    throw new Error(`better-billing: "${name}" is not in the description; generate it again`)
  }
  const fields = new Map<string, unknown>(Object.entries(input))
  const path = route.path.replaceAll(PATH_PARAM, (_found, field: string) => {
    const value = fields.get(field)
    fields.delete(field)
    return encodeURIComponent(written(value))
  })
  const body = WITH_BODY.has(route.method)
  const headers = new Headers(await options.headers?.())
  if (token) {
    headers.set('x-billing-token', token)
  }
  if (body) {
    headers.set('content-type', 'application/json')
  }
  const url = `${options.publicUrl.replace(TRAILING_SLASHES, '')}${path}`
  const request = options.fetch ?? fetch
  const response = await request(body ? url : `${url}${queryOf(fields)}`, {
    body: body ? JSON.stringify(Object.fromEntries(fields)) : null,
    headers,
    method: route.method,
    ...(options.credentials ? { credentials: options.credentials } : {}),
  })
  if (!response.ok) {
    throw await refusalOf(response)
  }
  return await response.json()
}

/** `client.payments.manual.confirm(…)` : le chemin des propriétés nomme la fonction. */
const branch = (options: ClientOptions, names: readonly string[]): unknown =>
  new Proxy(() => undefined, {
    apply: async (_target, _this, [input = {}, call = {}]) =>
      await send(options, names.join('.'), input, call),
    get: (_target, key) =>
      // `then` : sans quoi `await client` prendrait le client pour une promesse.
      typeof key === 'symbol' || key === 'then' ? undefined : branch(options, [...names, key]),
  })

export const createBillingClient = <Server>(options: ClientOptions): ClientOf<Server> =>
  branch(options, []) as ClientOf<Server>
