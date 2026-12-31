/** `better-billing client` : le fichier du client SDK, depuis le code ou depuis un serveur. */
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { generate } from '../client/generate.js'
import { openapi } from '../plugins/api-reference/openapi.js'
import type { Loaded } from './load.js'
import type { Prompts } from './run.js'

const REMOTE = /^https?:\/\//u

type Sent = Readonly<Record<string, string>>

/** Le document que servirait `openapi()`, calculé sans serveur ni appelant. */
export const documentFrom = async ({ $registry }: Loaded): Promise<string> => {
  const page = openapi().pages.document
  if (!page?.respond) {
    throw new Error('the OpenAPI document cannot be built')
  }
  const { body } = await page.respond({ basePath: '', registry: $registry, rest: '' })
  return String(body)
}

export const headersFrom = (written: readonly string[], token: string | undefined): Sent => ({
  ...(token ? { authorization: `Bearer ${token}` } : {}),
  ...Object.fromEntries(
    written.map((header) => {
      const colon = header.indexOf(':')
      if (colon < 1) {
        throw new Error('write a header as "name: value"')
      }
      return [header.slice(0, colon).trim(), header.slice(colon + 1).trim()]
    }),
  ),
})

/** Un fichier, ou une adresse ; un 401 demande l'authentification puis recommence. */
export const documentAt = async (
  source: string,
  headers: Sent,
  io: { readonly cwd: string; readonly prompts?: Prompts | undefined },
): Promise<string> => {
  if (!REMOTE.test(source)) {
    return await readFile(resolve(io.cwd, source), 'utf8')
  }
  const response = await fetch(source, { headers })
  if (response.status === 401) {
    if (!io.prompts) {
      throw new Error(`${source} answered 401: pass -t <token> or -H "name: value"`)
    }
    const added = await io.prompts.authenticate()
    return await documentAt(source, { ...headers, ...added }, io)
  }
  if (!response.ok) {
    throw new Error(`${source} answered ${response.status}`)
  }
  return await response.text()
}

export const writeClient = async (document: string, out: string): Promise<void> => {
  await writeFile(out, generate(JSON.parse(document)))
}
