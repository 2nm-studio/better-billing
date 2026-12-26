/** `better-billing routes` : un fichier de route TanStack Start par préfixe de plugin. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import type { Loaded } from './load.js'

const HEADER = '// Généré par better-billing : ne pas modifier.'
const ROUTE_FILE = '$.ts'

export interface Plan {
  readonly remove: readonly string[]
  readonly write: ReadonlyMap<string, string>
}

const specifier = (from: string, to: string): string => {
  const path = relative(from, to).split(sep).join('/')
  return path.startsWith('.') ? path : `./${path}`
}

const handlersFile = (billing: string, named: boolean): string => {
  const name = basename(billing, extname(billing))
  const imported = named ? '{ billing }' : 'billing'
  return `// Créé une fois par better-billing : ce fichier est à vous.
import ${imported} from './${name}'

// À compléter : lire votre session et rendre l'appelant.
const callerOf = async (_request: Request) => null

const forward = async ({ request }: { request: Request }) =>
  billing.$handler(request, { caller: await callerOf(request) })

export const handlers = {
  DELETE: forward,
  GET: forward,
  PATCH: forward,
  POST: forward,
  PUT: forward,
}
`
}

const routeFile = (prefix: string, folder: string, handlers: string): string =>
  `${HEADER}
import { createFileRoute } from '@tanstack/react-router'
import { handlers } from '${specifier(folder, handlers)}'

export const Route = createFileRoute('${prefix}/$')({ server: { handlers } })
`

/** Les fichiers de routes qui portent notre en-tête. */
const generated = (folder: string): readonly string[] => {
  if (!existsSync(folder)) {
    return []
  }
  return readdirSync(folder, { encoding: 'utf8', recursive: true })
    .filter((path) => basename(path) === ROUTE_FILE)
    .map((path) => join(folder, path))
    .filter((path) => readFileSync(path, 'utf8').startsWith(HEADER))
}

export const planRoutes = ({
  billing,
  file,
  folder,
  named,
}: {
  readonly billing: Loaded
  readonly file: string
  readonly folder: string
  readonly named: boolean
}): Plan => {
  const handlers = join(dirname(file), 'billing-route')
  const write = new Map<string, string>()
  if (!existsSync(`${handlers}.ts`)) {
    write.set(`${handlers}.ts`, handlersFile(file, named))
  }
  const wanted = new Set<string>()
  const { prefixes, publicPaths } = billing.$registry
  // Les fichiers publics restent sous l'adresse de base, même si tous les plugins sont ailleurs.
  const files = publicPaths.map((path) => path.slice(0, path.lastIndexOf('/')))
  for (const prefix of new Set([...Object.values(prefixes).flat(), ...files])) {
    const directory = resolve(folder, `.${prefix}`)
    const path = join(directory, ROUTE_FILE)
    const content = routeFile(prefix, directory, handlers)
    const current = existsSync(path) ? readFileSync(path, 'utf8') : undefined
    wanted.add(path)
    if (current !== undefined && !current.startsWith(HEADER)) {
      throw new Error(`${path} is yours: move it, or point -d elsewhere`)
    }
    if (current !== content) {
      write.set(path, content)
    }
  }
  return { remove: generated(folder).filter((path) => !wanted.has(path)), write }
}

export const applyPlan = async ({ remove, write }: Plan): Promise<void> => {
  await Promise.all(remove.map(async (path) => await rm(path)))
  await Promise.all(
    [...write].map(async ([path, content]) => {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, content)
    }),
  )
}
