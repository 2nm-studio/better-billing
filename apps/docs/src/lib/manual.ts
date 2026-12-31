import { remarkHeading } from 'fumadocs-core/mdx-plugins/remark-heading'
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
const LOCAL_ID = /(?<attribute>id="|href="#)(?!page-)/gu
const SECTION_TITLE = /<h2 id="(?<id>[^"]*)">(?<title>[\s\S]*?)<\/h2>/gu

type Node = ReturnType<typeof source.getPageTree>['children'][number]

/** Le menu à plat : les rubriques et les pages, dans leur ordre. */
const menu = (nodes: readonly Node[]): Node[] =>
  nodes.flatMap((node) =>
    node.type === 'folder' ? menu([...(node.index ? [node.index] : []), ...node.children]) : [node],
  )

/** Un chapitre et sa ligne de sommaire, avec ses sous-sections. */
const chapterOf = async (page: Page, known: ReadonlySet<string>) => {
  const anchor = anchorOf(page.url)
  const body = String(await html.process(await markdownOf(page)))
    // Deux chapitres peuvent avoir le même titre de section.
    .replace(LOCAL_ID, `$<attribute>${anchor}-`)
    // Un lien vers une page du manuel reste dans le PDF ; les autres perdent leur adresse.
    .replace(DOCS_LINK, (_, url: string) => (known.has(url) ? `href="#${anchorOf(url)}"` : ''))
  const sections = [...body.matchAll(SECTION_TITLE)]
    .map((match) => `<li><a href="#${match.groups?.id}">${match.groups?.title}</a></li>`)
    .join('')
  return {
    body: `<section id="${anchor}"><h1>${page.data.title}</h1>${body}</section>`,
    entry: `<li><a class="chapter" href="#${anchor}">${page.data.title}</a><ul>${sections}</ul></li>`,
  }
}

/** Le manuel en une seule page imprimable, avec son sommaire. */
export const printableManual = async (): Promise<string> => {
  const items = menu(source.getPageTree().children).map((node) => {
    const page = node.type === 'page' ? source.getNodePage(node) : undefined
    const heading = node.type === 'separator' ? String(node.name) : undefined
    return { heading, page: page && inManual(page) ? page : undefined }
  })
  const known = new Set(items.flatMap(({ page }) => (page ? [page.url] : [])))
  const parts = await Promise.all(
    items.map(async ({ heading, page }) => {
      if (page) {
        return await chapterOf(page, known)
      }
      return { body: '', entry: heading ? `<li class="group">${heading}</li>` : '' }
    }),
  )
  // Une rubrique sans chapitre du manuel derrière elle n'est pas écrite.
  const entries = parts.filter(
    ({ body }, index) => body !== '' || (parts[index + 1]?.body ?? '') !== '',
  )
  const contents = entries.map(({ entry }) => entry).join('')
  const chapters = parts.map(({ body }) => body).join('')
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${TITLE}</title>
<style>
@page { size: A4; margin: 18mm 16mm 20mm; @bottom-center { content: counter(page); font: 9pt sans-serif; color: #666 } }
body { font: 10.5pt/1.55 -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; color: #111; margin: 0 }
h1, h2, h3, h4 { line-height: 1.25; break-after: avoid }
h1 { font-size: 20pt } h2 { font-size: 14pt; margin-top: 1.6em } h3 { font-size: 11.5pt }
section { break-before: page }
nav ul { list-style: none; padding-left: 0; margin: 0 }
nav ul ul { padding-left: 14pt; font-size: 9pt; columns: 2 }
nav li { break-inside: avoid }
nav .chapter { display: inline-block; margin-top: 6pt; font-weight: 600 }
nav .group { margin-top: 14pt; font-size: 9pt; font-weight: 700; text-transform: uppercase; color: #555 }
pre { background: #f5f5f5; padding: 8pt; font-size: 8.5pt; white-space: pre-wrap; overflow-wrap: anywhere }
code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: .92em }
table { border-collapse: collapse; width: 100%; font-size: 9pt }
th, td { border: 1px solid #ccc; padding: 4pt 6pt; text-align: left; vertical-align: top; overflow-wrap: anywhere }
tr { break-inside: avoid }
blockquote { margin: 1em 0; padding: .2em 1em; background: #f5f5f5; border-radius: 4pt }
a { color: #0b57d0; text-decoration: none }
</style>
<header><h1>${TITLE}</h1><p>Généré à partir de la documentation.</p></header>
<nav><h2>Sommaire</h2><ul>${contents}</ul></nav>${chapters}`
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
