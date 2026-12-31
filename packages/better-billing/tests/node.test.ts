/** La conversion vers un serveur HTTP de Node, donc Express (BB-31). */
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { contract, createBilling, definePlugin } from '../src/core/index.js'
import { toNodeHandler } from '../src/node/index.js'

const api = contract('echo', 1)
const say = api.command('say', { input: z.object({ text: z.string() }), output: z.unknown() })

const billing = createBilling({
  plugins: [
    definePlugin(api.define([say]), {
      commands: {
        say: { access: { action: 'echo.say' }, handler: (_ctx, { text }) => text, http: true },
      },
    }),
  ],
  authorize: ({ action, caller }) => action === 'echo.say' && caller.id === 'awa',
})

const handle = toNodeHandler(billing, {
  caller: (request) => ({ id: String(request.headers['x-user']), type: 'user' }),
})
const server = createServer((request, response) => {
  // Comme `app.use('/api/billing', …)` : Express retire le préfixe de `url`.
  Object.assign(request, { originalUrl: request.url, url: '/stripped' })
  handle(request, response)
})
let host = ''

beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => {
  server.close()
})

const post = (user: string, origin = host) =>
  fetch(`${host}/api/billing/echo/say`, {
    body: JSON.stringify({ text: 'bonjour' }),
    headers: { 'content-type': 'application/json', origin, 'x-user': user },
    method: 'POST',
  })

describe('a Node server', () => {
  it('passes the request and writes the answer back', async () => {
    const answer = await post('awa')
    expect(answer.status).toBe(200)
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(await answer.json()).toBe('bonjour')
  })

  it('keeps the refusals', async () => {
    expect((await post('bruno')).status).toBe(404)
    expect((await post('awa', 'https://elsewhere.test')).status).toBe(403)
  })
})
