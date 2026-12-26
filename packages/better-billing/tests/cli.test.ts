/** La commande `better-billing` : trouver billing.ts, le client et les fichiers de routes (BB-43). */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { findBillingFiles } from '../src/cli/find.js'
import type { Prompts } from '../src/cli/run.js'
import { run } from '../src/cli/run.js'
import { createBilling } from '../src/core/index.js'
import { openapi } from '../src/plugins/api-reference/openapi.js'

const made: string[] = []
afterAll(() => {
  for (const root of made) {
    rmSync(root, { force: true, recursive: true })
  }
})

const START = JSON.stringify({ dependencies: { '@tanstack/react-start': '1' } })

/** Un projet d'application sous `tests/`, pour que ses imports relatifs se résolvent. */
const project = (files: Readonly<Record<string, string>>): string => {
  const root = mkdtempSync(fileURLToPath(new URL('.generated-', import.meta.url)))
  made.push(root)
  for (const [name, content] of Object.entries({ 'package.json': START, ...files })) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), content)
  }
  return root
}

const found = `import { createBilling } from '@2nm-studio/better-billing'
export const billing = createBilling({ plugins: [] })
`

/** Depuis `<projet>/src/billing.ts`, les sources de la bibliothèque. */
const billingFile = (mount: string): string => `
import { z } from '../../../node_modules/zod/index.js'
import { contract, createBilling, definePlugin } from '../../../src/core/index.js'
import { openapi } from '../../../src/plugins/api-reference/openapi.js'

const api = contract('catalog', 1)
const create = api.command('createProduct', { input: z.object({}), output: z.object({}) })
const catalog = definePlugin(api.define([create]), {
  ...${mount || '{}'},
  commands: {
    createProduct: { access: { action: 'catalog.manage' }, handler: () => ({}), http: true },
  },
})

export const billing = createBilling({ authorize: () => true, plugins: [catalog, openapi()] })
`

const said: string[] = []
const io = (cwd: string, ask?: Prompts) => ({
  cwd,
  print: (line: string) => {
    said.push(line)
  },
  prompts: ask,
})
afterEach(() => {
  said.length = 0
})

describe('finding the billing file', () => {
  it('takes a billing.ts that imports the library, in the usual folders first', () => {
    const root = project({
      'deep/inside/billing.ts': found,
      'node_modules/x/billing.ts': found,
      'src/billing.ts': 'export const billing = 1\n',
      'src/lib/billing.ts': found,
    })

    expect(findBillingFiles(root)).toStrictEqual([join(root, 'src/lib/billing.ts')])
  })

  it('looks everywhere else when the usual folders have none', () => {
    const root = project({ 'apps/web/billing.ts': found, 'node_modules/x/billing.ts': found })

    expect(findBillingFiles(root)).toStrictEqual([join(root, 'apps/web/billing.ts')])
  })

  it('fails without a terminal when there are several, and names them', async () => {
    const root = project({ 'billing.ts': found, 'src/billing.ts': found })

    await expect(run(['routes'], io(root))).resolves.toBe(1)
    expect(said.join('\n')).toContain('src/billing.ts')
    expect(said.join('\n')).toContain('-f')
  })

  it('says what to pass when there is none', async () => {
    await expect(run(['client'], io(project({})))).resolves.toBe(1)
    expect(said.join('\n')).toContain('-u')
  })
})

describe('client', () => {
  it('writes next to billing.ts, with the address of a moved plugin', async () => {
    const root = project({ 'src/billing.ts': billingFile("{ basePath: '/produits' }") })

    await run(['client', '-f', 'src/billing.ts'], io(root))
    expect(said).toStrictEqual(['better-billing: wrote src/billing-api.ts'])

    expect(readFileSync(join(root, 'src/billing-api.ts'), 'utf8')).toContain(
      'path: "/produits/create-product"',
    )
  })

  describe('from a server that wants a token', () => {
    const served = createBilling({ plugins: [] })
    const document = JSON.stringify({ openapi: '3.2.0', paths: {} })
    const server = createServer((request, response) => {
      const { authorization, 'x-api-key': key } = request.headers
      const allowed = authorization === 'Bearer letmein' || key === 'letmein'
      response.writeHead(allowed ? 200 : 401).end(allowed ? document : '')
    })
    let url = ''
    beforeAll(async () => {
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
      url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/openapi/document`
    })
    afterAll(() => {
      server.close()
    })

    it('fails without a terminal and names the options', async () => {
      await expect(run(['client', '-u', url], io(project({})))).resolves.toBe(1)
      expect(said.join('\n')).toContain('-t')
      expect(served.$registry.plugins).toStrictEqual([])
    })

    it.each([[['-t', 'letmein']], [['-H', 'x-api-key: letmein', '-H', 'x-trace: 1']]])(
      'accepts %o',
      async (options) => {
        const root = project({})

        await expect(
          run(['client', '-u', url, '-o', 'api.ts', ...options], io(root)),
        ).resolves.toBe(0)
        expect(existsSync(join(root, 'api.ts'))).toBe(true)
      },
    )

    it('asks in a terminal, then tries again, without printing the value', async () => {
      const root = project({})
      const authenticate = vi.fn(async () => ({ 'x-api-key': 'letmein' }))

      await expect(
        run(['client', '-u', url, '-o', 'api.ts'], io(root, { authenticate, choose: vi.fn() })),
      ).resolves.toBe(0)
      expect(authenticate).toHaveBeenCalledTimes(1)
      expect(said.join('\n')).not.toContain('letmein')
    })
  })
})

describe('routes', () => {
  const root = () => project({ 'src/billing.ts': billingFile("{ basePath: '/produits' }") })
  const args = ['routes', '-f', 'src/billing.ts']
  const read = (path: string, file: string) => readFileSync(join(path, file), 'utf8')

  it('writes one file per plugin where it is, and the handlers once', async () => {
    const app = root()

    await expect(run(args, io(app))).resolves.toBe(0)

    expect(read(app, 'src/routes/produits/$.ts')).toContain("createFileRoute('/produits/$')")
    expect(read(app, 'src/routes/produits/$.ts')).toContain("from '../../billing-route'")
    expect(read(app, 'src/routes/api/billing/openapi/$.ts')).toContain(
      "createFileRoute('/api/billing/openapi/$')",
    )
    expect(read(app, 'src/billing-route.ts')).toContain("import { billing } from './billing'")
  })

  it('checks without writing, and never rewrites what is yours', async () => {
    const app = root()

    await expect(run([...args, '-c'], io(app))).resolves.toBe(1)
    expect(existsSync(join(app, 'src/routes'))).toBe(false)
    await run(args, io(app))
    writeFileSync(join(app, 'src/billing-route.ts'), '// à moi\n')

    await expect(run([...args, '-c'], io(app))).resolves.toBe(0)
    await run(args, io(app))
    expect(read(app, 'src/billing-route.ts')).toBe('// à moi\n')
  })

  it('removes what it wrote for an address that moved', async () => {
    const app = root()
    await run(args, io(app))
    writeFileSync(join(app, 'src/billing.ts'), billingFile("{ basePath: '/articles' }"))

    await expect(run([...args, '-c'], io(app))).resolves.toBe(1)
    await run(args, io(app))

    expect(existsSync(join(app, 'src/routes/produits/$.ts'))).toBe(false)
    expect(existsSync(join(app, 'src/routes/articles/$.ts'))).toBe(true)
  })

  it('stops on a file of yours at the same place', async () => {
    const app = root()
    mkdirSync(join(app, 'src/routes/produits'), { recursive: true })
    writeFileSync(join(app, 'src/routes/produits/$.ts'), '// à moi\n')

    await expect(run(args, io(app))).resolves.toBe(1)
    expect(read(app, 'src/routes/produits/$.ts')).toBe('// à moi\n')
  })

  it('has nothing to do in an application without TanStack Start', async () => {
    const app = project({ 'package.json': '{}', 'src/billing.ts': billingFile('') })

    await expect(run([...args, '-c'], io(app))).resolves.toBe(0)
    expect(existsSync(join(app, 'src/routes'))).toBe(false)
  })
})

describe('the start of an application', () => {
  it('warns when a plugin leaves the main address, and names the prefixes', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    createBilling({ plugins: [] })
    expect(warn).not.toHaveBeenCalled()
    createBilling({ authorize: () => true, plugins: [openapi({ basePath: '/produits' })] })

    expect(warn.mock.calls.join(' ')).toContain('/produits')
    expect(warn.mock.calls.join(' ')).toContain('better-billing routes')
    warn.mockRestore()
  })
})
