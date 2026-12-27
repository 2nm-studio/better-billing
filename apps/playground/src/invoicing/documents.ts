// Les documents du playground : dessinés par le serveur de développement, gardés en mémoire.
import type {
  DocumentRenderer,
  DocumentStorage,
  TemplateFormat,
} from '@2nm-studio/better-billing/invoicing'

const KINDS = ['invoice', 'quote', 'receipt', 'credit-note', 'debit-note', 'refund'] as const

// La page ne dessine pas : un thème ne porte ici que les noms que le serveur connaît.
const theme = (format: TemplateFormat, name: string) => ({
  documents: Object.fromEntries(
    KINDS.map((kind) => [kind, { format, name, value: `${name}/${kind}` }]),
  ) as DocumentRenderer['defaults'],
  name,
})

export const themes = {
  aurora: theme('jsx', 'aurora'),
  citrine: theme('typst', 'citrine'),
  onyx: theme('typst', 'onyx'),
  orion: theme('jsx', 'orion'),
}

const remote = (format: TemplateFormat): DocumentRenderer => ({
  defaults: themes[format === 'jsx' ? 'aurora' : 'citrine'].documents,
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
})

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
