// Écrit le manuel (PDF et EPUB) dans `manual/`, toujours sous les mêmes noms.
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fumadocsMdx } from 'fumadocs-mdx/vite'
import { createServer } from 'vite'

const root = path.resolve(import.meta.dirname, '..')
const output = path.resolve(root, '../../manual')
const pdf = path.join(output, 'better-billing-manuel.pdf')
const epub = path.join(output, 'better-billing-manuel.epub')
// Le PDF est imprimé par le Chrome déjà installé (son chemin peut être passé en argument).
const chrome = process.argv[2] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const server = await createServer({
  appType: 'custom',
  configFile: false,
  logLevel: 'error',
  plugins: [fumadocsMdx()],
  resolve: { tsconfigPaths: true },
  root,
  server: { hmr: false, middlewareMode: true, ws: false },
})
const work = await mkdtemp(path.join(tmpdir(), 'manual-'))

try {
  const manual = await server.ssrLoadModule('/src/lib/manual.ts')
  const page = path.join(work, 'manual.html')
  await writeFile(page, await manual.printableManual())
  execFileSync(
    chrome,
    [
      '--headless',
      '--disable-gpu',
      '--no-pdf-header-footer',
      '--generate-pdf-document-outline',
      `--user-data-dir=${path.join(work, 'profile')}`,
      `--print-to-pdf=${pdf}`,
      pathToFileURL(page).href,
    ],
    { stdio: 'ignore', timeout: 120_000 },
  )
  await manual.writeEpub(epub)
  const written = await Promise.all(
    [pdf, epub].map(async (file) => {
      const { size } = await stat(file)
      return `${path.basename(file)} : ${Math.round(size / 1024)} Ko`
    }),
  )
  process.stdout.write(`${written.join('\n')}\n`)
} finally {
  await server.close()
  await rm(work, { force: true, recursive: true })
}
