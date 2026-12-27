import { describe, expect, it } from 'vitest'
import { BillingError } from '../../src/core/index.js'
import type { DocumentRenderer, Theme } from '../../src/plugins/invoicing/contract/documents.js'
import {
  checkDocumentOptions,
  drawerOf,
} from '../../src/plugins/invoicing/internal/documents/settings.js'

const template = (name: string, value: string) => ({ format: 'jsx' as const, name, value })
const kinds = ['invoice', 'quote', 'receipt', 'credit-note', 'debit-note', 'refund'] as const
const renderer: DocumentRenderer = {
  defaults: Object.fromEntries(
    kinds.map((kind) => [kind, template('aurora', kind)]),
  ) as DocumentRenderer['defaults'],
  format: 'jsx',
  render: () => Promise.resolve(new Uint8Array()),
}
const orion: Theme<'invoice'> = {
  documents: { invoice: template('orion', 'o-invoice') },
  name: 'orion',
}

describe('the template of a document', () => {
  it('comes from the theme of its line', () => {
    const drawer = drawerOf({ renderers: [renderer], templates: { invoice: orion } }, 'invoice')
    expect(drawer?.template).toMatchObject({ name: 'orion', value: 'o-invoice' })
  })

  it('comes from the first renderer without a line', () => {
    const drawer = drawerOf({ renderers: [renderer], templates: { invoice: orion } }, 'quote')
    expect(drawer?.template.name).toBe('aurora')
  })

  it('is refused at startup when the theme does not cover the document', () => {
    const uncovered = orion as unknown as Theme<'refund'>
    expect(() =>
      checkDocumentOptions({ renderers: [renderer], templates: { refund: uncovered } }),
    ).toThrow(BillingError)
  })
})
