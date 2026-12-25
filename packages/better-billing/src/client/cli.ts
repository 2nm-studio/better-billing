#!/usr/bin/env node
/** `better-billing-client <adresse ou fichier> --out src/billing-api.ts` */
import { readFile, writeFile } from 'node:fs/promises'
import { argv, exit, stderr, stdout } from 'node:process'
import { parseArgs } from 'node:util'
import { generate } from './generate.js'

const USAGE = `usage: better-billing-client <openapi url or file> --out <file.ts> [--header "name: value"]`
const REMOTE = /^https?:\/\//u

const read = async (source: string, headers: readonly string[]): Promise<string> => {
  if (!REMOTE.test(source)) {
    return await readFile(source, 'utf8')
  }
  const response = await fetch(source, {
    headers: headers.map((header): [string, string] => {
      const colon = header.indexOf(':')
      return [header.slice(0, colon).trim(), header.slice(colon + 1).trim()]
    }),
  })
  if (!response.ok) {
    throw new Error(`${source} answered ${response.status}`)
  }
  return await response.text()
}

try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    args: argv.slice(2),
    options: {
      header: { multiple: true, type: 'string' },
      out: { type: 'string' },
    },
  })
  const [source] = positionals
  if (!(source && values.out)) {
    throw new Error(USAGE)
  }
  const document = JSON.parse(await read(source, values.header ?? []))
  await writeFile(values.out, generate(document))
  stdout.write(`better-billing-client: ${values.out}\n`)
} catch (error) {
  stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  exit(1)
}
