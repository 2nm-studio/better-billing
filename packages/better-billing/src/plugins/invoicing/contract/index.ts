/** Ce que les autres voient d'invoicing : ses fonctions, ses événements et ses tables. */
import { z } from 'zod'
import {
  AdjustmentInput,
  AdjustmentView,
  AdvanceInput,
  Amount,
  Currency,
  DocumentInput,
  DocumentKind,
  DocumentOutput,
  DocumentQuery,
  InvoiceStatus,
  InvoiceSummary,
  InvoiceView,
  PaymentInput,
  QuoteInput,
  QuoteStatus,
  QuoteSummary,
  QuoteView,
  Receivables,
  ReceivablesQuery,
  RefSchema,
  SettlementKind,
  SettlementView,
  Text,
} from './schemas.js'
import { invoicesTable, invoicingApi } from './tables.js'

export {
  adjustmentsTable,
  allocationsTable,
  documentFilesTable,
  documentsTable,
  invoicesTable,
  linesTable,
  operationsTable,
  quotesTable,
  sequencesTable,
  settlementsTable,
  taxesTable,
} from './tables.js'

const Key = Text
const ById = z.object({ invoiceId: Text })
const MAX_PAGE = 100

export const createDraft = invoicingApi.command('createDraft', {
  input: DocumentInput.extend({ idempotencyKey: Key }),
  output: InvoiceView,
})
export const updateDraft = invoicingApi.command('updateDraft', {
  input: DocumentInput.extend({ invoiceId: Text }),
  output: InvoiceView,
})
export const discardDraft = invoicingApi.command('discardDraft', {
  input: ById,
  output: InvoiceView,
})
/** Une facture neuve, ou le brouillon désigné par `invoiceId`. */
export const issue = invoicingApi.command('issue', {
  input: z.union([
    z.strictObject({ idempotencyKey: Key, invoiceId: Text }),
    z.strictObject({ ...DocumentInput.shape, idempotencyKey: Key }),
  ]),
  output: InvoiceView,
})
/** Annule une facture que personne n'a payée. */
export const voidInvoice = invoicingApi.command('void', { input: ById, output: InvoiceView })
/** La nouvelle facture est émise et l'ancienne fermée, ensemble. */
export const replace = invoicingApi.command('replace', {
  input: DocumentInput.extend({ idempotencyKey: Key, invoiceId: Text }),
  output: InvoiceView,
})
export const issueCreditNote = invoicingApi.command('issueCreditNote', {
  input: AdjustmentInput,
  output: AdjustmentView,
})
export const issueDebitNote = invoicingApi.command('issueDebitNote', {
  input: AdjustmentInput,
  output: AdjustmentView,
})
/** Le seul accès écrit par ORM : il additionne par destinataire. */
export const invoicingRepository = invoicingApi.repository(
  { openBalances: { input: ReceivablesQuery, output: Receivables } },
  { invoices: invoicesTable },
)
export const receivables = invoicingApi.query('receivables', {
  input: ReceivablesQuery,
  output: Receivables,
})
export const get = invoicingApi.query('get', { input: ById, output: InvoiceView })
export const list = invoicingApi.query('list', {
  input: z.object({
    limit: z.number().int().positive().max(MAX_PAGE),
    offset: z.number().int().min(0).optional(),
    recipient: RefSchema.optional(),
    status: InvoiceStatus.optional(),
  }),
  output: z.array(InvoiceSummary),
})

const ByQuote = z.object({ quoteId: Text })

export const createQuoteDraft = invoicingApi.command('createQuoteDraft', {
  input: QuoteInput.extend({ idempotencyKey: Key }),
  output: QuoteView,
})
export const updateQuoteDraft = invoicingApi.command('updateQuoteDraft', {
  input: QuoteInput.extend({ quoteId: Text }),
  output: QuoteView,
})
export const discardQuote = invoicingApi.command('discardQuote', {
  input: ByQuote,
  output: QuoteView,
})
export const issueQuote = invoicingApi.command('issueQuote', {
  input: z.union([
    z.strictObject({ idempotencyKey: Key, quoteId: Text }),
    z.strictObject({ ...QuoteInput.shape, idempotencyKey: Key }),
  ]),
  output: QuoteView,
})
export const cancelQuote = invoicingApi.command('cancelQuote', {
  input: ByQuote,
  output: QuoteView,
})
/** La facture est émise avec les lignes, les prix et les taux du devis. */
export const convertQuote = invoicingApi.command('convertQuote', {
  input: z.object({ dueOn: z.iso.date().optional(), idempotencyKey: Key, quoteId: Text }),
  output: InvoiceView,
})
export const getQuote = invoicingApi.query('getQuote', { input: ByQuote, output: QuoteView })
export const listQuotes = invoicingApi.query('listQuotes', {
  input: z.object({
    limit: z.number().int().positive().max(MAX_PAGE),
    offset: z.number().int().min(0).optional(),
    recipient: RefSchema.optional(),
    status: QuoteStatus.optional(),
  }),
  output: z.array(QuoteSummary),
})

const QuoteData = z.object({
  currency: Currency,
  number: Text,
  quoteId: Text,
  recipient: RefSchema,
  totalMinor: Amount,
})

export const QuoteIssued = invoicingApi.event('QuoteIssued', {
  data: QuoteData,
  type: 'billing.quote.issued',
  version: 1,
})
export const QuoteConverted = invoicingApi.event('QuoteConverted', {
  data: QuoteData.extend({ invoiceId: Text }),
  type: 'billing.quote.converted',
  version: 1,
})

export const recordPayment = invoicingApi.command('recordPayment', {
  input: PaymentInput,
  output: SettlementView,
})
export const recordAdvance = invoicingApi.command('recordAdvance', {
  input: AdvanceInput,
  output: SettlementView,
})
export const listSettlements = invoicingApi.query('listSettlements', {
  input: z.object({
    limit: z.number().int().positive().max(MAX_PAGE),
    offset: z.number().int().min(0).optional(),
    recipient: RefSchema.optional(),
  }),
  output: z.array(SettlementView),
})

/** Le règlement d'un paiement, donc son reçu. `null` : pas encore pris en compte. */
export const settlementOfPayment = invoicingApi.query('settlementOfPayment', {
  input: z.object({ paymentId: Text }),
  output: SettlementView.nullable(),
})

const SettlementData = z.object({
  amountMinor: Amount,
  currency: Currency,
  paymentId: Text,
  recipient: RefSchema,
  settlementId: Text,
})

export const ReceiptIssued = invoicingApi.event('ReceiptIssued', {
  data: SettlementData.extend({ kind: SettlementKind, number: Text }),
  type: 'billing.receipt.issued',
  version: 1,
})
/** De l'argent destiné à une facture, gardé sans y être imputé. */
export const SettlementUnallocated = invoicingApi.event('SettlementUnallocated', {
  data: SettlementData.extend({
    invoiceId: Text,
    reason: z.enum(['currency-mismatch', 'invoice-not-found', 'invoice-not-open']),
  }),
  type: 'billing.settlement.unallocated',
  version: 1,
})

export const getDocument = invoicingApi.query('getDocument', {
  input: DocumentQuery,
  output: DocumentOutput,
})
export const produceDocument = invoicingApi.command('produceDocument', {
  input: DocumentQuery,
  output: DocumentOutput,
})
export const DocumentProduced = invoicingApi.event('DocumentProduced', {
  data: z.object({
    contentHash: Text,
    documentId: Text,
    documentType: DocumentKind,
    fileHash: Text,
    version: z.number().int(),
  }),
  type: 'billing.document.produced',
  version: 1,
})

const InvoiceData = z.object({
  context: RefSchema.optional(),
  currency: Currency,
  dueMinor: Amount,
  invoiceId: Text,
  number: Text,
  recipient: RefSchema,
  totalMinor: Amount,
})

export const InvoiceIssued = invoicingApi.event('InvoiceIssued', {
  data: InvoiceData,
  type: 'billing.invoice.issued',
  version: 1,
})
export const InvoiceSettled = invoicingApi.event('InvoiceSettled', {
  data: InvoiceData,
  type: 'billing.invoice.settled',
  version: 1,
})

export const InvoiceVoided = invoicingApi.event('InvoiceVoided', {
  data: InvoiceData,
  type: 'billing.invoice.voided',
  version: 1,
})
export const InvoiceReplaced = invoicingApi.event('InvoiceReplaced', {
  data: InvoiceData.extend({ replacedById: Text }),
  type: 'billing.invoice.replaced',
  version: 1,
})

const AdjustmentData = z.object({
  adjustmentId: Text,
  currency: Currency,
  invoiceId: Text,
  number: Text,
  recipient: RefSchema,
  totalMinor: Amount,
})

export const CreditNoteIssued = invoicingApi.event('CreditNoteIssued', {
  data: AdjustmentData,
  type: 'billing.credit-note.issued',
  version: 1,
})
export const DebitNoteIssued = invoicingApi.event('DebitNoteIssued', {
  data: AdjustmentData,
  type: 'billing.debit-note.issued',
  version: 1,
})

export const invoicingContract = invoicingApi.define([
  createDraft,
  updateDraft,
  discardDraft,
  issue,
  voidInvoice,
  replace,
  issueCreditNote,
  issueDebitNote,
  get,
  list,
  InvoiceIssued,
  InvoiceSettled,
  InvoiceVoided,
  InvoiceReplaced,
  CreditNoteIssued,
  DebitNoteIssued,
  createQuoteDraft,
  updateQuoteDraft,
  discardQuote,
  issueQuote,
  cancelQuote,
  convertQuote,
  getQuote,
  listQuotes,
  QuoteIssued,
  QuoteConverted,
  invoicingRepository,
  receivables,
  recordPayment,
  recordAdvance,
  listSettlements,
  settlementOfPayment,
  ReceiptIssued,
  SettlementUnallocated,
  getDocument,
  produceDocument,
  DocumentProduced,
])

export type {
  DocumentColors,
  DocumentContent,
  DocumentData,
  DocumentRenderer,
  DocumentState,
  DocumentStorage,
  Logo,
  Signatory,
  Template,
  TemplateFormat,
} from './documents.js'

export {
  invoiceIssuedMessage,
  invoiceMessageInput,
  invoiceReminderMessage,
  receiptIssuedMessage,
  receiptMessageInput,
} from './messages.js'
