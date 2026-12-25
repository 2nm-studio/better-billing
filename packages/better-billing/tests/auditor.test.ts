import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { BillingError, contract, definePlugin, field } from '../src/core/index.js'
import type { AuditorOptions } from '../src/plugins/auditor/index.js'
import { auditor } from '../src/plugins/auditor/index.js'
import {
  archive,
  authorize,
  awa,
  bruno,
  claire,
  invoicing,
  office,
} from './authorization-fixtures.js'
import { text } from './fixtures.js'
import type { Kit } from './kit/index.js'
import { testBilling } from './kit/index.js'

const tillApi = contract('till', 1)
const tills = tillApi.table('till_lines', { id: field.id(), note: field.string() })
const sale = z.object({ sale: z.string() })
const charge = tillApi.command('charge', { effect: 'money', input: sale, output: text })
const twice = tillApi.command('twice', { input: text, output: text })
const together = tillApi.command('together', { atomic: true, input: text, output: text })
const broken = tillApi.command('broken', { input: text, output: text })

/** Ce que les plugins partagés n'ont pas : argent, cible, tâche, échec, plusieurs transactions. */
const till = () =>
  definePlugin(tillApi.define([charge, twice, together, broken]), {
    commands: {
      broken: {
        handler: async (ctx, note) =>
          await ctx.transaction(async (tx) => {
            await tx.create(tills, { note })
            throw new BillingError('TILL_JAMMED', 'jammed')
          }),
      },
      charge: {
        access: { action: 'till.charge', concerns: () => [] },
        handler: async (ctx, { sale: note }) => {
          await ctx.transaction((tx) => tx.create(tills, { note }))
          return note
        },
        http: true,
        target: (input) => ({ id: input.sale, type: 'sale' }),
      },
      together: {
        handler: async (ctx, note) => {
          await ctx.transaction((tx) => tx.create(tills, { note }))
          await ctx.transaction((tx) => tx.create(tills, { note }))
          return note
        },
      },
      twice: {
        handler: async (ctx, note) => {
          await ctx.transaction((tx) => tx.create(tills, { note }))
          await ctx.transaction((tx) => tx.create(tills, { note }))
          return note
        },
      },
    },
    tables: [tills],
    tasks: {
      sweep: {
        cron: '0 * * * *',
        handler: async (ctx) => {
          await ctx.transaction((tx) => tx.create(tills, { note: 'sweep' }))
        },
      },
    },
  })

const guard = contract('guard', 1)

/** Un hook qui échoue : avant la validation, puis après l'action. */
const failing = (when: 'after' | 'beforeCommit') =>
  definePlugin(guard.define([]), {
    hooks: {
      [when]: () => {
        throw new Error('hook failed')
      },
    },
  })

let kit: Kit<unknown> | undefined

afterEach(async () => {
  await kit?.close()
  kit = undefined
  vi.restoreAllMocks()
})

const start = async (options: AuditorOptions = {}) => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  const started = await testBilling({
    authorize,
    plugins: [invoicing(), office(), archive(), till(), auditor(options)],
  })
  kit = started
  const { billing } = started
  const entries = async (operation?: string) =>
    await billing.auditor.list(operation ? { operation } : {})
  return { billing, entries }
}

describe('auditor', () => {
  it('records who did what, on which object, with which result', async () => {
    const { billing, entries } = await start()
    const id = await billing.invoicing.create('awa')
    await billing.$as(claire).invoicing.void(id)

    await expect(entries('invoicing.void')).resolves.toMatchObject([
      {
        actorId: 'claire',
        actorType: 'user',
        effect: 'write',
        errorCode: null,
        kind: 'command',
        operation: 'invoicing.void',
        origin: 'caller',
        outcome: 'done',
        targetId: id,
        targetType: 'invoice',
      },
    ])
    await expect(entries('invoicing.create')).resolves.toMatchObject([
      { actorId: null, origin: 'application', outcome: 'done', targetId: null },
    ])
  })

  it('takes the declared target and effect', async () => {
    const { billing, entries } = await start()
    await billing.till.charge({ sale: 'sale-1' })

    await expect(entries('till.charge')).resolves.toMatchObject([
      { effect: 'money', targetId: 'sale-1', targetType: 'sale' },
    ])
  })

  it('records a refusal with its reason, even of a read', async () => {
    const { billing, entries } = await start()
    const id = await billing.invoicing.create('awa')
    await expect(billing.$as(bruno).invoicing.get(id)).rejects.toThrow('ACCESS_DENIED')

    await expect(entries('invoicing.get')).resolves.toMatchObject([
      { actorId: 'bruno', errorCode: 'refused', kind: 'query', outcome: 'refused' },
    ])
  })

  it('keeps the declared target of a refused action', async () => {
    const { billing, entries } = await start()
    await expect(billing.$as(bruno).till.charge({ sale: 'sale-1' })).rejects.toThrow(
      'ACCESS_DENIED',
    )

    await expect(entries('till.charge')).resolves.toMatchObject([
      { outcome: 'refused', targetId: 'sale-1', targetType: 'sale' },
    ])
  })

  it('leaves reads out unless asked', async () => {
    const quiet = await start()
    const id = await quiet.billing.invoicing.create('awa')
    await quiet.billing.$as(awa).invoicing.get(id)
    await expect(quiet.entries('invoicing.get')).resolves.toEqual([])
    await kit?.close()

    const loud = await start({ reads: true })
    const other = await loud.billing.invoicing.create('awa')
    await loud.billing.$as(awa).invoicing.get(other)
    await expect(loud.entries('invoicing.get')).resolves.toMatchObject([
      { effect: 'read', outcome: 'done' },
    ])
  })

  it('ignores an exact action and a whole namespace', async () => {
    const { billing, entries } = await start({ ignore: ['invoicing.*', 'till.charge'] })
    await billing.invoicing.create('awa')
    await billing.till.charge({ sale: 'sale-1' })
    await billing.till.twice('note')

    const operations = (await entries()).map(({ operation }) => operation)
    expect(new Set(operations)).toEqual(new Set(['till.twice']))
  })

  it('keeps only the failure of a command that was rolled back', async () => {
    const { billing, entries } = await start()
    await expect(billing.till.broken('note')).rejects.toThrow('jammed')

    await expect(entries('till.broken')).resolves.toMatchObject([
      { errorCode: 'TILL_JAMMED', outcome: 'failed' },
    ])
  })

  it('writes one entry per transaction, sharing the action', async () => {
    const { billing, entries } = await start()
    await billing.till.twice('note')
    await billing.till.together('note')

    const twiceEntries = await entries('till.twice')
    expect(twiceEntries).toHaveLength(2)
    expect(new Set(twiceEntries.map(({ actionId }) => actionId)).size).toBe(1)
    await expect(entries('till.together')).resolves.toHaveLength(1)
  })

  it('links a call between plugins to the request that made it', async () => {
    const { billing, entries } = await start()
    const id = await billing.invoicing.create('awa')
    await billing.$as(claire).office.cancel(id)

    const [asked] = await entries('office.cancel')
    const [called] = await entries('invoicing.void')
    expect(called).toMatchObject({ actionId: asked?.actionId, actorId: 'claire', origin: 'plugin' })
  })

  it('names the author of the event in the entry of its listener', async () => {
    const { billing, entries } = await start()
    const id = await billing.invoicing.create('awa')
    await billing.$as(claire).invoicing.void(id)

    await expect(entries('archive.on.InvoiceVoided')).resolves.toMatchObject([
      { actorId: 'claire', kind: 'listener', origin: 'event', outcome: 'done' },
    ])
    const events = await kit?.events()
    expect(events?.map(({ type }) => type)).toContain('shop.invoice.archived.v1')
  })

  it('records a scheduled task', async () => {
    const { billing, entries } = await start()
    await billing.$runTask('till.sweep')

    await expect(entries('till.sweep')).resolves.toMatchObject([
      { actorId: null, kind: 'task', origin: 'task', outcome: 'done' },
    ])
  })

  it('keeps what the application adds to a call', async () => {
    const { billing, entries } = await start()
    await billing.$as(claire, { metadata: { requestId: 'r-1' } }).till.charge({ sale: 'sale-1' })
    const request = new Request('http://localhost/api/billing/till/charge', {
      body: JSON.stringify({ sale: 'sale-2' }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    })
    const response = await billing.$handler(request, { caller: claire, metadata: { ip: '::1' } })

    expect(response.status).toBe(200)
    const kept = (await entries('till.charge')).map(({ metadata }) => metadata)
    expect(kept).toEqual(expect.arrayContaining([{ requestId: 'r-1' }, { ip: '::1' }]))
  })

  it('reads one entry back', async () => {
    const { billing, entries } = await start()
    await billing.till.charge({ sale: 'sale-1' })
    const [entry] = await entries('till.charge')

    await expect(billing.auditor.get({ id: entry?.id ?? '' })).resolves.toEqual(entry)
  })
})

describe('hooks', () => {
  const composed = async (when: 'after' | 'beforeCommit') => {
    const started = await testBilling({ plugins: [till(), failing(when), auditor()] })
    kit = started
    return started.billing
  }

  it('cancels the action when beforeCommit fails', async () => {
    const billing = await composed('beforeCommit')

    await expect(billing.till.charge({ sale: 'sale-1' })).rejects.toThrow('hook failed')
    await expect(billing.auditor.list({ operation: 'till.charge' })).resolves.toMatchObject([
      { outcome: 'failed' },
    ])
  })

  it('leaves the action done when after fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const billing = await composed('after')

    await expect(billing.till.charge({ sale: 'sale-1' })).resolves.toBe('sale-1')
    await expect(billing.auditor.list({ operation: 'till.charge' })).resolves.toMatchObject([
      { outcome: 'done' },
    ])
  })
})
