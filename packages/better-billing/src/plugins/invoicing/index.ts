/** `invoicing` : ce qui est dû. */
import { definePlugin } from '../../core/index.js'
import { invoicesTable, invoicingContract } from './contract/index.js'
import { invoicingTables } from './contract/tables.js'
import type { InvoicingOptions } from './internal/settings.js'
import { checkOptions } from './internal/settings.js'
import { load } from './internal/store.js'
import {
  concernedBy,
  createDraft,
  discardDraft,
  issue,
  updateDraft,
} from './internal/use-cases/invoice.js'
import { summaryOf, viewOf } from './internal/view.js'

export type {
  DefaultTaxes,
  DocumentType,
  InvoicingOptions,
  Numbering,
  NumberingContext,
  Party,
  PartyDetails,
  Setting,
  TaxContext,
  Taxes,
} from './internal/settings.js'

interface Recipients {
  readonly recipient: { readonly ref: { readonly id: string; readonly type: string } }
}

const asked = ({ recipient }: Recipients) => [{ as: 'recipient', ref: recipient.ref }]

export const invoicing = (options: InvoicingOptions = {}) => {
  checkOptions(options)
  return definePlugin(invoicingContract, {
    commands: {
      createDraft: {
        access: { action: 'invoicing.createDraft', concerns: (_ctx, input) => asked(input) },
        handler: async (ctx, input) => await createDraft(options, ctx, input),
      },
      discardDraft: {
        access: {
          action: 'invoicing.discardDraft',
          concerns: async (ctx, { invoiceId }) => await concernedBy(ctx, invoiceId),
        },
        handler: async (ctx, input) => await discardDraft(ctx, input),
      },
      issue: {
        access: {
          action: 'invoicing.issue',
          concerns: async (ctx, input) =>
            'invoiceId' in input ? await concernedBy(ctx, input.invoiceId) : asked(input),
        },
        handler: async (ctx, input) => await issue(options, ctx, input),
      },
      updateDraft: {
        access: {
          action: 'invoicing.updateDraft',
          concerns: async (ctx, { invoiceId }) => await concernedBy(ctx, invoiceId),
        },
        handler: async (ctx, input) => await updateDraft(options, ctx, input),
      },
    },
    queries: {
      get: {
        access: {
          action: 'invoicing.get',
          concerns: async (ctx, { invoiceId }) => await concernedBy(ctx, invoiceId),
        },
        handler: async (ctx, { invoiceId }) => viewOf(await load(ctx.db, invoiceId)),
      },
      list: {
        access: {
          action: 'invoicing.list',
          concerns: (_ctx, { recipient }) =>
            recipient ? [{ as: 'recipient', ref: recipient }] : [],
        },
        handler: async (ctx, { limit, offset, recipient, status }) => {
          const rows = await ctx.db.list(invoicesTable, {
            limit,
            offset: offset ?? 0,
            sortBy: { direction: 'desc', field: 'createdAt' },
            where: {
              ...(recipient ? { recipient } : {}),
              ...(status ? { status } : {}),
            },
          })
          return rows.map(summaryOf)
        },
      },
    },
    tables: invoicingTables,
  })
}
