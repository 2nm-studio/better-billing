import { z } from 'zod'
import type { Authorize, Context, QueryContext } from '../src/core/index.js'
import { BillingError, contract, definePlugin, field } from '../src/core/index.js'

export const awa = { id: 'awa', type: 'user' }
export const bruno = { id: 'bruno', type: 'user' }
export const claire = { id: 'claire', type: 'user' }

/** Claire fait tout ; un client agit sur ses propres factures. */
export const authorize: Authorize = ({ caller, concerned }) =>
  caller.id === 'claire' ||
  concerned.some(({ as, ref }) => as === 'recipient' && ref.id === caller.id)

const anyone = { action: 'reports.read', concerns: () => [] }

const reportsApi = contract('reports', 1)

const filter = z.object({
  customerId: z.string(),
  limit: z.number().int().optional(),
  overdue: z.boolean().optional(),
  status: z.array(z.enum(['open', 'paid'])).optional(),
  total: z.number().nullable().optional(),
})
const invoiceRef = z.object({ invoiceId: z.string() })
const nothing = z.object({})

const search = reportsApi.query('search', { input: filter, output: z.unknown() })
const submit = reportsApi.command('submit', { input: filter, output: z.unknown() })
const remove = reportsApi.command('remove', {
  input: z.object({ invoiceId: z.string(), limit: z.number().optional() }),
  output: z.unknown(),
})
const getInvoice = reportsApi.query('getInvoice', { input: invoiceRef, output: z.unknown() })
const byId = reportsApi.query('byId', { input: invoiceRef, output: z.unknown() })
const overdue = reportsApi.query('overdue', { input: nothing, output: z.unknown() })
const hidden = reportsApi.query('hidden', { input: nothing, output: z.unknown() })
const ping = reportsApi.command('ping', { input: nothing, output: z.unknown() })

const everything = [search, submit, remove, getInvoice, byId, overdue, hidden, ping] as const

/** Chaque fonction rend son entrée : ce que la bibliothèque a composé. */
export const reports = (ran: unknown[] = []) => {
  const echo = <T>(_ctx: unknown, input: T): T => {
    ran.push(input)
    return input
  }
  return definePlugin(reportsApi.define([...everything]), {
    commands: {
      ping: { access: anyone, handler: () => undefined, http: true },
      remove: {
        access: anyone,
        handler: echo,
        http: { method: 'DELETE', path: 'invoices/:invoiceId' },
      },
      submit: {
        access: anyone,
        handler: echo,
        http: { path: 'customers/:customerId/invoices' },
      },
    },
    queries: {
      byId: { access: anyone, handler: echo, http: { path: 'invoices/:invoiceId' } },
      getInvoice: { access: anyone, handler: echo, http: true },
      hidden: { access: anyone, handler: echo },
      overdue: { access: anyone, handler: () => 'overdue', http: { path: 'invoices/overdue' } },
      search: {
        access: anyone,
        handler: echo,
        http: { path: 'customers/:customerId/invoices' },
      },
    },
  })
}

const faultyApi = contract('faulty', 1)

const strict = faultyApi.query('strict', {
  input: z.object({ name: z.string().min(1) }),
  output: z.string(),
})
const boom = faultyApi.command('boom', { input: nothing, output: z.string() })
const refuse = faultyApi.command('refuse', { input: nothing, output: z.string() })
const broken = faultyApi.command('broken', { input: nothing, output: z.string().min(10) })

export const faulty = () =>
  definePlugin(faultyApi.define([strict, boom, refuse, broken]), {
    commands: {
      boom: {
        access: anyone,
        handler: () => {
          throw new Error('secret detail')
        },
        http: true,
      },
      broken: { access: anyone, handler: () => 'short', http: true },
      refuse: {
        access: anyone,
        handler: () => {
          throw new BillingError('INVOICE_ALREADY_PAID', 'La facture est déjà payée.')
        },
        http: true,
      },
    },
    queries: { strict: { handler: (_ctx, { name }) => name } },
  })

const relayApi = contract('relay', 1)
const forward = relayApi.command('forward', { input: nothing, output: z.string() })

/** Passe à un autre plugin une entrée que son schéma refuse. */
export const relaying = () =>
  definePlugin(relayApi.define([forward]), {
    commands: {
      forward: {
        access: anyone,
        handler: async (ctx: Context<typeof strict>) => await ctx.use(strict)({ name: '' }),
        http: true,
      },
    },
    requires: [strict],
  })

const invoicingApi = contract('invoicing', 1)

const invoices = invoicingApi.table('shop_invoices', {
  id: field.id(),
  recipientId: field.string(),
  status: field.enum(['open', 'voided']),
})

const cancelled = invoicingApi.event('InvoiceCancelled', {
  data: invoiceRef,
  type: 'shop.invoice.cancelled',
  version: 1,
})

const invoice = z.object({ id: z.string(), status: z.string() })
const create = invoicingApi.command('create', {
  input: z.object({ recipientId: z.string() }),
  output: invoice,
})
const get = invoicingApi.query('get', { input: invoiceRef, output: invoice })
const cancel = invoicingApi.command('cancel', { input: invoiceRef, output: invoice })

/** `looked` retient les factures dont on a demandé à qui elles sont. */
export const invoicing = (looked: string[] = []) => {
  const owner = async (ctx: QueryContext, id: string) => {
    looked.push(id)
    const row = await ctx.db.find(invoices, { id })
    return row && [{ as: 'recipient', ref: { id: row.recipientId, type: 'user' } }]
  }
  return definePlugin(invoicingApi.define([create, get, cancel, cancelled]), {
    commands: {
      cancel: {
        access: {
          action: 'invoicing.cancel',
          concerns: (ctx, { invoiceId }) => owner(ctx, invoiceId),
        },
        handler: async (ctx, { invoiceId: id }) =>
          await ctx.transaction(async (tx) => {
            const changed = await tx.updateMany(invoices, {
              set: { status: 'voided' },
              where: { id, status: 'open' },
            })
            if (changed === 0) {
              throw new BillingError('INVOICE_ALREADY_CANCELLED', 'La facture est déjà annulée.')
            }
            await tx.publish(cancelled, { invoiceId: id }, { subject: `invoice/${id}` })
            return { id, status: 'voided' }
          }),
        http: { method: 'DELETE', path: 'invoices/:invoiceId' },
      },
      create: {
        access: {
          action: 'invoicing.create',
          concerns: (_ctx, { recipientId }) => [
            { as: 'recipient', ref: { id: recipientId, type: 'user' } },
          ],
        },
        handler: async (ctx, { recipientId }) =>
          await ctx.transaction(async (tx) => {
            const row = await tx.create(invoices, { recipientId, status: 'open' })
            return { id: row.id, status: row.status }
          }),
        http: true,
      },
    },
    queries: {
      get: {
        access: {
          action: 'invoicing.read',
          concerns: (ctx, { invoiceId }) => owner(ctx, invoiceId),
        },
        handler: async (ctx, { invoiceId: id }) => {
          const row = await ctx.db.find(invoices, { id })
          return { id, status: row?.status ?? 'unknown' }
        },
        http: { path: 'invoices/:invoiceId' },
      },
    },
    tables: [invoices],
  })
}
