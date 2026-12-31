import { createFromSource } from 'fumadocs-core/search/server'
import { source } from './source'

/** La recherche du site et celle du serveur MCP. */
export const search = createFromSource(source, {
  // https://docs.orama.com/docs/orama-js/supported-languages
  language: 'english',
})
