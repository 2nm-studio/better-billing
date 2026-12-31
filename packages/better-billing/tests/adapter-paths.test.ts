/** Les adresses déplacées (base, plugin, point de réception) derrière chaque façon de brancher. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import express from 'express'
import { Hono } from 'hono'
import { createServer as createViteServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { run } from '../src/cli/run.js'
import { contract, definePlugin } from '../src/core/index.js'
import { toNodeHandler } from '../src/node/index.js'
import { defineWebhook } from '../src/plugins/webhooks/contract/index.js'
import { webhooks } from '../src/plugins/webhooks/index.js'
import { testBilling } from './kit/index.js'

const echo = (
  id: string,
  mount: { readonly basePath?: string; readonly relativePath?: string },
) => {
  const api = contract(id, 1)
  const say = api.command('say', { input: z.object({}), output: z.unknown() })
  return definePlugin(api.define([say]), {
    ...mount,
    commands: { say: { access: { action: `${id}.say` }, handler: () => id, http: true } },
  })
}

const bank = defineWebhook({
  handle: () => ({ status: 'processed', statusCode: 201 }),
  id: 'bank',
  parse: ({ body }) => ({ data: body, id: body }),
  path: 'partners/bank-paid',
  verify: () => true,
})

const start = async () =>
  await testBilling({
    basePath: '/base',
    authorize: () => true,
    plugins: [
      echo('plain', {}),
      echo('relative', { relativePath: '/moved/here' }),
      echo('absolute', { basePath: '/elsewhere' }),
      webhooks({ receives: [bank], relativePath: '/hooks' }),
    ],
  })

const ADDRESSES = [
  ['/base/plain/say', 200],
  ['/base/moved/here/say', 200],
  ['/elsewhere/say', 200],
  ['/base/hooks/partners/bank-paid', 201],
] as const

/** Une application TanStack Start réduite à ses routes, écrite comme dans le manuel. */
const FORWARD = `const forward = async ({ request }) =>
  await globalThis.billingUnderTest.$handler(request, { caller: { id: 'awa', type: 'user' } })`

const route = (prefix: string): string => `import { createFileRoute } from '@tanstack/react-router'
${FORWARD}
export const Route = createFileRoute('${prefix}/$')({ server: { handlers: { POST: forward } } })
`

/** Ce qu'il faut à toute application Start. */
const SKELETON = {
  'src/router.ts': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`,
  'src/routes/__root.tsx': `import { createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute()
`,
}

const START_APP: Readonly<Record<string, string>> = {
  ...SKELETON,
  'src/routes/base/$.ts': route('/base'),
  'src/routes/elsewhere/$.ts': route('/elsewhere'),
}

/**
 * Sans fichier de route : un global middleware lit `mounts`, et le middleware placé
 * avant lui s'applique aussi à Billing (ici, il reconnaît l'appelant).
 */
const START = `import { createMiddleware, createStart } from '@tanstack/react-start'

const auth = createMiddleware().server(async ({ next }) => {
  const result = await next({ context: { caller: { id: 'awa', type: 'user' } } })
  globalThis.seenByAuth.push(result.response.status)
  return result
})

const billingMiddleware = createMiddleware().server(({ context, next, pathname, request }) => {
  const billing = globalThis.billingUnderTest
  return billing.$registry.mounts.some((prefix) => pathname.startsWith(prefix + '/'))
    ? billing.$handler(request, { caller: context.caller })
    : next()
})

export const startInstance = createStart(() => ({ requestMiddleware: [auth, billingMiddleware] }))
`

const MIDDLEWARE_APP: Readonly<Record<string, string>> = {
  ...SKELETON,
  'src/start.ts': START,
}

const writeStartApp = (files: Readonly<Record<string, string>>): string => {
  const root = mkdtempSync(fileURLToPath(new URL('.generated-', import.meta.url)))
  for (const [name, content] of Object.entries(files)) {
    const file = join(root, name)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, content)
  }
  return root
}

type Ask = (path: string, request: RequestInit) => Promise<Response>

const caller = { id: 'awa', type: 'user' }
let kit: Awaited<ReturnType<typeof start>>
const servers: { close: () => unknown }[] = []

beforeAll(async () => {
  kit = await start()
})
afterAll(async () => {
  await Promise.all(servers.map(async (server) => await server.close()))
  await kit.close()
})

const answers = async (ask: Ask, origin: string, tag: string) =>
  await Promise.all(
    ADDRESSES.map(async ([path]) => {
      const answer = await ask(path, {
        body: path.includes('hooks') ? tag : '{}',
        headers: { 'content-type': 'application/json', origin },
        method: 'POST',
      })
      return [path, answer.status]
    }),
  )

describe('moved addresses', () => {
  it('answer through $handler, and documentation shows the same', async () => {
    const ask: Ask = async (path, request) =>
      await kit.billing.$handler(new Request(`https://app.test${path}`, request), { caller })

    await expect(answers(ask, 'https://app.test', 'web')).resolves.toStrictEqual(ADDRESSES)
    expect(kit.billing.$registry.addresses.map(({ path }) => path)).toStrictEqual([
      '/base/hooks/partners/bank-paid',
    ])
  })

  it('answer behind a Node server, so behind any Node server', async () => {
    const handle = toNodeHandler(kit.billing, { caller: () => caller })
    const server = createServer((request, response) => {
      handle(request, response)
    })
    servers.push(server)
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    const ask: Ask = async (path, request) => await fetch(`${host}${path}`, request)

    await expect(answers(ask, host, 'node')).resolves.toStrictEqual(ADDRESSES)
  })

  it('answer behind Hono, mounted from the registry', async () => {
    const app = new Hono()
    const forward = async (request: Request) => await kit.billing.$handler(request, { caller })
    for (const prefix of kit.billing.$registry.mounts) {
      app.all(`${prefix}/*`, (c) => forward(c.req.raw))
    }
    const ask: Ask = async (path, request) => await app.request(`http://app.test${path}`, request)

    expect(kit.billing.$registry.mounts).toStrictEqual(['/base', '/elsewhere'])
    await expect(answers(ask, 'http://app.test', 'hono')).resolves.toStrictEqual(ADDRESSES)
  })

  it('answer behind Express, mounted as the manual says', async () => {
    const app = express()
    app.use([...kit.billing.$registry.mounts], toNodeHandler(kit.billing, { caller: () => caller }))
    app.use(express.json())
    const server = app.listen(0, '127.0.0.1')
    servers.push(server)
    await new Promise((done) => server.once('listening', done))
    const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    const ask: Ask = async (path, request) => await fetch(`${host}${path}`, request)

    await expect(answers(ask, host, 'express')).resolves.toStrictEqual(ADDRESSES)
  })

  it('answer in TanStack Start through the files `better-billing routes` writes', async () => {
    const root = writeStartApp({
      ...SKELETON,
      'src/billing.ts': `import { createBilling } from '@2nm-studio/better-billing'
export const billing = globalThis.billingUnderTest ?? createBilling({ plugins: [] })
`,
    })
    Reflect.set(globalThis, 'billingUnderTest', kit.billing)
    const printed: string[] = []
    const status = await run(['routes', '-f', 'src/billing.ts', '-d', 'src/routes'], {
      cwd: root,
      print: (line) => printed.push(line),
    })
    expect(printed.join('\n')).toContain('billing-route.ts')
    expect(status).toBe(0)
    // Le seul fichier à compléter : qui appelle.
    const handlers = join(root, 'src/billing-route.ts')
    writeFileSync(
      handlers,
      readFileSync(handlers, 'utf8').replace('=> null', "=> ({ id: 'awa', type: 'user' })"),
    )
    const server = await createViteServer({
      configFile: false,
      logLevel: 'error',
      plugins: [tanstackStart()],
      root,
      server: { host: '127.0.0.1', port: 0 },
    })
    servers.push({
      close: async () => {
        await server.close()
        rmSync(root, { force: true, recursive: true })
      },
    })
    await server.listen()
    const address = server.httpServer?.address() as AddressInfo
    const host = `http://127.0.0.1:${address.port}`
    const ask: Ask = async (path, request) => await fetch(`${host}${path}`, request)

    await expect(answers(ask, host, 'generated')).resolves.toStrictEqual(ADDRESSES)
  }, 60_000)

  it.each([
    ['one route file per prefix', START_APP, 'start', []],
    [
      'a global middleware, without route files',
      MIDDLEWARE_APP,
      'middleware',
      [200, 200, 200, 201],
    ],
  ])(
    'answer in TanStack Start through %s',
    async (_title, files, tag, seen) => {
      const seenByAuth: number[] = []
      Reflect.set(globalThis, 'seenByAuth', seenByAuth)
      // L'application le relit là : Vite la charge à part, dans le même processus.
      Reflect.set(globalThis, 'billingUnderTest', kit.billing)
      const root = writeStartApp(files)
      const server = await createViteServer({
        configFile: false,
        logLevel: 'error',
        plugins: [tanstackStart()],
        root,
        server: { host: '127.0.0.1', port: 0 },
      })
      servers.push({
        close: async () => {
          await server.close()
          rmSync(root, { force: true, recursive: true })
        },
      })
      await server.listen()
      const address = server.httpServer?.address() as AddressInfo
      const host = `http://127.0.0.1:${address.port}`
      const ask: Ask = async (path, request) => await fetch(`${host}${path}`, request)

      await expect(answers(ask, host, tag)).resolves.toStrictEqual(ADDRESSES)
      expect(seenByAuth.toSorted((a, b) => a - b)).toStrictEqual(seen)
    },
    60_000,
  )
})
