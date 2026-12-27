/** `invoicing` : ce qui est dû. */

import type { Context, EventDefinition, Operation, SchemaOptions } from '../../core/index.js'
import { definePlugin, NO_RESOURCE, on } from '../../core/index.js'
import { getProfile } from '../directory/contract/index.js'
import { sendNotification } from '../notifications/contract/index.js'
import { getPayment, PaymentSucceeded } from '../payments/contract/index.js'
import type { DocumentKind } from './contract/documents.js'
import {
  CreditNoteIssued,
  DebitNoteIssued,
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
  RefundRecorded,
} from './contract/index.js'
import { InvoiceStatus } from './contract/schemas.js'
import {
  adjustmentsTable,
  invoicingTables,
  refundsTable,
  settlementsTable,
} from './contract/tables.js'
import { deliverInvoice, deliverReceipt, produces } from './internal/delivery.js'
import type { InvoicingOptions } from './internal/settings.js'
import { checkOptions } from './internal/settings.js'
import { load } from './internal/store.js'
import { issueAdjustment, listAdjustments } from './internal/use-cases/adjustment.js'
import { getDocument, produceDocument, producePending } from './internal/use-cases/document.js'
import type { concernedBy } from './internal/use-cases/invoice.js'
import {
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
import { listRefunds, recordRefund } from './internal/use-cases/refund.js'
import {
  listSettlements,
  paymentSucceeded,
  recordAdvance,
  recordPayment,
  settlementOf,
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
  Templates,
  Theme,
} from './contract/documents.js'
export type { Variables, VariablesContext } from './internal/documents/settings.js'
export type {
  DefaultTaxes,
  DocumentType,
  InvoicingOptions,
  Numbering,
  NumberingContext,
  Party,
  PartyDetails,
  Required,
  RequiredField,
  Setting,
  TaxContext,
  Taxes,
} from './internal/settings.js'

type Reading = Parameters<typeof concernedBy>[0]

/** Les objets sur lesquels on agit, tels que vos politiques les lisent. */
const invoiceOf = async (ctx: Reading, id: string) => await ctx.db.find(invoicesTable, { id })
const quoteOf = async (ctx: Reading, id: string) => await ctx.db.find(quotesTable, { id })

const documentOf = async (ctx: Reading, type: DocumentKind, id: string) => {
  if (type === 'invoice') {
    return await invoiceOf(ctx, id)
  }
  if (type === 'quote') {
    return await quoteOf(ctx, id)
  }
  if (type === 'receipt') {
    return await ctx.db.find(settlementsTable, { id })
  }
  if (type === 'refund') {
    return await ctx.db.find(refundsTable, { id })
  }
  // Un avoir ou une note de débit se lit avec les droits de sa facture.
  const adjustment = await ctx.db.find(adjustmentsTable, { id })
  return adjustment ? await invoiceOf(ctx, adjustment.invoiceId) : null
}

type Dependency = EventDefinition | Operation

interface Tables<Schema> {
  /** Les noms des tables et les colonnes propres à l'application. */
  readonly schema?: Schema | undefined
}

const build = <const Required extends readonly Dependency[], const Schema extends SchemaOptions>(
  options: InvoicingOptions & Tables<Schema>,
  requires: Required,
) => {
  checkOptions(options)
  const onInvoice = <const Action extends string>(action: Action) => ({
    action,
    resource: async (ctx: Reading, input: { invoiceId: string }) =>
      await invoiceOf(ctx, input.invoiceId),
  })
  const onQuote = <const Action extends string>(action: Action) => ({
    action,
    resource: async (ctx: Reading, input: { quoteId: string }) => await quoteOf(ctx, input.quoteId),
  })
  return definePlugin(invoicingContract, {
    basePath: options.basePath,
    relativePath: options.relativePath,
    schema: options.schema,
    // Facultatif : sans `payments`, l'argent s'enregistre à la main.
    on: [
      on(
        PaymentSucceeded,
        async (ctx: Context<never, typeof getProfile>, event) =>
          await paymentSucceeded(options, ctx, event),
        {
          effect: 'money',
        },
      ),
      on(
        InvoiceIssued,
        async (ctx: Context<never, typeof getProfile | typeof sendNotification>, { data }) => {
          await producePending(options, ctx, 'invoice', data.invoiceId)
          if (!produces(options, 'invoice')) {
            await deliverInvoice(options, ctx, data.invoiceId)
          }
        },
      ),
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
      on(
        ReceiptIssued,
        async (ctx: Context<never, typeof getProfile | typeof sendNotification>, { data }) => {
          await producePending(options, ctx, 'receipt', data.settlementId)
          if (!produces(options, 'receipt')) {
            await deliverReceipt(options, ctx, data.settlementId)
          }
        },
      ),
      on(CreditNoteIssued, async (ctx, { data }) => {
        await producePending(options, ctx, 'credit-note', data.adjustmentId)
      }),
      on(DebitNoteIssued, async (ctx, { data }) => {
        // Elle rouvre une facture soldée : sa nouvelle version attend aussi son fichier.
        await producePending(options, ctx, 'invoice', data.invoiceId)
        await producePending(options, ctx, 'debit-note', data.adjustmentId)
      }),
      on(RefundRecorded, async (ctx, { data }) => {
        await producePending(options, ctx, 'refund', data.refundId)
      }),
      on(
        DocumentProduced,
        async (ctx: Context<never, typeof getProfile | typeof sendNotification>, { data }) => {
          const { documentId, documentType } = data
          if (documentType === 'invoice') {
            await deliverInvoice(options, ctx, documentId)
          } else if (documentType === 'receipt') {
            await deliverReceipt(options, ctx, documentId)
          }
        },
      ),
    ],
    optional: [getPayment, PaymentSucceeded, sendNotification, getProfile],
    // Demander l'envoi sans moteur d'envoi doit se voir au démarrage.
    requires,
    commands: {
      createDraft: {
        access: { action: 'invoicing.createDraft' },
        handler: async (ctx, input) => await createDraft(options, ctx, input),
      },
      discardDraft: {
        target: ({ invoiceId }) => ({ id: invoiceId, type: 'invoice' }),
        access: {
          action: 'invoicing.discardDraft',
          resource: async (ctx, { invoiceId }) => await invoiceOf(ctx, invoiceId),
        },
        handler: async (ctx, input) => await discardDraft(ctx, input),
      },
      issue: {
        target: (input) => ('invoiceId' in input ? { id: input.invoiceId, type: 'invoice' } : null),
        access: {
          action: 'invoicing.issue',
          resource: async (ctx, input) =>
            'invoiceId' in input ? await invoiceOf(ctx, input.invoiceId) : NO_RESOURCE,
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
          resource: async (ctx, { id, type }) => await documentOf(ctx, type, id),
        },
        handler: async (ctx, input) => await produceDocument(options, ctx, input),
      },
      recordAdvance: {
        target: ({ recipient }) => recipient,
        access: {
          action: 'invoicing.recordAdvance',
        },
        handler: async (ctx, input) => await recordAdvance(options, ctx, input),
      },
      recordPayment: {
        target: ({ invoiceId }) => ({ id: invoiceId, type: 'invoice' }),
        access: onInvoice('invoicing.recordPayment'),
        handler: async (ctx, input) => await recordPayment(options, ctx, input),
      },
      recordRefund: {
        target: ({ source }) =>
          'invoiceId' in source
            ? { id: source.invoiceId, type: 'invoice' }
            : { id: source.settlementId, type: 'settlement' },
        access: {
          action: 'invoicing.recordRefund',
          resource: async (ctx, { source }) =>
            'invoiceId' in source
              ? await invoiceOf(ctx, source.invoiceId)
              : await settlementOf(ctx, source.settlementId),
        },
        handler: async (ctx, input) => await recordRefund(options, ctx, input),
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
        access: { action: 'invoicing.createQuoteDraft' },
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
          resource: async (ctx, input) =>
            'quoteId' in input ? await quoteOf(ctx, input.quoteId) : NO_RESOURCE,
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
          resource: async (ctx, { invoiceId }) => await invoiceOf(ctx, invoiceId),
        },
        handler: async (ctx, input) => await updateDraft(options, ctx, input),
      },
    },
    queries: {
      getDocument: {
        http: true,
        access: {
          action: 'invoicing.getDocument',
          resource: async (ctx, { id, type }) => await documentOf(ctx, type, id),
        },
        handler: async (ctx, input) => await getDocument(options, ctx, input),
      },
      listSettlements: {
        http: { method: 'POST' },
        access: {
          action: 'invoicing.listSettlements',
        },
        handler: async (ctx, input) => await listSettlements(ctx, input),
      },
      listAdjustments: {
        access: { action: 'invoicing.list' },
        handler: async (ctx, input) => await listAdjustments(ctx, input),
      },
      listRefunds: {
        http: { method: 'POST' },
        access: {
          action: 'invoicing.listRefunds',
        },
        handler: async (ctx, input) => await listRefunds(ctx, input),
      },
      settlementOfPayment: {
        http: true,
        access: {
          action: 'invoicing.listSettlements',
          resource: async (ctx, { paymentId }) => await settlementOfPayment(ctx, paymentId),
        },
        handler: async (ctx, { paymentId }) => await settlementOfPayment(ctx, paymentId),
      },
      receivables: {
        http: { method: 'POST' },
        access: {
          action: 'invoicing.receivables',
        },
        handler: async (ctx, input) => await ctx.repository.openBalances(input),
      },
      statusCounts: {
        access: { action: 'invoicing.list' },
        handler: async (ctx) => {
          const counted = await Promise.all(
            InvoiceStatus.options.map(async (status) => ({
              count: await ctx.db.count(invoicesTable, { status }),
              status,
            })),
          )
          return counted.filter(({ count }) => count > 0)
        },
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
          resource: async (ctx, { invoiceId }) => await invoiceOf(ctx, invoiceId),
        },
        handler: async (ctx, { invoiceId }) => viewOf(await load(ctx.db, invoiceId)),
      },
      list: {
        http: { method: 'POST' },
        access: {
          action: 'invoicing.list',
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
export function invoicing<const Schema extends SchemaOptions = Record<never, never>>(
  options: InvoicingOptions & { readonly delivery: object } & Tables<Schema>,
): ReturnType<typeof build<Sending, Schema>>
export function invoicing<const Schema extends SchemaOptions = Record<never, never>>(
  options?: InvoicingOptions & Tables<Schema>,
): ReturnType<typeof build<readonly [], Schema>>
export function invoicing<const Schema extends SchemaOptions>(
  options: InvoicingOptions & Tables<Schema> = {},
) {
  return options.delivery
    ? build<Sending, Schema>(options, [sendNotification] as const)
    : build<readonly [], Schema>(options, [] as const)
}
