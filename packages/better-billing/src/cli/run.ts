/** La ligne de commande `better-billing` (BB-43), sans le processus : elle rend son code de sortie. */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { Command } from 'commander'
import { documentAt, documentFrom, headersFrom, writeClient } from './client.js'
import { findBillingFiles } from './find.js'
import { loadBilling } from './load.js'
import { applyPlan, planRoutes } from './routes.js'

/** Les questions posées dans un terminal ; absentes, la commande échoue au lieu de demander. */
export interface Prompts {
  readonly authenticate: () => Promise<Readonly<Record<string, string>>>
  readonly choose: (files: readonly string[]) => Promise<string>
}

export interface Io {
  readonly cwd: string
  readonly print: (line: string) => void
  readonly prompts?: Prompts | undefined
}

const TANSTACK = '@tanstack/react-start'

const billingFileIn = async (from: string | undefined, { cwd, print, prompts }: Io) => {
  if (from) {
    return resolve(cwd, from)
  }
  const found = findBillingFiles(cwd)
  const [first, second] = found
  if (!first) {
    throw new Error('no billing.ts found: pass -f <file>, or -u <url> for `client`')
  }
  const names = found.map((file) => relative(cwd, file))
  if (second && !prompts) {
    throw new Error(`several billing files: ${names.join(', ')}. Pass -f <file>`)
  }
  const chosen = second && prompts ? resolve(cwd, await prompts.choose(names)) : first
  print(`better-billing: ${relative(cwd, chosen)}`)
  return chosen
}

interface ClientFlags {
  readonly from?: string
  readonly header: readonly string[]
  readonly out?: string
  readonly token?: string
  readonly url?: string
}

const defaultOut = (cwd: string): string =>
  existsSync(join(cwd, 'src')) ? join(cwd, 'src', 'billing-api.ts') : join(cwd, 'billing-api.ts')

const client = async ({ from, header, out, token, url }: ClientFlags, io: Io): Promise<void> => {
  const { cwd, print } = io
  const file = url ? undefined : await billingFileIn(from, io)
  const document = file
    ? await documentFrom((await loadBilling(file)).billing)
    : await documentAt(url ?? '', headersFrom(header, token), io)
  const beside = file ? join(dirname(file), 'billing-api.ts') : defaultOut(cwd)
  const target = out ? resolve(cwd, out) : beside
  await writeClient(document, target)
  print(`better-billing: wrote ${relative(cwd, target)}`)
}

interface RoutesFlags {
  readonly check?: boolean
  readonly dir?: string
  readonly from?: string
}

const usesTanstack = (cwd: string): boolean => {
  const manifest = join(cwd, 'package.json')
  if (!existsSync(manifest)) {
    return false
  }
  const { dependencies, devDependencies } = JSON.parse(readFileSync(manifest, 'utf8'))
  return Boolean(dependencies?.[TANSTACK] ?? devDependencies?.[TANSTACK])
}

const routesFolder = (cwd: string, dir: string | undefined): string => {
  if (dir) {
    return resolve(cwd, dir)
  }
  const found = ['src/routes', 'app/routes'].find((folder) => existsSync(join(cwd, folder)))
  return join(cwd, found ?? 'src/routes')
}

const routes = async ({ check, dir, from }: RoutesFlags, io: Io): Promise<number> => {
  const { cwd, print } = io
  if (!(dir || usesTanstack(cwd))) {
    print(`better-billing: ${TANSTACK} is not in package.json, nothing to generate`)
    return 0
  }
  const file = await billingFileIn(from, io)
  const { billing, named } = await loadBilling(file)
  const plan = planRoutes({ billing, file, folder: routesFolder(cwd, dir), named })
  if (check) {
    const stale = [...plan.write.keys(), ...plan.remove]
    for (const path of stale) {
      print(`better-billing: out of date: ${relative(cwd, path)}`)
    }
    if (stale.length === 0) {
      return 0
    }
    print('better-billing: run `better-billing routes`')
    return 1
  }
  await applyPlan(plan)
  for (const path of plan.write.keys()) {
    print(`better-billing: wrote ${relative(cwd, path)}`)
  }
  for (const path of plan.remove) {
    print(`better-billing: removed ${relative(cwd, path)}`)
  }
  return 0
}

const collect = (value: string, previous: readonly string[]): readonly string[] => [
  ...previous,
  value,
]

export const run = async (args: readonly string[], io: Io): Promise<number> => {
  let status = 0
  const program = new Command('better-billing')
    .exitOverride()
    .configureOutput({ writeErr: io.print, writeOut: io.print })
  program
    .command('client')
    .description('write the client SDK file')
    .option('-f, --from <file>', 'the file that calls createBilling')
    .option('-u, --url <url>', 'the OpenAPI document of a server, or a JSON file')
    .option('-o, --out <file>', 'the file to write')
    .option('-H, --header <header>', '"name: value", repeatable', collect, [])
    .option('-t, --token <token>', 'sent as a Bearer token')
    .action(async (flags: ClientFlags) => await client(flags, io))
  program
    .command('routes')
    .description('write the route files of TanStack Start')
    .option('-f, --from <file>', 'the file that calls createBilling')
    .option('-d, --dir <folder>', 'the routes folder')
    .option('-c, --check', 'write nothing, fail if something is out of date')
    .action(async (flags: RoutesFlags) => {
      status = await routes(flags, io)
    })
  try {
    await program.parseAsync([...args], { from: 'user' })
    return status
  } catch (error) {
    // `commander` a déjà écrit ses propres refus, et l'aide sort avec 0.
    if (error instanceof Error && 'exitCode' in error && typeof error.exitCode === 'number') {
      return error.exitCode
    }
    io.print(`better-billing: ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }
}
