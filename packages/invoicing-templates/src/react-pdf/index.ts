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
import { orionDocuments } from './orion.js'
import { Quote } from './quote.js'
import { Receipt } from './receipt.js'
import { Refund } from './refund.js'

/** Un gabarit : une fonction qui rend un `<Document>`, sans hooks. */
export type DocumentTemplate = (props: { data: DocumentData }) => ReactElement<DocumentProps>

const isTemplate = (value: unknown): value is DocumentTemplate => typeof value === 'function'

const componentOf = async ({ file, value }: Template): Promise<DocumentTemplate> => {
  let found = value
  if (found === undefined && file !== undefined) {
    const module: { default?: unknown } = await import(/* @vite-ignore */ pathToFileURL(file).href)
    found = module.default
  }
  if (!isTemplate(found)) {
    throw new Error(`template ${file ?? ''}: a function returning a <Document> is expected`)
  }
  return found
}

const theme = (name: string, parts: Record<string, DocumentTemplate>) => ({
  documents: Object.fromEntries(
    Object.entries(parts).map(([kind, value]) => [kind, { format: 'jsx' as const, name, value }]),
  ) as DocumentRenderer['defaults'],
  name,
})

/** Les thèmes fournis. */
export const reactTemplates = {
  aurora: theme('aurora', {
    'credit-note': CreditNote,
    'debit-note': DebitNote,
    invoice: Invoice,
    quote: Quote,
    receipt: Receipt,
    refund: Refund,
  }),
  orion: theme('orion', orionDocuments),
}

export const reactRenderer = (): DocumentRenderer => ({
  defaults: reactTemplates.aurora.documents,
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
