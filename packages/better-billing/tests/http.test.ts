import { Hono } from 'hono'
import { afterAll, beforeAll, beforeEach, describe, expect, it, it as test, vi } from 'vitest'
import { z } from 'zod'
import type { HttpRoute, Ref } from '../src/core/index.js'
import {
  BillingError,
  CompositionError,
  contract,
  createBilling,
  definePlugin,
} from '../src/core/index.js'
import type { StandardSchema } from '../src/core/schema.js'
import type { TestDatabase } from './database-fixtures.js'
import { databases } from './database-fixtures.js'
import {
  authorize,
  awa,
  bruno,
  claire,
  faulty,
  invoicing,
  relaying,
  reports,
} from './http-fixtures.js'

const HOST = 'https://shop.test'

interface Server {
  readonly $handler: (
    request: Request,
    options: { readonly caller: Ref | null | undefined },
  ) => Promise<Response>
}

interface Sent {
  readonly body?: unknown
  readonly caller?: Ref | null
  readonly headers?: Record<string, string>
  readonly method?: string
  readonly text?: string
}

const WRITES = new Set(['PATCH', 'POST', 'PUT'])

const send = async (
  server: Server,
  path: string,
  { body, caller = awa, headers, method = 'GET', text }: Sent = {},
) => {
  const request = new Request(`${HOST}${path}`, {
    body: text ?? (body === undefined ? null : JSON.stringify(body)),
    headers: headers ?? (WRITES.has(method) ? { 'content-type': 'application/json' } : {}),
    method,
  })
  const response = await server.$handler(request, { caller })
  return { body: await response.json(), headers: response.headers, status: response.status }
}

const denied = { code: 'ACCESS_DENIED', message: 'ACCESS_DENIED: not found' }
const invalid = (field: string) => ({
  code: 'INPUT_INVALID',
  issues: [expect.objectContaining({ path: [field] })],
})

const REPORTS = '/api/billing/reports'

describe('composing the input of an HTTP request', () => {
  const ran: unknown[] = []
  const billing = createBilling({ authorize: () => true, plugins: [reports(ran)] })
  beforeEach(() => {
    ran.length = 0
  })

  it('reads the path and the address, converted as the schema announces', async () => {
    const answer = await send(
      billing,
      `${REPORTS}/customers/user_awa/invoices?status=open&limit=20`,
    )

    expect(answer).toMatchObject({ status: 200 })
    expect(answer.body).toEqual({ customerId: 'user_awa', limit: 20, status: ['open'] })
  })

  it('builds lists, booleans and nullable numbers from text', async () => {
    const answer = await send(
      billing,
      `${REPORTS}/customers/c1/invoices?status=open&status=paid&overdue=false&total=12.5`,
    )

    expect(answer.body).toEqual({
      customerId: 'c1',
      overdue: false,
      status: ['open', 'paid'],
      total: 12.5,
    })
  })

  it('gives the same input from a body as from the address or the server', async () => {
    const expected: { customerId: string; limit: number; status: 'open'[] } = {
      customerId: 'c1',
      limit: 20,
      status: ['open'],
    }

    const posted = await send(billing, `${REPORTS}/customers/c1/invoices`, {
      body: { limit: 20, status: ['open'] },
      method: 'POST',
    })
    const read = await send(billing, `${REPORTS}/customers/c1/invoices?limit=20&status=open`)

    expect(posted.body).toEqual(expected)
    expect(read.body).toEqual(expected)
    await expect(billing.reports.search(expected)).resolves.toEqual(expected)
  })

  it('leaves unreadable text to the schema, which names the field', async () => {
    const answer = await send(billing, `${REPORTS}/customers/c1/invoices?limit=beaucoup`)

    expect(answer).toMatchObject({ body: invalid('limit'), status: 400 })
  })

  it('names a field that is missing', async () => {
    const answer = await send(billing, `${REPORTS}/get-invoice`)

    expect(answer).toMatchObject({ body: invalid('invoiceId'), status: 400 })
  })

  it('refuses a field given twice', async () => {
    const invoices = `${REPORTS}/customers/c1/invoices`
    const answers = [
      await send(billing, `${invoices}?customerId=c2`),
      await send(billing, `${invoices}?limit=1&limit=2`),
      await send(billing, invoices, { body: { customerId: 'c2' }, method: 'POST' }),
    ]

    for (const answer of answers) {
      expect(answer).toMatchObject({ body: { code: 'INPUT_INVALID' }, status: 400 })
    }
    expect(ran).toEqual([])
  })

  it('takes a body that is a JSON object, or none at all', async () => {
    const invoices = `${REPORTS}/customers/c1/invoices`
    const post = (text: string) => send(billing, invoices, { method: 'POST', text })

    await expect(post('not json')).resolves.toMatchObject({ status: 400 })
    await expect(post('[1]')).resolves.toMatchObject({ status: 400 })
    await expect(post('null')).resolves.toMatchObject({ status: 400 })
    await expect(post('')).resolves.toMatchObject({ body: { customerId: 'c1' }, status: 200 })
  })

  it('reads a DELETE from its address', async () => {
    const answer = await send(billing, `${REPORTS}/invoices/inv_1?limit=3`, { method: 'DELETE' })

    expect(answer.body).toEqual({ invoiceId: 'inv_1', limit: 3 })
  })

  it('names the address after the function, and the method after its kind', async () => {
    await expect(send(billing, `${REPORTS}/get-invoice?invoiceId=inv_1`)).resolves.toMatchObject({
      body: { invoiceId: 'inv_1' },
      status: 200,
    })
    await expect(send(billing, `${REPORTS}/ping`, { method: 'POST' })).resolves.toMatchObject({
      body: null,
      status: 200,
    })
    await expect(send(billing, `${REPORTS}/ping`)).resolves.toMatchObject({ body: denied })
  })

  it('prefers a fixed piece to a variable one, and decodes the variable', async () => {
    await expect(send(billing, `${REPORTS}/invoices/overdue`)).resolves.toMatchObject({
      body: 'overdue',
    })
    await expect(send(billing, `${REPORTS}/invoices/inv%2F1`)).resolves.toMatchObject({
      body: { invoiceId: 'inv/1' },
    })
    await expect(send(billing, `${REPORTS}/invoices/%ZZ`)).resolves.toMatchObject({
      status: 400,
    })
  })

  it('finds nothing at an unknown address or for a function that is not opened', async () => {
    const paths = [
      `${REPORTS}/hidden`,
      `${REPORTS}/unknown`,
      `${REPORTS}/get-invoice/`,
      '/api/billing/nobody/get-invoice',
      '/elsewhere/reports/get-invoice',
    ]

    const answers = await Promise.all(paths.map((path) => send(billing, path)))

    for (const answer of answers) {
      expect(answer).toMatchObject({ body: denied, status: 404 })
    }
    expect(ran).toEqual([])
  })

  it('answers under another base path', async () => {
    const moved = createBilling({
      authorize: () => true,
      basePath: '/pay/',
      plugins: [reports()],
    })

    await expect(send(moved, '/pay/reports/invoices/overdue')).resolves.toMatchObject({
      status: 200,
    })
  })

  it('asks who is calling before looking for the function', async () => {
    const answers = await Promise.all(
      [null, { id: '', type: 'user' }].map((caller) =>
        send(billing, `${REPORTS}/unknown`, { caller }),
      ),
    )

    for (const answer of answers) {
      expect(answer).toMatchObject({ body: { code: 'UNAUTHENTICATED' }, status: 401 })
    }
  })

  it('takes a write only as JSON', async () => {
    const answer = await send(billing, `${REPORTS}/customers/c1/invoices`, {
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
      text: 'limit=1',
    })

    expect(answer).toMatchObject({ body: { code: 'CONTENT_TYPE_UNSUPPORTED' }, status: 415 })
    expect(ran).toEqual([])
  })

  it('refuses a browser coming from an unknown site', async () => {
    const trusting = createBilling({
      authorize: () => true,
      plugins: [reports()],
      trustedOrigins: ['https://admin.shop.test/'],
    })
    const from = (origin: string) =>
      send(trusting, `${REPORTS}/invoices/overdue`, { headers: { origin } })

    await expect(from(HOST)).resolves.toMatchObject({ status: 200 })
    await expect(from('https://admin.shop.test')).resolves.toMatchObject({ status: 200 })
    const refused = await Promise.all(['https://evil.test', 'null'].map(from))
    for (const answer of refused) {
      expect(answer).toMatchObject({ body: { code: 'ORIGIN_REFUSED' }, status: 403 })
    }
  })

  it('says its answers are JSON that must not be kept', async () => {
    const { headers } = await send(billing, `${REPORTS}/invoices/overdue`)

    expect(headers.get('content-type')).toBe('application/json')
    expect(headers.get('cache-control')).toBe('no-store')
  })

  it('answers once mounted in Hono behind a middleware', async () => {
    const app = new Hono<{ Variables: { caller: Ref | null } }>()
    app.use('/api/billing/*', async (c, next) => {
      const id = c.req.header('authorization')
      c.set('caller', id ? { id, type: 'user' } : null)
      await next()
    })
    app.all('/api/billing/*', (c) => billing.$handler(c.req.raw, { caller: c.get('caller') }))

    const known = await app.request(`${REPORTS}/customers/c1/invoices`, {
      body: JSON.stringify({ limit: 2 }),
      headers: { authorization: 'awa', 'content-type': 'application/json' },
      method: 'POST',
    })
    const unknown = await app.request(`${REPORTS}/invoices/overdue`)

    expect(await known.json()).toEqual({ customerId: 'c1', limit: 2 })
    expect(unknown.status).toBe(401)
  })
})

describe('answering a failure over HTTP', () => {
  const billing = createBilling({
    authorize: () => true,
    plugins: [faulty(), relaying()],
  })
  const call = (path: string) => send(billing, `/api/billing/${path}`, { method: 'POST' })

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('hands over what a plugin refuses, with its code', async () => {
    await expect(call('faulty/refuse')).resolves.toMatchObject({
      body: { code: 'INVOICE_ALREADY_PAID', message: 'La facture est déjà payée.' },
      status: 422,
    })
    await expect(billing.faulty.refuse({})).rejects.toBeInstanceOf(BillingError)
  })

  it('keeps the detail of a breakdown in the logs', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const paths = ['faulty/boom', 'faulty/broken', 'relay/forward']
    const answers = await Promise.all(paths.map(call))

    for (const answer of answers) {
      expect(answer.status).toBe(500)
      expect(answer.body).toEqual({
        code: 'INTERNAL_ERROR',
        message: 'INTERNAL_ERROR: the request could not be handled',
      })
    }
    expect(logged).toHaveBeenCalledTimes(3)
  })
})

const EMPTY = `delete from shop_invoices; delete from billing_events; delete from billing_event_cursors;
  delete from billing_event_failures; update billing_event_counters set value = 0;`

describe.each(databases)('HTTP calls on invoices with $name', ({ open }) => {
  let database: TestDatabase

  beforeAll(async () => {
    database = await open()
  }, 30_000)
  beforeEach(async () => {
    await database.exec(EMPTY)
    vi.restoreAllMocks()
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })
  afterAll(async () => {
    await database.close()
  })

  const server = (looked: string[] = []) =>
    createBilling({ authorize, database: database.adapter, plugins: [invoicing(looked)] })

  const at = (id: string) => `/api/billing/invoicing/invoices/${id}`

  test('lets Awa read her invoice and hides it from Bruno', async () => {
    const billing = server()
    const { id } = await billing.invoicing.create({ recipientId: 'awa' })

    await expect(send(billing, at(id))).resolves.toMatchObject({
      body: { id, status: 'open' },
      status: 200,
    })
    const stranger = await send(billing, at(id), { caller: bruno })
    const missing = await send(billing, at('inv-999'), { caller: bruno })
    expect(stranger).toMatchObject({ body: denied, status: 404 })
    expect(missing.body).toEqual(stranger.body)
  })

  test('reads nothing when nobody is calling', async () => {
    const looked: string[] = []
    const billing = server(looked)

    await expect(send(billing, at('inv-1'), { caller: null })).resolves.toMatchObject({
      status: 401,
    })
    expect(looked).toEqual([])
  })

  test('writes in the name of the caller, and says why it refuses', async () => {
    const billing = server()
    const { id } = await billing.invoicing.create({ recipientId: 'awa' })
    const cancel = (caller: Ref) => send(billing, at(id), { caller, method: 'DELETE' })

    await expect(cancel(bruno)).resolves.toMatchObject({ status: 404 })
    await expect(cancel(awa)).resolves.toMatchObject({
      body: { id, status: 'voided' },
      status: 200,
    })
    await expect(cancel(claire)).resolves.toMatchObject({
      body: { code: 'INVOICE_ALREADY_CANCELLED' },
      status: 422,
    })
    await expect(database.rows('billing_events')).resolves.toMatchObject([
      { auth_id: 'awa', auth_type: 'user' },
    ])
  })
})

/** Un plugin d'une seule requête, ouverte comme `http` le dit. */
const opened = (input: StandardSchema<unknown, unknown>, http: HttpRoute, ruled = true) => {
  const api = contract('sample', 1)
  const run = api.query('run', { input, output: z.unknown() })
  const access = ruled ? { action: 'sample.run', concerns: () => [] } : undefined
  return definePlugin(api.define([run]), {
    queries: { run: { access, handler: () => null, http } },
  })
}

describe('refusing to start', () => {
  const start = (plugin: ReturnType<typeof opened>) => createBilling({ plugins: [plugin] })
  const refusal = (code: string) => expect.objectContaining({ code, constructor: CompositionError })
  const id = z.object({ id: z.string() })
  const nested = z.object({ filter: z.object({ id: z.string() }) })

  it('a function opened without an access rule', () => {
    expect(() => start(opened(id, true, false))).toThrow(refusal('HTTP_ACCESS_MISSING'))
  })

  it.each<[string, StandardSchema<unknown, unknown>, HttpRoute]>([
    ['a path naming a field the input lacks', id, { path: 'items/:itemId' }],
    ['an input that is not an object', z.string(), true],
    ['an object field in an address', nested, true],
    ['a list of objects in an address', z.object({ ids: z.array(id) }), true],
  ])('%s', (_case, input, http) => {
    expect(() => start(opened(input, http))).toThrow(refusal('HTTP_INPUT_INVALID'))
  })

  it('accepts an object field in a body', () => {
    expect(() => start(opened(nested, { method: 'POST' }))).not.toThrow()
  })

  it.each(['', 'a//b', 'a/:', 'a b', ':id/:id'])('an unreadable path %j', (path) => {
    expect(() => start(opened(id, { path }))).toThrow(refusal('HTTP_ROUTE_INVALID'))
  })

  it('two functions at the same address', () => {
    const api = contract('twins', 1)
    const one = api.query('one', { input: id, output: z.unknown() })
    const two = api.query('two', { input: z.object({ key: z.string() }), output: z.unknown() })
    const access = { action: 'twins.read', concerns: () => [] }
    const plugin = definePlugin(api.define([one, two]), {
      queries: {
        one: { access, handler: () => null, http: { path: 'items/:id' } },
        two: { access, handler: () => null, http: { path: 'items/:key' } },
      },
    })

    expect(() => createBilling({ plugins: [plugin] })).toThrow(refusal('HTTP_ADDRESS_CONFLICT'))
  })

  it('a trusted origin that is not one', () => {
    expect(() => createBilling({ plugins: [], trustedOrigins: ['shop'] })).toThrow(
      refusal('TRUSTED_ORIGIN_INVALID'),
    )
  })
})
