/** Les documents de `invoicing` dessinés par Typst. */
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { DocumentData, DocumentRenderer } from '@2nm-studio/better-billing/invoicing/contract'
import { NodeCompiler } from '@myriaddreamin/typst-ts-node-compiler'

const folder = (name: string): string => fileURLToPath(new URL(`../../${name}`, import.meta.url))

const theme = (name: string) => ({
  documents: Object.fromEntries(
    ['invoice', 'quote', 'receipt', 'credit-note', 'debit-note', 'refund'].map((kind) => [
      kind,
      { file: folder(`templates/${name}-${kind}.typ`), format: 'typst' as const, name },
    ]),
  ) as DocumentRenderer['defaults'],
  name,
})

/** Les thèmes fournis. */
export const typstTemplates = { citrine: theme('citrine'), onyx: theme('onyx') }

/** Typst lit des octets, pas une adresse `data:`. */
const inputsOf = ({ logo, ...data }: DocumentData): string =>
  JSON.stringify({
    ...data,
    ...(logo ? { logoBytes: [...Buffer.from(logo.slice(logo.indexOf(',') + 1), 'base64')] } : {}),
  })

export const typstRenderer = (): DocumentRenderer => {
  const compilers = new Map<string, NodeCompiler>()
  const compilerFor = (workspace: string): NodeCompiler => {
    const known = compilers.get(workspace)
    if (known) {
      return known
    }
    const compiler = NodeCompiler.create({
      fontArgs: [{ fontPaths: [folder('fonts')] }],
      workspace,
    })
    compilers.set(workspace, compiler)
    return compiler
  }
  return {
    defaults: typstTemplates.citrine.documents,
    format: 'typst',
    render: ({ file, value }, data) => {
      let main: { mainFileContent: string } | { mainFilePath: string }
      let workspace = process.cwd()
      if (typeof value === 'string') {
        main = { mainFileContent: value }
      } else if (file === undefined) {
        return Promise.reject(new Error('template: a Typst source or a .typ file is expected'))
      } else {
        main = { mainFilePath: resolve(file) }
        workspace = dirname(resolve(file))
      }
      const compiler = compilerFor(workspace)
      try {
        const bytes = compiler.pdf(
          { ...main, inputs: { data: inputsOf(data) } },
          { creationTimestamp: Math.floor(Date.parse(data.issuedAt) / 1000) },
        )
        return Promise.resolve(new Uint8Array(bytes))
      } catch (error) {
        return Promise.reject(error)
      } finally {
        compiler.evictCache(10)
      }
    },
  }
}
