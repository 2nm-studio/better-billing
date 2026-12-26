/** Les entrées brutes : une adresse sans appelant, dont le plugin reçoit la requête telle quelle. */
import { describe, expect, it, vi } from 'vitest'
import type { MountOptions, RawRequest } from '../src/core/index.js'
import { contract, createBilling, definePlugin } from '../src/core/index.js'

const inbox = <const Id extends string>(
  id: Id,
  seen: RawRequest[] = [],
  { basePath }: MountOptions = {},
  answer: () => Response = () => new Response(null, { status: 204 }),
) =>
  definePlugin(contract(id, 1).define([]), {
    basePath,
    raw: {
      handle: (_ctx, request) => {
        seen.push(request)
        return Promise.resolve(answer())
      },
      routes: [{ path: 'bank/notify', title: 'Banque' }],
    },
  })

const post = (path: string, body = '{"ok":1}') =>
  new Request(`https://app.example${path}`, {
    body,
    headers: { origin: 'https://bank.example', 'x-signature': 'abc' },
    method: 'POST',
  })

describe('a raw entry', () => {
  it('receives the request as it is, without a caller, from any site', async () => {
    const seen: RawRequest[] = []
    const billing = createBilling({ plugins: [inbox('inbox', seen)] })

    const response = await billing.$handler(post('/api/billing/inbox/bank/notify'), {
      caller: null,
    })

    expect(response.status).toBe(204)
    expect(seen).toMatchObject([
      {
        body: '{"ok":1}',
        headers: { 'x-signature': 'abc' },
        method: 'POST',
        path: 'bank/notify',
        url: 'https://app.example/api/billing/inbox/bank/notify',
      },
    ])
  })

  it('follows the address of its plugin, which the server must mount', async () => {
    const seen: RawRequest[] = []
    const billing = createBilling({ plugins: [inbox('inbox', seen, { basePath: '/entrees' })] })

    await billing.$handler(post('/entrees/bank/notify'), { caller: null })

    expect(seen).toHaveLength(1)
    expect(billing.$registry.mounts).toContain('/entrees')
    expect(billing.$registry.raw).toStrictEqual([
      { path: '/entrees/bank/notify', plugin: 'inbox', title: 'Banque' },
    ])
  })

  it('refuses more than one megabyte without calling the plugin', async () => {
    const seen: RawRequest[] = []
    const billing = createBilling({ plugins: [inbox('inbox', seen)] })

    const response = await billing.$handler(
      post('/api/billing/inbox/bank/notify', 'a'.repeat(1_048_577)),
      { caller: null },
    )

    expect(response.status).toBe(413)
    expect(seen).toStrictEqual([])
  })

  it('answers 500 when the plugin fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const billing = createBilling({
      plugins: [
        inbox('inbox', [], {}, () => {
          throw new Error('down')
        }),
      ],
    })

    const response = await billing.$handler(post('/api/billing/inbox/bank/notify'), {
      caller: null,
    })

    expect(response.status).toBe(500)
    logged.mockRestore()
  })

  it('cannot share its address with another plugin', () => {
    expect(() =>
      createBilling({
        plugins: [
          inbox('inbox', [], { basePath: '/entrees' }),
          inbox('other', [], { basePath: '/entrees' }),
        ],
      }),
    ).toThrow(expect.objectContaining({ code: 'HTTP_ADDRESS_CONFLICT' }))
  })

  it('leaves no address reserved by the core', () => {
    expect(() =>
      createBilling({ plugins: [inbox('inbox', [], { basePath: '/api/billing/webhooks' })] }),
    ).not.toThrow()
  })
})
