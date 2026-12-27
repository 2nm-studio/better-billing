// La référence de l'API vient d'une composition côté serveur : un navigateur ne sert pas d'adresse.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, ViteDevServer } from 'vite'

const PATHS = /^\/api\/billing\/(?:reference|openapi\/document|asyncapi\/document)\/?$/u
/** Les logos des plugins : le navigateur les demande par leur adresse, comme à un vrai serveur. */
const FILES = /^\/api\/billing\/public\//u
/** Les adresses de votre application ; `/api/billing` va à Billing. */
const APP = /^\/(?:app\/|payer\/)/u

const requestOf = async (request: IncomingMessage): Promise<Request> => {
  const chunks: Buffer[] = []
  for await (const chunk of request) {
    chunks.push(chunk)
  }
  const headers = new Headers(
    Object.entries(request.headers).map(([name, value]): [string, string] => [name, String(value)]),
  )
  return new Request(new URL(request.url ?? '/', `http://${request.headers.host}`), {
    headers,
    method: request.method ?? 'GET',
    ...(chunks.length > 0 && { body: Buffer.concat(chunks) }),
  })
}

const send = async (response: ServerResponse, answered: Response): Promise<void> => {
  response.statusCode = answered.status
  response.setHeaders(answered.headers)
  response.end(Buffer.from(await answered.arrayBuffer()))
}

const serveApp = async (
  server: ViteDevServer,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> => {
  try {
    // Charger le paquet déclare ses logos.
    await server.ssrLoadModule('@2nm-studio/better-billing-notchpay')
    const asked = await requestOf(request)
    const url = new URL(asked.url)
    // La référence vient d'une composition à part, qui montre tous les plugins.
    if (PATHS.test(url.pathname)) {
      const { answer } = await server.ssrLoadModule('/src/reference/billing.ts')
      await send(response, await answer(asked))
      return
    }
    const { serve } = await server.ssrLoadModule('/src/server/http.ts')
    let answered: Response = await serve(asked)
    if (answered.status === 404 && FILES.test(url.pathname)) {
      const { answer } = await server.ssrLoadModule('/src/reference/billing.ts')
      answered = await answer(new Request(url))
    }
    await send(response, answered)
    if (url.pathname === '/app/reset' && answered.ok) {
      // Comme un redémarrage : la prochaine requête recrée l'application et ses données.
      server.environments.ssr.moduleGraph.invalidateAll()
    }
  } catch (error) {
    server.config.logger.error(String(error))
    response.statusCode = 500
    response.end()
  }
}

export const apiServer = (): Plugin => ({
  configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1')
      // La simulation écrit : seulement en POST, et seulement depuis cette machine.
      if (
        url.pathname === '/api/simulate' &&
        request.method === 'POST' &&
        !request.headers.origin
      ) {
        const { more } = await server.ssrLoadModule('/src/admin/demo.ts')
        await send(response, await more(await requestOf(request)))
        return
      }
      if (APP.test(url.pathname) || url.pathname.startsWith('/api/billing/')) {
        await serveApp(server, request, response)
        return
      }
      next()
    })
  },
  name: 'api-server',
})
