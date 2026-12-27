/** Comment la page parle au portail : par HTTP, ou par ce que vous fournissez. */
import type { SessionView } from '../contract/index.js'

export interface Chosen {
  readonly amountMinor: number
  readonly fields: Record<string, string>
  readonly method: string
  readonly provider: string
}

export interface DocumentRef {
  readonly id: string
  readonly type: 'invoice' | 'receipt'
}

export interface DocumentFile {
  readonly base64?: string | undefined
  readonly contentType?: string | undefined
  readonly fileName?: string | undefined
  readonly status: 'pending' | 'ready'
}

export interface CheckoutClient {
  readonly document: (ref: DocumentRef) => Promise<DocumentFile>
  readonly get: () => Promise<SessionView>
  readonly pay: (chosen: Chosen) => Promise<{ readonly redirectUrl?: string | undefined }>
  readonly regenerate: (ref: DocumentRef) => Promise<DocumentFile>
}

export interface HttpClientOptions {
  /** Celui de `billing.$handler`. */
  readonly basePath?: string
  /** L'adresse du plugin, s'il a été déplacé. */
  readonly checkoutPath?: string
  readonly sessionId: string
  /** Le jeton du lien : votre middleware en fait l'appelant. */
  readonly token: string
}

const answer = async <Value>(response: Response): Promise<Value> => {
  if (!response.ok) {
    const refused: { code?: string; message?: string } = await response.json()
    throw Object.assign(new Error(refused.message ?? refused.code), { code: refused.code })
  }
  const body: Promise<Value> = response.json()
  return await body
}

export const checkoutHttpClient = ({
  basePath = '/api/billing',
  checkoutPath = `${basePath}/checkout`,
  sessionId,
  token,
}: HttpClientOptions): CheckoutClient => {
  const headers = { 'x-billing-token': token }
  const read = async <Value>(name: string, query: Record<string, string>): Promise<Value> =>
    await answer<Value>(
      await fetch(`${checkoutPath}/${name}?${new URLSearchParams(query)}`, { headers }),
    )
  const send = async <Value>(name: string, input: object): Promise<Value> =>
    await answer<Value>(
      await fetch(`${checkoutPath}/${name}`, {
        body: JSON.stringify({ ...input, sessionId }),
        headers: { ...headers, 'content-type': 'application/json' },
        method: 'POST',
      }),
    )
  return {
    document: async (ref) => await read('document', { ...ref, sessionId }),
    get: async () => await read('get', { sessionId }),
    pay: async (chosen) => await send('pay', chosen),
    regenerate: async (ref) => await send('regenerateDocument', ref),
  }
}

/** La session d'un lien, quand on n'a que son jeton. */
export const resolveSession = async ({
  checkoutPath,
  token,
}: {
  readonly checkoutPath: string
  readonly token: string
}): Promise<string> => {
  const { sessionId } = await answer<{ sessionId: string }>(
    await fetch(`${checkoutPath}/resolve`, {
      body: JSON.stringify({ token }),
      headers: { 'content-type': 'application/json', 'x-billing-token': token },
      method: 'POST',
    }),
  )
  return sessionId
}
