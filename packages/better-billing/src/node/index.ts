/**
 * `$handler` parle le web (`Request`, `Response`). Cette conversion le branche
 * sur un serveur HTTP de Node, donc sur Express et ce qui est construit dessus.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import type { HttpHandler, Metadata, Ref } from '../core/index.js'

/** Ce qu'Express ajoute à la requête de Node. */
export type NodeRequest = IncomingMessage & {
  readonly body?: unknown
  /** L'adresse complète : `app.use('/x', …)` la retire de `url`. */
  readonly originalUrl?: string
  readonly protocol?: string
}

export interface NodeHandlerOptions<Incoming extends NodeRequest> {
  /** Qui envoie la requête, tel que votre middleware l'a reconnu. */
  readonly caller: (request: Incoming) => Promise<Ref | null | undefined> | Ref | null | undefined
  readonly metadata?: ((request: Incoming) => Metadata) | undefined
}

export type NodeHandler<Incoming extends NodeRequest> = (
  request: Incoming,
  response: ServerResponse,
) => Promise<void>

const BODILESS: ReadonlySet<string> = new Set(['GET', 'HEAD'])

const originOf = (request: NodeRequest): string => {
  const encrypted = 'encrypted' in request.socket && request.socket.encrypted === true
  const protocol = request.protocol ?? (encrypted ? 'https' : 'http')
  return `${protocol}://${request.headers.host ?? 'localhost'}`
}

const headersOf = ({ headers }: NodeRequest): Headers => {
  const written = new Headers()
  for (const [name, value] of Object.entries(headers)) {
    // Les noms en `:` sont ceux de HTTP/2.
    if (value !== undefined && !name.startsWith(':')) {
      for (const one of [value].flat()) {
        written.append(name, one)
      }
    }
  }
  return written
}

/** Un corps déjà lu par un autre middleware est repris de `request.body`. */
const bodyOf = (request: NodeRequest): BodyInit | null => {
  const { body } = request
  if (!request.readableEnded) {
    return Readable.toWeb(request) as ReadableStream<Uint8Array>
  }
  if (typeof body === 'string' || body instanceof Uint8Array) {
    return body as BodyInit
  }
  if (body === undefined) {
    return null
  }
  console.warn(
    'better-billing: the body was parsed before the handler; mount it before express.json()',
  )
  return JSON.stringify(body)
}

export const toNodeHandler =
  <Incoming extends NodeRequest = NodeRequest>(
    billing: { readonly $handler: HttpHandler },
    { caller, metadata }: NodeHandlerOptions<Incoming>,
  ): NodeHandler<Incoming> =>
  async (request, response) => {
    try {
      const method = request.method ?? 'GET'
      const url = new URL(request.originalUrl ?? request.url ?? '/', originOf(request))
      const init: RequestInit & { duplex?: 'half' } = {
        body: BODILESS.has(method) ? null : bodyOf(request),
        duplex: 'half',
        headers: headersOf(request),
        method,
      }
      const answer = await billing.$handler(new Request(url, init), {
        caller: await caller(request),
        metadata: metadata?.(request),
      })
      response.statusCode = answer.status
      response.setHeaders(answer.headers)
      response.end(Buffer.from(await answer.arrayBuffer()))
    } catch (error) {
      console.error('better-billing: request failed', { error })
      response.statusCode = 500
      response.end()
    }
  }
