// Les moteurs PDF tournent sous Node : le serveur de développement dessine pour la page.
import {
  reactRenderer,
  reactTemplates,
} from '@2nm-studio/better-billing-invoicing-templates/react-pdf'
import { typstRenderer, typstTemplates } from '@2nm-studio/better-billing-invoicing-templates/typst'
import type { Plugin } from 'vite'
import { gallery, invoice, quote } from './src/gallery/sample.js'

const renderers = { jsx: reactRenderer(), typst: typstRenderer() }
const themes = { jsx: reactTemplates, typst: typstTemplates }
const ROUTE =
  /^\/(?<format>jsx|typst)\/(?<theme>aurora|orion|citrine|onyx)\/(?<kind>invoice|quote|receipt|credit-note|debit-note|refund)$/u
const SAMPLE = /^\/(?<theme>aurora|orion|citrine|onyx)-(?<kind>invoice|quote)\.pdf$/u

const drawing = (theme: string) => {
  const format = theme in themes.jsx ? 'jsx' : 'typst'
  const { documents } = { ...themes.jsx, ...themes.typst }[theme as 'aurora']
  return { documents, renderer: renderers[format] }
}

export const pdfServer = (): Plugin => ({
  configureServer(server) {
    // Les quatre thèmes, sur des documents d'exemple.
    server.middlewares.use('/gabarits', async (request, response, next) => {
      const sample = SAMPLE.exec(request.url ?? '')?.groups
      if (!sample) {
        if (request.url !== '/' && request.url !== '') {
          next()
          return
        }
        response.setHeader('content-type', 'text/html; charset=utf-8')
        response.end(gallery)
        return
      }
      try {
        const { documents, renderer } = drawing(sample.theme ?? '')
        const [template, data] =
          sample.kind === 'quote' ? [documents.quote, quote] : [documents.invoice, invoice]
        response.setHeader('content-type', 'application/pdf')
        response.end(await renderer.render(template, data))
      } catch (error) {
        server.config.logger.error(String(error))
        response.statusCode = 500
        response.end()
      }
    })
    server.middlewares.use('/pdf', async (request, response) => {
      const route = ROUTE.exec(request.url ?? '')?.groups
      if (request.method !== 'POST' || !route) {
        response.statusCode = 404
        response.end()
        return
      }
      const { documents, renderer } = drawing(route.theme ?? '')
      try {
        const chunks: Buffer[] = []
        for await (const chunk of request) {
          chunks.push(chunk)
        }
        const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        const template = documents[route.kind as keyof typeof documents]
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
