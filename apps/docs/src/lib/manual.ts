import { remarkHeading } from 'fumadocs-core/mdx-plugins/remark-heading'
import { flattenTree } from 'fumadocs-core/page-tree'
import { exportEpub } from 'fumadocs-epub'
import rehypeStringify from 'rehype-stringify'
import { remark } from 'remark'
import remarkGfm from 'remark-gfm'
import remarkRehype from 'remark-rehype'
import { source } from './source'

/** Le manuel : la présentation et les guides, dans l'ordre du menu. */
const TITLE = 'Better Billing — Manuel'
const STATUS = /<Status\b[\s\S]*?<\/Status>\n?/gu
const CALLOUT = /<Callout\b(?<attributes>[^>]*)>(?<body>[\s\S]*?)<\/Callout>/gu
const CALLOUT_TITLE = /title="(?<title>[^"]*)"/u
/** La fin de la présentation renvoie au menu du site, absent du manuel. */
const SITE_NAVIGATION = /## Par où commencer[\s\S]*$/u
const INDENT = /^ {1,4}/gmu
const LINE_START = /^/gmu

type Page = ReturnType<typeof source.getPages>[number]

const inManual = (page: Page): boolean => page.slugs.length === 0 || page.slugs[0] === 'manual'

const quoted = (_: string, attributes: string, body: string): string => {
  const title = CALLOUT_TITLE.exec(attributes)?.groups?.title
  const text = `${title ? `**${title}**\n\n` : ''}${body.replace(INDENT, '').trim()}`
  return text.replace(LINE_START, '> ')
}

const markdownOf = async (page: Page): Promise<string> => {
  const text = await page.data.getText('processed')
  return text.replace(SITE_NAVIGATION, '').replace(STATUS, '').replace(CALLOUT, quoted)
}

const html = remark()
  .use(remarkGfm)
  .use(remarkHeading, { generateToc: false })
  .use(remarkRehype)
  .use(rehypeStringify)

const anchorOf = (url: string): string => `page${url.replaceAll('/', '-')}`
const DOCS_LINK = /href="(?<url>\/docs[^"#]*)(?<hash>#[^"]*)?"/gu

/** Le manuel en une seule page imprimable, avec son sommaire. */
export const printableManual = async (): Promise<string> => {
  const pages = flattenTree(source.getPageTree().children)
    .map((node) => source.getNodePage(node))
    .filter((page): page is Page => page !== undefined && inManual(page))
  const known = new Set(pages.map((page) => page.url))
  const chapters = await Promise.all(
    pages.map(async (page) => {
      const body = String(await html.process(await markdownOf(page)))
      // Un lien vers une page du manuel reste dans le PDF ; les autres perdent leur adresse.
      const linked = body.replace(DOCS_LINK, (_, url: string) =>
        known.has(url) ? `href="#${anchorOf(url)}"` : '',
      )
      return `<section id="${anchorOf(page.url)}"><h1>${page.data.title}</h1>${linked}</section>`
    }),
  )
  const contents = pages
    .map((page) => `<li><a href="#${anchorOf(page.url)}">${page.data.title}</a></li>`)
    .join('')
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${TITLE}</title>
<style>
@page { size: A4; margin: 18mm 16mm 20mm; @bottom-center { content: counter(page); font: 9pt sans-serif; color: #666 } }
body { font: 10.5pt/1.55 -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; color: #111; margin: 0 }
h1, h2, h3, h4 { line-height: 1.25; break-after: avoid }
h1 { font-size: 20pt } h2 { font-size: 14pt; margin-top: 1.6em } h3 { font-size: 11.5pt }
section { break-before: page }
pre { background: #f5f5f5; padding: 8pt; font-size: 8.5pt; white-space: pre-wrap; overflow-wrap: anywhere }
code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: .92em }
table { border-collapse: collapse; width: 100%; font-size: 9pt }
th, td { border: 1px solid #ccc; padding: 4pt 6pt; text-align: left; vertical-align: top; overflow-wrap: anywhere }
tr { break-inside: avoid }
blockquote { margin: 1em 0; padding: .2em 1em; background: #f5f5f5; border-radius: 4pt }
a { color: #0b57d0; text-decoration: none }
</style>
<header><h1>${TITLE}</h1><p>Généré à partir de la documentation.</p></header>
<nav><h2>Sommaire</h2><ol>${contents}</ol></nav>${chapters.join('')}`
}

export const writeEpub = (outputPath: string): Promise<unknown> =>
  exportEpub({
    author: '2NM Studio',
    excludePages: (page) => !inManual(page as Page),
    getMarkdown: (page) => markdownOf(page as Page),
    language: 'fr',
    outputPath,
    publisher: '2NM Studio',
    source,
    title: TITLE,
  })
