/** Une commande qui reconnaît elle-même son appelant, et les adresses relatives (BB-39). */
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { MountOptions, RawRequest } from '../src/core/index.js'
import { contract, createBilling, definePlugin } from '../src/core/index.js'

const inbox = <const Id extends string>(id: Id, seen: unknown[] = [], mount: MountOptions = {}) => {
  const api = contract(id, 1)
  const receive = api.command('receive', {
    input: z.object({ text: z.string() }),
    output: z.unknown(),
  })
  const where = api.query('where', {
    input: z.object({}),
    output: z.object({ path: z.string(), url: z.string().nullable() }),
  })
  return definePlugin(api.define([receive, where]), {
    ...mount,
    commands: {
      receive: {
        handler: (_ctx, input) => {
          seen.push(input)
          return new Response(input.text, { status: 201 })
        },
        http: {
          accept: (_ctx: unknown, { body, headers, path }: RawRequest) =>
            headers['x-signature'] === 'good'
              ? { caller: { id: path, type: 'provider' }, input: { text: body } }
              : new Response(null, { status: 401 }),
        },
      },
    },
    queries: { where: { handler: (ctx) => ctx.mount } },
  })
}

const post = (path: string, signature = 'good', body = 'bonjour') =>
  new Request(`https://app.example${path}`, {
    body,
    headers: { origin: 'https://bank.example', 'x-signature': signature },
    method: 'POST',
  })

const send = (
  billing: { $handler: ReturnType<typeof createBilling>['$handler'] },
  request: Request,
) => billing.$handler(request, { caller: null })

describe('a command that recognizes its caller', () => {
  it('receives the raw request, from any site, and answers with its response', async () => {
    const seen: unknown[] = []
    const billing = createBilling({ plugins: [inbox('inbox', seen)] })

    const response = await send(billing, post('/api/billing/inbox/bank/notify'))

    expect(response.status).toBe(201)
    await expect(response.text()).resolves.toBe('bonjour')
    expect(seen).toStrictEqual([{ text: 'bonjour' }])
  })

  it('does not run when the request is refused', async () => {
    const seen: unknown[] = []
    const billing = createBilling({ plugins: [inbox('inbox', seen)] })

    const response = await send(billing, post('/api/billing/inbox/bank/notify', 'bad'))

    expect(response.status).toBe(401)
    expect(seen).toStrictEqual([])
  })

  it('refuses more than one megabyte', async () => {
    const billing = createBilling({ plugins: [inbox('inbox')] })

    const response = await send(
      billing,
      post('/api/billing/inbox/a', 'good', 'a'.repeat(1_048_577)),
    )

    expect(response.status).toBe(413)
  })
})

describe('the address of a plugin', () => {
  it('follows a relative path under the base path', async () => {
    const billing = createBilling({
      plugins: [inbox('inbox', [], { relativePath: '/entrants' })],
      publicUrl: 'https://app.example/',
    })

    expect((await send(billing, post('/api/billing/entrants/a'))).status).toBe(201)
    await expect(billing.inbox.where({})).resolves.toStrictEqual({
      path: '/api/billing/entrants',
      url: 'https://app.example/api/billing/entrants',
    })
  })

  it('takes an absolute base path first, and has no url without a public one', async () => {
    const billing = createBilling({
      plugins: [inbox('inbox', [], { basePath: '/a', relativePath: '/b' })],
    })

    expect((await send(billing, post('/a/x'))).status).toBe(201)
    expect(billing.$registry.mounts).toContain('/a')
    await expect(billing.inbox.where({})).resolves.toStrictEqual({ path: '/a', url: null })
  })

  it('cannot be shared by two plugins that receive', () => {
    expect(() =>
      createBilling({
        plugins: [inbox('inbox', [], { basePath: '/a' }), inbox('other', [], { basePath: '/a' })],
      }),
    ).toThrow(expect.objectContaining({ code: 'HTTP_ADDRESS_CONFLICT' }))
  })
})
