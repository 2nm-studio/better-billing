// Les moteurs PDF tournent sous Node : le serveur de développement dessine pour la page.
import { reactPdfRenderer } from '@2nm-studio/better-billing-react-pdf'
import { typstRenderer } from '@2nm-studio/better-billing-typst'
import type { Plugin } from 'vite'

const renderers = { jsx: reactPdfRenderer(), typst: typstRenderer() }
const ROUTE =
  /^\/(?<format>jsx|typst)\/(?<kind>invoice|quote|receipt|credit-note|debit-note|refund)$/u

export const pdfServer = (): Plugin => ({
  configureServer(server) {
    server.middlewares.use('/pdf', async (request, response) => {
      const route = ROUTE.exec(request.url ?? '')?.groups
      if (request.method !== 'POST' || !route) {
        response.statusCode = 404
        response.end()
        return
      }
      const renderer = renderers[route.format as keyof typeof renderers]
      try {
        const chunks: Buffer[] = []
        for await (const chunk of request) {
          chunks.push(chunk)
        }
        const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        const template = renderer.defaults[route.kind as keyof typeof renderer.defaults]
        response.setHeader('content-type', 'application/pdf')
        response.end(await renderer.render(template, data))
      } catch (error) {
        server.config.logger.error(String(error))
        response.statusCode = 500
        response.end()
      }
    })
  },
  name: 'pdf-server',
})
