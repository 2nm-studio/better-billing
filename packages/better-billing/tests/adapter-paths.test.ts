/** Les adresses déplacées (base, plugin, point de réception) derrière chaque façon de brancher. */
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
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
    fallback: () => true,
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

type Ask = (path: string, request: RequestInit) => Promise<Response>

const caller = { id: 'awa', type: 'user' }
let kit: Awaited<ReturnType<typeof start>>
const servers: { close: () => void }[] = []

beforeAll(async () => {
  kit = await start()
})
afterAll(async () => {
  for (const server of servers) {
    server.close()
  }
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

  it('answer behind a Node server, so behind Express', async () => {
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
})
