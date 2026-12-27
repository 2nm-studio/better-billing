// La référence de l'API vient d'une composition côté serveur : un navigateur ne sert pas d'adresse.
import type { Plugin } from 'vite'

const PATHS = /^\/api\/billing\/(?:reference|openapi\/document|asyncapi\/document)\/?$/u
/** Les logos des plugins : le navigateur les demande par leur adresse, comme à un vrai serveur. */
const FILES = /^\/api\/billing\/public\//u

export const apiServer = (): Plugin => ({
  configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1')
      if (request.method !== 'GET' || !(PATHS.test(url.pathname) || FILES.test(url.pathname))) {
        next()
        return
      }
      try {
        // Charger le paquet déclare ses logos.
        await server.ssrLoadModule('@2nm-studio/better-billing-notchpay')
        const { answer } = await server.ssrLoadModule('/src/reference/billing.ts')
        const answered: Response = await answer(new Request(url))
        response.statusCode = answered.status
        response.setHeaders(answered.headers)
        response.end(Buffer.from(await answered.arrayBuffer()))
      } catch (error) {
        server.config.logger.error(String(error))
        response.statusCode = 500
        response.end()
      }
    })
  },
  name: 'api-server',
})
