// Les documents du playground : dessinés par le serveur de développement, gardés en mémoire.
import type {
  DocumentKind,
  DocumentRenderer,
  DocumentStorage,
  TemplateFormat,
} from '@2nm-studio/better-billing/invoicing'

const remote = (format: TemplateFormat): DocumentRenderer => {
  const builtIn = (kind: DocumentKind) => ({ format, value: kind, version: 'default-1' })
  return {
    defaults: {
      'credit-note': builtIn('credit-note'),
      'debit-note': builtIn('debit-note'),
      invoice: builtIn('invoice'),
      quote: builtIn('quote'),
      receipt: builtIn('receipt'),
      refund: builtIn('refund'),
    },
    format,
    render: async (template, data) => {
      const response = await fetch(`/pdf/${format}/${String(template.value)}`, {
        body: JSON.stringify(data),
        method: 'POST',
      })
      if (!response.ok) {
        throw new Error(`PDF : ${response.status}`)
      }
      return new Uint8Array(await response.arrayBuffer())
    },
  }
}

export const react = remote('jsx')
export const typst = remote('typst')

const files = new Map<string, Uint8Array>()

export const memoryStorage: DocumentStorage = {
  get: (name) => Promise.resolve(files.get(name)),
  put: (name, bytes) => {
    files.set(name, bytes)
    return Promise.resolve()
  },
}
