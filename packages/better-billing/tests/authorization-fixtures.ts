import type { AccessRequest, CloudEvent, Context } from '../src/core/index.js'
import { contract, definePlugin, field, on } from '../src/core/index.js'
import { schema, text } from './fixtures.js'

export const awa = { id: 'awa', type: 'user' }
export const bruno = { id: 'bruno', type: 'user' }
export const claire = { id: 'claire', type: 'user' }

/** Claire fait tout ; un client lit ses factures. */
export const policy = ({ action, caller, input, resource }: AccessRequest) => {
  if (caller.id === 'claire') {
    return true
  }
  if (action !== 'invoicing.read') {
    return false
  }
  const asked = (input as { recipientId?: string } | undefined)?.recipientId
  return (asked ?? (resource as { recipientId?: string } | undefined)?.recipientId) === caller.id
}

export interface Filter {
  readonly recipientId?: string
}

const filter = schema((value): value is Filter => typeof value === 'object' && value !== null)
const count = schema((value): value is number => typeof value === 'number')
const voided = schema(
  (value): value is { invoiceId: string } =>
    typeof value === 'object' && value !== null && 'invoiceId' in value,
)

const invoicingApi = contract('invoicing', 1)

export const invoicesTable = invoicingApi.table('shop_invoices', {
  id: field.id(),
  recipientId: field.string(),
  status: field.enum(['open', 'voided']),
})

export const InvoiceVoided = invoicingApi.event('InvoiceVoided', {
  data: voided,
  type: 'shop.invoice.voided',
  version: 1,
})

const create = invoicingApi.command('create', { input: text, output: text })
const get = invoicingApi.query('get', { input: text, output: text })
const list = invoicingApi.query('list', { input: filter, output: count })
export const voidInvoice = invoicingApi.command('void', { input: text, output: text })
/** Aucune règle d'accès : réservée à l'application. */
const purge = invoicingApi.command('purge', { input: text, output: text })

/** `looked` retient les factures dont on a demandé à qui elles sont. */
export const invoicing = (looked: string[] = []) =>
  definePlugin(invoicingApi.define([create, get, list, voidInvoice, purge, InvoiceVoided]), {
    commands: {
      create: {
        access: { action: 'invoicing.create' },
        handler: async (ctx, recipientId) => {
          const invoice = await ctx.transaction((tx) =>
            tx.create(invoicesTable, { recipientId, status: 'open' }),
          )
          return invoice.id
        },
      },
      purge: { handler: (_ctx, value) => value },
      void: {
        access: {
          action: 'invoicing.void',
          resource: async (ctx, id) => await ctx.db.find(invoicesTable, { id }),
        },
        handler: async (ctx, id) => {
          await ctx.transaction(async (tx) => {
            await tx.updateMany(invoicesTable, { set: { status: 'voided' }, where: { id } })
            await tx.publish(InvoiceVoided, { invoiceId: id }, { subject: `invoice/${id}` })
          })
          return id
        },
      },
    },
    queries: {
      get: {
        access: {
          action: 'invoicing.read',
          resource: async (ctx, id) => {
            looked.push(id)
            return await ctx.db.find(invoicesTable, { id })
          },
        },
        handler: async (ctx, id) => {
          const invoice = await ctx.db.find(invoicesTable, { id })
          return invoice?.status ?? 'unknown'
        },
      },
      list: {
        access: {
          action: 'invoicing.read',
        },
        handler: async (ctx, { recipientId }) =>
          await ctx.db.count(invoicesTable, recipientId === undefined ? {} : { recipientId }),
      },
    },
    tables: [invoicesTable],
  })

const officeApi = contract('office', 1)
const cancel = officeApi.command('cancel', { input: text, output: text })

/** Appelle l'annulation d'un autre plugin ; sa propre règle ne regarde personne. */
export const office = () =>
  definePlugin(officeApi.define([cancel]), {
    commands: {
      cancel: {
        access: { action: 'office.cancel' },
        handler: async (ctx: Context<typeof voidInvoice>, id) => await ctx.use(voidInvoice)(id),
      },
    },
    requires: [voidInvoice],
  })

const archiveApi = contract('archive', 1)

export const InvoiceArchived = archiveApi.event('InvoiceArchived', {
  data: voided,
  type: 'shop.invoice.archived',
  version: 1,
})

/** Réagit à l'annulation : personne ne l'appelle. */
export const archive = (heard: CloudEvent[] = []) =>
  definePlugin(archiveApi.define([InvoiceArchived]), {
    on: [
      on(InvoiceVoided, async (ctx, event) => {
        heard.push(event)
        const { data } = event
        await ctx.transaction(async (tx) => {
          await tx.publish(InvoiceArchived, data)
        })
      }),
    ],
  })
