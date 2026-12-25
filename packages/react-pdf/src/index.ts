/** Les documents de `invoicing` dessinés par React PDF. */
import { pathToFileURL } from 'node:url'
import type {
  DocumentData,
  DocumentRenderer,
  Template,
} from '@2nm-studio/better-billing/invoicing/contract'
import type { DocumentProps } from '@react-pdf/renderer'
import type { ReactElement } from 'react'
import { cloneElement, isValidElement } from 'react'
import { CreditNote, DebitNote } from './adjustment.js'
import { Invoice } from './invoice.js'
import { Quote } from './quote.js'
import { Receipt } from './receipt.js'
import { Refund } from './refund.js'

export { CreditNote, DebitNote } from './adjustment.js'
export { Invoice } from './invoice.js'
export { Quote } from './quote.js'
export { Receipt } from './receipt.js'
export { Refund } from './refund.js'

/** Un gabarit : une fonction qui rend un `<Document>`, sans hooks. */
export type DocumentTemplate = (props: { data: DocumentData }) => ReactElement<DocumentProps>

const isTemplate = (value: unknown): value is DocumentTemplate => typeof value === 'function'

const componentOf = async ({ file, value }: Template): Promise<DocumentTemplate> => {
  let found = value
  if (found === undefined && file !== undefined) {
    const module: { default?: unknown } = await import(pathToFileURL(file).href)
    found = module.default
  }
  if (!isTemplate(found)) {
    throw new Error(`template ${file ?? ''}: a function returning a <Document> is expected`)
  }
  return found
}

const builtIn = (value: DocumentTemplate) => ({
  format: 'jsx' as const,
  value,
  version: 'default-1',
})

export const reactPdfRenderer = (): DocumentRenderer => ({
  defaults: {
    'credit-note': builtIn(CreditNote),
    'debit-note': builtIn(DebitNote),
    invoice: builtIn(Invoice),
    quote: builtIn(Quote),
    receipt: builtIn(Receipt),
    refund: builtIn(Refund),
  },
  format: 'jsx',
  render: async (template, data) => {
    const component = await componentOf(template)
    // Absente de l'export par défaut : lue au moment de dessiner.
    const { renderToBuffer } = await import('@react-pdf/renderer')
    const element = component({ data })
    if (!isValidElement(element)) {
      throw new Error(`template ${template.file ?? ''}: it did not return a <Document>`)
    }
    // La date du fichier est celle du document : les mêmes données, le même fichier.
    return await renderToBuffer(cloneElement(element, { creationDate: new Date(data.issuedAt) }))
  },
})
