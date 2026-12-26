/**
 * Une commande peut reconnaître elle-même son appelant, à partir de la requête
 * brute : une signature, par exemple. Elle reçoit alors tout ce qui suit le
 * préfixe de son plugin, sans contrôle d'origine.
 */
import type { Ref } from '../access.js'
import type { Metadata } from '../hooks.js'

export interface RawRequest {
  readonly body: string
  /** Noms en minuscules. */
  readonly headers: Readonly<Record<string, string>>
  readonly method: string
  /** Ce qui suit le préfixe du plugin. */
  readonly path: string
  readonly url: string
}

/** Une adresse à faire connaître, sous le préfixe du plugin. */
export interface PublicAddress {
  readonly description?: string | undefined
  /** Ce qui la rassemble avec d'autres, sous son plugin. */
  readonly group?: string | undefined
  readonly path: string
  readonly title: string
}

export interface Accepted {
  readonly caller: Ref
  readonly input: unknown
}

/** Rend l'appelant et l'entrée, ou la réponse qui refuse. */
export type Accept<Received = never> = (
  context: Received,
  request: RawRequest,
) => Accepted | Response | Promise<Accepted | Response>

export interface Accepting {
  readonly accept: (request: RawRequest) => Promise<Accepted | Response>
  /** Le préfixe du plugin, sans barre finale. */
  readonly prefix: string
  readonly run: (accepted: Accepted, metadata?: Metadata) => Promise<unknown>
}

/** Au-delà, l'appel est refusé sans être lu : l'adresse est ouverte à tous. */
const MAX_BYTES = 1_048_576

const bodyOf = async (request: Request): Promise<string | undefined> => {
  if (!request.body) {
    return ''
  }
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  for await (const chunk of request.body) {
    bytes += chunk.byteLength
    if (bytes > MAX_BYTES) {
      return
    }
    text += decoder.decode(chunk, { stream: true })
  }
  return text + decoder.decode()
}

export const answer = async (
  { accept, prefix, run }: Accepting,
  path: string,
  request: Request,
  metadata: Metadata | undefined,
): Promise<Response> => {
  try {
    const body = await bodyOf(request)
    if (body === undefined) {
      return new Response(null, { status: 413 })
    }
    const headers = Object.fromEntries(request.headers)
    const accepted = await accept({
      body,
      headers,
      method: request.method,
      path,
      url: request.url,
    })
    if (accepted instanceof Response) {
      return accepted
    }
    const result = await run(accepted, metadata)
    return result instanceof Response ? result : Response.json(result ?? null)
  } catch (error) {
    // Celui qui appelle renverra.
    console.error('better-billing: request could not be accepted', { error, prefix })
    return new Response(null, { status: 500 })
  }
}
