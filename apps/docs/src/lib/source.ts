import { remarkMdxMermaid } from 'fumadocs-core/mdx-plugins'
import { llms, loader } from 'fumadocs-core/source'
import { applyMdxPreset } from 'fumadocs-mdx/config'
import { defineDocs } from 'fumadocs-mdx/macro'
import { docsRoute } from './shared'

const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    // Un bloc ```mermaid devient le composant `Mermaid`, comme écrit à la main.
    // `applyMdxPreset` garde les réglages de Fumadocs (ancres, sommaire, code).
    mdxOptions: applyMdxPreset({ remarkPlugins: (plugins) => [remarkMdxMermaid, ...plugins] }),
  },
})

export const docsClient = docs.client()

export const source = loader(docs.toFumadocsSource(), {
  baseUrl: docsRoute,
})

export const docsLlms = llms(source, {
  renderPage: async (page) => `# ${page.data.title} (${page.url})

${await page.data.getText('processed')}`,
})
