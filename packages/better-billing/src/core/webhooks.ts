/**
 * Les appels entrants : sous `basePath/webhooks/plugin/nom`, sans appelant ni
 * contrôle d'origine. Le plugin reçoit la requête brute et vérifie lui-même.
 */

export interface WebhookDelivery {
  readonly body: string
  /** Noms en minuscules. */
  readonly headers: Readonly<Record<string, string>>
  readonly method: string
  /** Le dernier morceau de l'adresse. */
  readonly name: string
  readonly url: string
}

export type WebhookHandler<Received> = (
  context: Received,
  delivery: WebhookDelivery,
) => Promise<Response>

export type Webhooks = ReadonlyMap<string, (delivery: WebhookDelivery) => Promise<Response>>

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

/** `path` : ce qui suit `basePath/webhooks/`. */
export const receiveWebhook = async (
  webhooks: Webhooks,
  path: string,
  request: Request,
): Promise<Response> => {
  const [plugin = '', name = '', ...rest] = path.split('/')
  const handle = webhooks.get(plugin)
  if (!(handle && name) || rest.length > 0) {
    return new Response(null, { status: 404 })
  }
  try {
    const body = await bodyOf(request)
    if (body === undefined) {
      return new Response(null, { status: 413 })
    }
    const headers = Object.fromEntries(request.headers)
    return await handle({ body, headers, method: request.method, name, url: request.url })
  } catch (error) {
    // Le prestataire renverra.
    console.error('better-billing: webhook failed', { error, plugin })
    return new Response(null, { status: 500 })
  }
}
