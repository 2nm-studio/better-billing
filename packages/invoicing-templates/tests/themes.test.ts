import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { reactRenderer, reactTemplates } from '../src/react-pdf/index.js'
import { typstRenderer, typstTemplates } from '../src/typst/index.js'
import { cases, head } from './sample.js'

const engines = [
  { renderer: reactRenderer(), themes: Object.values(reactTemplates) },
  { renderer: typstRenderer(), themes: Object.values(typstTemplates) },
]
const drawn = engines.flatMap(({ renderer, themes }) =>
  themes.flatMap((theme) => cases.map(([kind, input]) => ({ input, kind, renderer, theme }))),
)

describe('the provided themes', () => {
  it.each(drawn)('$theme.name draws the $kind', async ({ input, kind, renderer, theme }) => {
    expect(head(await renderer.render(theme.documents[kind], input))).toBe('%PDF-')
  })

  it.each(['react-pdf', 'typst'])('%s never loads the other engine', (entry) => {
    const other = entry === 'typst' ? '@react-pdf' : '@myriaddreamin'
    const source = readFileSync(new URL(`../src/${entry}/index.ts`, import.meta.url), 'utf8')
    expect(source).not.toContain(other)
  })
})
