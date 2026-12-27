import { remarkMdxMermaid } from 'fumadocs-core/mdx-plugins'
import { llms, loader } from 'fumadocs-core/source'
import { applyMdxPreset } from 'fumadocs-mdx/config'
import { defineDocs } from 'fumadocs-mdx/macro'
import { docsRoute } from './shared'

const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    // Sans ce réglage, les fichiers pour les IA ne portent que les titres.
    postprocess: { includeProcessedMarkdown: true },
    // Un bloc ```mermaid devient le composant `Mermaid`, comme écrit à la main.
    // `applyMdxPreset` garde les réglages de Fumadocs (ancres, sommaire, code).
    mdxOptions: applyMdxPreset({ remarkPlugins: (plugins) => [remarkMdxMermaid, ...plugins] }),
  },
})

export const docsClient = docs.client()

export const source = loader(docs.toFumadocsSource(), {
  baseUrl: docsRoute,
})

/** Les encarts d'état ne sont publiés ni sur le site, ni dans les fichiers pour les IA. */
const STATUS_BLOCK = /<Status\b[\s\S]*?<\/Status>\n?/gu

const published = (text: string): string =>
  process.env.NODE_ENV === 'production' ? text.replaceAll(STATUS_BLOCK, '') : text

export const docsLlms = llms(source, {
  renderPage: async (page) => `# ${page.data.title} (${page.url})

${published(await page.data.getText('processed'))}`,
})
