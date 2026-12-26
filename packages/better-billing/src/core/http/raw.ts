/**
 * Les entrées brutes : des adresses sans appelant ni contrôle d'origine, sous
 * le préfixe d'un plugin. Il reçoit la requête telle quelle et la juge lui-même.
 */

export interface RawRequest {
  readonly body: string
  /** Noms en minuscules. */
  readonly headers: Readonly<Record<string, string>>
  readonly method: string
  /** Ce qui suit le préfixe du plugin. */
  readonly path: string
  readonly url: string
}

export type RawHandler<Received> = (context: Received, request: RawRequest) => Promise<Response>

/** Une adresse à faire connaître : au registre, et aux documents qui en sont tirés. */
export interface RawRoute {
  readonly description?: string | undefined
  /** Ce qui la rassemble avec d'autres, sous son plugin. */
  readonly group?: string | undefined
  readonly path: string
  readonly title: string
}

export interface RawMount {
  /** Le préfixe du plugin, sans barre finale. */
  readonly prefix: string
  readonly receive: (request: RawRequest) => Promise<Response>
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

export const receiveRaw = async (
  { prefix, receive }: RawMount,
  path: string,
  request: Request,
): Promise<Response> => {
  try {
    const body = await bodyOf(request)
    if (body === undefined) {
      return new Response(null, { status: 413 })
    }
    const headers = Object.fromEntries(request.headers)
    return await receive({ body, headers, method: request.method, path, url: request.url })
  } catch (error) {
    // Celui qui appelle renverra.
    console.error('better-billing: raw entry failed', { error, prefix })
    return new Response(null, { status: 500 })
  }
}
