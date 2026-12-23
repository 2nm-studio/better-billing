import { afterAll, beforeAll, beforeEach, describe, expect, it as test, vi } from 'vitest'
import type { Authorize, CloudEvent } from '../src/core/index.js'
import { AccessError, createBilling } from '../src/core/index.js'
import {
  archive,
  authorize,
  awa,
  bruno,
  claire,
  invoicing,
  office,
} from './authorization-fixtures.js'
import type { TestDatabase } from './database-fixtures.js'
import { databases } from './database-fixtures.js'

const EMPTY = `delete from shop_invoices; delete from billing_events; delete from billing_event_cursors;
  delete from billing_event_failures; update billing_event_counters set value = 0;`

const failureOf = async (call: Promise<unknown>): Promise<unknown> => {
  try {
    await call
  } catch (error) {
    return error
  }
  return 'no refusal'
}

const denied = { code: 'ACCESS_DENIED', message: 'ACCESS_DENIED: not found' }

describe.each(databases)('authorizing calls with $name', ({ open }) => {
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

  const server = (decide: Authorize | undefined = authorize, looked: string[] = []) =>
    createBilling({
      authorize: decide,
      database: database.adapter,
      plugins: [invoicing(looked), office(), archive()],
    })

  const events = async () => {
    const rows = await database.rows('billing_events')
    return rows.sort((a, b) => Number(a.position) - Number(b.position))
  }

  test('lets a recipient read their invoice', async () => {
    const billing = server()
    const id = await billing.invoicing.create('awa')

    await expect(billing.$as(awa).invoicing.get(id)).resolves.toBe('open')
  })

  test('answers the same to a stranger and to a number that does not exist', async () => {
    const billing = server()
    const id = await billing.invoicing.create('awa')

    const stranger = await failureOf(billing.$as(bruno).invoicing.get(id))
    const missing = await failureOf(billing.$as(bruno).invoicing.get('inv-999'))

    expect(stranger).toBeInstanceOf(AccessError)
    expect(stranger).toMatchObject(denied)
    expect(missing).toMatchObject(denied)
    expect(stranger).not.toHaveProperty('reason')
    expect(vi.mocked(console.warn).mock.calls.map(([, detail]) => detail)).toMatchObject([
      { operation: 'invoicing.get', reason: 'refused' },
      { operation: 'invoicing.get', reason: 'not-found' },
    ])
  })

  test('does not ask the application about an object that does not exist', async () => {
    const decide = vi.fn<Authorize>(() => true)
    const billing = server(decide)

    await expect(billing.$as(claire).invoicing.get('inv-999')).rejects.toMatchObject(denied)
    expect(decide).not.toHaveBeenCalled()
  })

  test('writes nothing when the call is refused', async () => {
    const billing = server()
    const id = await billing.invoicing.create('awa')

    await expect(billing.$as(awa).invoicing.void(id)).rejects.toMatchObject(denied)
    await expect(billing.$as(awa).invoicing.create('awa')).rejects.toMatchObject(denied)

    await expect(billing.invoicing.list({})).resolves.toBe(1)
    await expect(billing.invoicing.get(id)).resolves.toBe('open')
    await expect(events()).resolves.toHaveLength(0)
  })

  test('closes an operation without a rule to every caller', async () => {
    const billing = server()

    await expect(billing.$as(claire).invoicing.purge('all')).rejects.toMatchObject(denied)
    await expect(billing.invoicing.purge('all')).resolves.toBe('all')
  })

  test('closes everything when the application gave no authorize', async () => {
    const billing = createBilling({ database: database.adapter, plugins: [invoicing()] })
    const id = await billing.invoicing.create('awa')

    await expect(billing.$as(claire).invoicing.get(id)).rejects.toMatchObject(denied)
    await expect(billing.invoicing.get(id)).resolves.toBe('open')
  })

  test.each([
    ['null', null],
    ['undefined', undefined],
    ['empty identifier', { id: '', type: 'user' }],
    ['empty kind', { id: 'awa', type: '' }],
  ])('refuses a %s caller before reading anything', async (_name, caller) => {
    const looked: string[] = []
    const billing = server(() => true, looked)

    await expect(billing.$as(caller).invoicing.get('inv-12')).rejects.toMatchObject(denied)
    expect(looked).toStrictEqual([])
  })

  test('shows a list only to the one it is filtered on', async () => {
    const billing = server()
    await billing.invoicing.create('awa')
    await billing.invoicing.create('bruno')

    await expect(billing.$as(awa).invoicing.list({ recipientId: 'awa' })).resolves.toBe(1)
    await expect(billing.$as(awa).invoicing.list({ recipientId: 'bruno' })).rejects.toMatchObject(
      denied,
    )
    await expect(billing.$as(awa).invoicing.list({})).rejects.toMatchObject(denied)
    await expect(billing.$as(claire).invoicing.list({})).resolves.toBe(2)
  })

  test('lets an error of the decision reach the caller as it is', async () => {
    const billing = server(() => Promise.reject(new Error('directory down')))
    const id = await billing.invoicing.create('awa')

    await expect(billing.$as(claire).invoicing.void(id)).rejects.toThrow('directory down')
    await expect(billing.invoicing.get(id)).resolves.toBe('open')
  })

  test('records who did it with the event', async () => {
    const billing = server()
    const id = await billing.invoicing.create('awa')

    await billing.$as(claire).invoicing.void(id)

    const [voided, archived] = await events()
    expect(voided).toMatchObject({ auth_id: 'claire', auth_type: 'user' })
    // Un écouteur n'a pas d'auteur : sa cause mène à celui qui a agi.
    expect(archived).toMatchObject({ auth_id: null, auth_type: null, causation_id: voided?.id })
  })

  test('gives the author to the listeners', async () => {
    const heard: CloudEvent[] = []
    const billing = createBilling({
      authorize,
      database: database.adapter,
      plugins: [invoicing(), archive(heard)],
    })
    const id = await billing.invoicing.create('awa')

    await billing.$as(claire).invoicing.void(id)

    expect(heard).toMatchObject([{ authid: 'claire', authtype: 'user' }])
  })

  test('records no author for a call of the application itself', async () => {
    const decide = vi.fn<Authorize>(() => false)
    const billing = server(decide)
    const id = await billing.invoicing.create('awa')

    await billing.office.cancel(id)

    await expect(events()).resolves.toMatchObject([
      { auth_id: null, auth_type: null },
      { auth_id: null, auth_type: null },
    ])
    expect(decide).not.toHaveBeenCalled()
  })

  test('checks the call at the entry only, and keeps its author across plugins', async () => {
    const decide = vi.fn<Authorize>(({ action }) => action === 'office.cancel')
    const billing = server(decide)
    const id = await billing.invoicing.create('awa')

    await billing.$as(bruno).office.cancel(id)

    expect(decide).toHaveBeenCalledTimes(1)
    await expect(events()).resolves.toMatchObject([
      { auth_id: 'bruno', auth_type: 'user' },
      { auth_id: null },
    ])
  })
})
