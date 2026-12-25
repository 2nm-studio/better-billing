/** `invoicing` : ce qui est dû. */
import type { Context, EventDefinition, Operation } from '../../core/index.js'
import { definePlugin, on } from '../../core/index.js'
import { sendNotification } from '../notifications/contract/index.js'
import { getPayment, PaymentSucceeded } from '../payments/contract/index.js'
import type { DocumentKind } from './contract/documents.js'
import {
  DocumentProduced,
  InvoiceIssued,
  InvoiceReplaced,
  InvoiceSettled,
  InvoiceVoided,
  invoicesTable,
  invoicingContract,
  QuoteIssued,
  quotesTable,
  ReceiptIssued,
} from './contract/index.js'
import { invoicingTables, settlementsTable } from './contract/tables.js'
import { deliverInvoice, deliverReceipt, produces } from './internal/delivery.js'
import type { InvoicingOptions } from './internal/settings.js'
import { checkOptions } from './internal/settings.js'
import { load } from './internal/store.js'
import { issueAdjustment } from './internal/use-cases/adjustment.js'
import { getDocument, produceDocument, producePending } from './internal/use-cases/document.js'
import {
  concernedBy,
  createDraft,
  discardDraft,
  issue,
  replace,
  updateDraft,
  voidInvoice,
} from './internal/use-cases/invoice.js'
import {
  cancelQuote,
  convertQuote,
  createQuoteDraft,
  discardQuote,
  issueQuote,
  quoteSummaryOf,
  quoteView,
  updateQuoteDraft,
} from './internal/use-cases/quote.js'
import {
  listSettlements,
  paymentSucceeded,
  recordAdvance,
  recordPayment,
  settlementOfPayment,
} from './internal/use-cases/settlement.js'
import { summaryOf, viewOf } from './internal/view.js'

export type {
  DocumentColors,
  DocumentData,
  DocumentKind,
  DocumentRenderer,
  DocumentState,
  DocumentStorage,
  Logo,
  Signatory,
  Template,
  TemplateFormat,
} from './contract/documents.js'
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

/** Qui peut lire le document d'une facture, d'un devis ou d'un reçu. */
const concernedByDocument = async (
  ctx: Parameters<typeof concernedBy>[0],
  type: DocumentKind,
  id: string,
) => {
  if (type === 'invoice') {
    return await concernedBy(ctx, id)
  }
  if (type === 'quote') {
    const quote = await ctx.db.find(quotesTable, { id })
    return quote
      ? [
          { as: 'recipient', ref: quote.recipient },
          { as: 'issuer', ref: quote.issuer },
        ]
      : null
  }
  const receipt = await ctx.db.find(settlementsTable, { id })
  return receipt ? [{ as: 'recipient', ref: receipt.recipient }] : null
}

type Dependency = EventDefinition | Operation

const build = <const Required extends readonly Dependency[]>(
  options: InvoicingOptions,
  requires: Required,
) => {
  checkOptions(options)
  const onInvoice = (action: string) => ({
    action,
    concerns: async (ctx: Parameters<typeof concernedBy>[0], input: { invoiceId: string }) =>
      await concernedBy(ctx, input.invoiceId),
  })
  const onQuote = (action: string) => ({
    action,
    concerns: async (ctx: Parameters<typeof concernedBy>[0], input: { quoteId: string }) => {
      const row = await ctx.db.find(quotesTable, { id: input.quoteId })
      return row
        ? [
            { as: 'recipient', ref: row.recipient },
            { as: 'issuer', ref: row.issuer },
          ]
        : null
    },
  })
  return definePlugin(invoicingContract, {
    // Facultatif : sans `payments`, l'argent s'enregistre à la main.
    on: [
      on(PaymentSucceeded, async (ctx, event) => await paymentSucceeded(options, ctx, event), {
        effect: 'money',
      }),
      on(InvoiceIssued, async (ctx: Context<never, typeof sendNotification>, { data }) => {
        await producePending(options, ctx, 'invoice', data.invoiceId)
        if (!produces(options, 'invoice')) {
          await deliverInvoice(options, ctx, data.invoiceId)
        }
      }),
      on(InvoiceSettled, async (ctx, { data }) => {
        await producePending(options, ctx, 'invoice', data.invoiceId)
      }),
      on(InvoiceVoided, async (ctx, { data }) => {
        await producePending(options, ctx, 'invoice', data.invoiceId)
      }),
      on(InvoiceReplaced, async (ctx, { data }) => {
        await producePending(options, ctx, 'invoice', data.invoiceId)
      }),
      on(QuoteIssued, async (ctx, { data }) => {
        await producePending(options, ctx, 'quote', data.quoteId)
      }),
      on(ReceiptIssued, async (ctx: Context<never, typeof sendNotification>, { data }) => {
        await producePending(options, ctx, 'receipt', data.settlementId)
        if (!produces(options, 'receipt')) {
          await deliverReceipt(options, ctx, data.settlementId)
        }
      }),
      on(DocumentProduced, async (ctx: Context<never, typeof sendNotification>, { data }) => {
        const { documentId, documentType } = data
        if (documentType === 'invoice') {
          await deliverInvoice(options, ctx, documentId)
        } else if (documentType === 'receipt') {
          await deliverReceipt(options, ctx, documentId)
        }
      }),
    ],
    optional: [getPayment, PaymentSucceeded, sendNotification],
    // Demander l'envoi sans moteur d'envoi doit se voir au démarrage.
    requires,
    commands: {
      createDraft: {
        access: { action: 'invoicing.createDraft', concerns: (_ctx, input) => asked(input) },
        handler: async (ctx, input) => await createDraft(options, ctx, input),
      },
      discardDraft: {
        target: ({ invoiceId }) => ({ id: invoiceId, type: 'invoice' }),
        access: {
          action: 'invoicing.discardDraft',
          concerns: async (ctx, { invoiceId }) => await concernedBy(ctx, invoiceId),
        },
        handler: async (ctx, input) => await discardDraft(ctx, input),
      },
      issue: {
        target: (input) => ('invoiceId' in input ? { id: input.invoiceId, type: 'invoice' } : null),
        access: {
          action: 'invoicing.issue',
          concerns: async (ctx, input) =>
            'invoiceId' in input ? await concernedBy(ctx, input.invoiceId) : asked(input),
        },
        handler: async (ctx, input) => await issue(options, ctx, input),
      },
      issueCreditNote: {
        target: ({ invoiceId }) => ({ id: invoiceId, type: 'invoice' }),
        access: onInvoice('invoicing.issueCreditNote'),
        handler: async (ctx, input) => await issueAdjustment(options, ctx, 'credit', input),
      },
      issueDebitNote: {
        target: ({ invoiceId }) => ({ id: invoiceId, type: 'invoice' }),
        access: onInvoice('invoicing.issueDebitNote'),
        handler: async (ctx, input) => await issueAdjustment(options, ctx, 'debit', input),
      },
      produceDocument: {
        target: ({ id, type }) => ({ id, type }),
        access: {
          action: 'invoicing.produceDocument',
          concerns: async (ctx, { id, type }) => await concernedByDocument(ctx, type, id),
        },
        handler: async (ctx, input) => await produceDocument(options, ctx, input),
      },
      recordAdvance: {
        target: ({ recipient }) => recipient,
        access: {
          action: 'invoicing.recordAdvance',
          concerns: (_ctx, { recipient }) => [{ as: 'recipient', ref: recipient }],
        },
        handler: async (ctx, input) => await recordAdvance(options, ctx, input),
      },
      recordPayment: {
        target: ({ invoiceId }) => ({ id: invoiceId, type: 'invoice' }),
        access: onInvoice('invoicing.recordPayment'),
        handler: async (ctx, input) => await recordPayment(options, ctx, input),
      },
      replace: {
        target: ({ invoiceId }) => ({ id: invoiceId, type: 'invoice' }),
        access: onInvoice('invoicing.replace'),
        handler: async (ctx, input) => await replace(options, ctx, input),
      },
      void: {
        target: ({ invoiceId }) => ({ id: invoiceId, type: 'invoice' }),
        access: onInvoice('invoicing.void'),
        handler: async (ctx, input) => await voidInvoice(ctx, input),
      },
      cancelQuote: {
        target: ({ quoteId }) => ({ id: quoteId, type: 'quote' }),
        access: onQuote('invoicing.cancelQuote'),
        handler: async (ctx, input) => await cancelQuote(ctx, input),
      },
      convertQuote: {
        target: ({ quoteId }) => ({ id: quoteId, type: 'quote' }),
        access: onQuote('invoicing.convertQuote'),
        handler: async (ctx, input) => await convertQuote(options, ctx, input),
      },
      createQuoteDraft: {
        access: { action: 'invoicing.createQuoteDraft', concerns: (_ctx, input) => asked(input) },
        handler: async (ctx, input) => await createQuoteDraft(options, ctx, input),
      },
      discardQuote: {
        target: ({ quoteId }) => ({ id: quoteId, type: 'quote' }),
        access: onQuote('invoicing.discardQuote'),
        handler: async (ctx, input) => await discardQuote(ctx, input),
      },
      issueQuote: {
        target: (input) => ('quoteId' in input ? { id: input.quoteId, type: 'quote' } : null),
        access: {
          action: 'invoicing.issueQuote',
          concerns: async (ctx, input) =>
            'quoteId' in input
              ? await onQuote('invoicing.issueQuote').concerns(ctx, input)
              : asked(input),
        },
        handler: async (ctx, input) => await issueQuote(options, ctx, input),
      },
      updateQuoteDraft: {
        target: ({ quoteId }) => ({ id: quoteId, type: 'quote' }),
        access: onQuote('invoicing.updateQuoteDraft'),
        handler: async (ctx, input) => await updateQuoteDraft(options, ctx, input),
      },
      updateDraft: {
        target: ({ invoiceId }) => ({ id: invoiceId, type: 'invoice' }),
        access: {
          action: 'invoicing.updateDraft',
          concerns: async (ctx, { invoiceId }) => await concernedBy(ctx, invoiceId),
        },
        handler: async (ctx, input) => await updateDraft(options, ctx, input),
      },
    },
    queries: {
      getDocument: {
        http: true,
        access: {
          action: 'invoicing.getDocument',
          concerns: async (ctx, { id, type }) => await concernedByDocument(ctx, type, id),
        },
        handler: async (ctx, input) => await getDocument(options, ctx, input),
      },
      listSettlements: {
        http: { method: 'POST' },
        access: {
          action: 'invoicing.listSettlements',
          concerns: (_ctx, { recipient }) =>
            recipient ? [{ as: 'recipient', ref: recipient }] : [],
        },
        handler: async (ctx, input) => await listSettlements(ctx, input),
      },
      settlementOfPayment: {
        http: true,
        access: {
          action: 'invoicing.listSettlements',
          concerns: async (ctx, { paymentId }) => {
            const found = await settlementOfPayment(ctx, paymentId)
            return found ? [{ as: 'recipient', ref: found.recipient }] : null
          },
        },
        handler: async (ctx, { paymentId }) => await settlementOfPayment(ctx, paymentId),
      },
      receivables: {
        http: { method: 'POST' },
        access: {
          action: 'invoicing.receivables',
          concerns: (_ctx, { recipient }) =>
            recipient ? [{ as: 'recipient', ref: recipient }] : [],
        },
        handler: async (ctx, input) => await ctx.repository.openBalances(input),
      },
      getQuote: {
        http: true,
        access: onQuote('invoicing.getQuote'),
        handler: async (ctx, { quoteId }) => await quoteView(ctx.db, quoteId),
      },
      listQuotes: {
        http: { method: 'POST' },
        access: {
          action: 'invoicing.listQuotes',
          concerns: (_ctx, { recipient }) =>
            recipient ? [{ as: 'recipient', ref: recipient }] : [],
        },
        handler: async (ctx, { limit, offset, recipient, status }) => {
          const rows = await ctx.db.list(quotesTable, {
            limit,
            offset: offset ?? 0,
            sortBy: { direction: 'desc', field: 'createdAt' },
            where: {
              ...(recipient ? { recipient } : {}),
              ...(status ? { status } : {}),
            },
          })
          return rows.map(quoteSummaryOf)
        },
      },
      get: {
        http: true,
        access: {
          action: 'invoicing.get',
          concerns: async (ctx, { invoiceId }) => await concernedBy(ctx, invoiceId),
        },
        handler: async (ctx, { invoiceId }) => viewOf(await load(ctx.db, invoiceId)),
      },
      list: {
        http: { method: 'POST' },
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
    repository: options.repository,
    tables: invoicingTables,
  })
}

type Sending = readonly [typeof sendNotification]

/** Avec `delivery`, `notifications` devient indispensable : le type et le démarrage le disent. */
export function invoicing(
  options: InvoicingOptions & { readonly delivery: object },
): ReturnType<typeof build<Sending>>
export function invoicing(options?: InvoicingOptions): ReturnType<typeof build<readonly []>>
export function invoicing(options: InvoicingOptions = {}) {
  return options.delivery
    ? build(options, [sendNotification] as const)
    : build(options, [] as const)
}
