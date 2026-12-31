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
  RefundInput,
  RefundView,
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
/** Annuler ou remplacer une facture qui a reçu de l'argent : le détacher d'abord. */
const Release = { releaseMoney: z.boolean().optional() }
const MAX_PAGE = 100

export const createDraft = invoicingApi.command('createDraft', {
  title: 'Créer un brouillon de facture',
  tag: 'invoices',
  input: DocumentInput.extend({ idempotencyKey: Key }),
  output: InvoiceView,
})
export const updateDraft = invoicingApi.command('updateDraft', {
  title: 'Modifier un brouillon de facture',
  tag: 'invoices',
  input: DocumentInput.extend({ invoiceId: Text }),
  output: InvoiceView,
})
export const discardDraft = invoicingApi.command('discardDraft', {
  title: 'Abandonner un brouillon de facture',
  tag: 'invoices',
  input: ById,
  output: InvoiceView,
})
/** Une facture neuve, ou le brouillon désigné par `invoiceId`. */
export const issue = invoicingApi.command('issue', {
  effect: 'money',
  title: 'Émettre une facture',
  tag: 'invoices',
  input: z.union([
    z.strictObject({ idempotencyKey: Key, invoiceId: Text }),
    z.strictObject({ ...DocumentInput.shape, idempotencyKey: Key }),
  ]),
  output: InvoiceView,
})
/** Annule une facture que personne n'a payée. */
export const voidInvoice = invoicingApi.command('void', {
  effect: 'money',
  title: 'Annuler une facture',
  tag: 'invoices',
  input: ById.extend(Release),
  output: InvoiceView,
})
/** La nouvelle facture est émise et l'ancienne fermée, ensemble. */
export const replace = invoicingApi.command('replace', {
  effect: 'money',
  title: 'Remplacer une facture',
  tag: 'invoices',
  input: DocumentInput.extend({ idempotencyKey: Key, invoiceId: Text, ...Release }),
  output: InvoiceView,
})
export const issueCreditNote = invoicingApi.command('issueCreditNote', {
  effect: 'money',
  title: 'Émettre un avoir',
  tag: 'invoices',
  input: AdjustmentInput,
  output: AdjustmentView,
})
export const issueDebitNote = invoicingApi.command('issueDebitNote', {
  effect: 'money',
  title: 'Émettre une note de débit',
  tag: 'invoices',
  input: AdjustmentInput,
  output: AdjustmentView,
})
export const invoiceStatusCounts = invoicingApi.query('statusCounts', {
  title: 'Compter les factures par état',
  tag: 'invoices',
  input: z.object({}),
  output: z.array(z.object({ count: z.number(), status: InvoiceStatus })),
})

/** Le seul accès écrit par ORM : il additionne par destinataire. */
export const invoicingRepository = invoicingApi.repository(
  { openBalances: { input: ReceivablesQuery, output: Receivables } },
  { invoices: invoicesTable },
)
export const receivables = invoicingApi.query('receivables', {
  title: 'Voir ce qui reste dû',
  tag: 'invoices',
  input: ReceivablesQuery,
  output: Receivables,
})
export const get = invoicingApi.query('get', {
  title: 'Lire une facture',
  tag: 'invoices',
  input: ById,
  output: InvoiceView,
})
export const list = invoicingApi.query('list', {
  title: 'Lister les factures',
  tag: 'invoices',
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
  title: 'Créer un brouillon de devis',
  tag: 'quotes',
  input: QuoteInput.extend({ idempotencyKey: Key }),
  output: QuoteView,
})
export const updateQuoteDraft = invoicingApi.command('updateQuoteDraft', {
  title: 'Modifier un brouillon de devis',
  tag: 'quotes',
  input: QuoteInput.extend({ quoteId: Text }),
  output: QuoteView,
})
export const discardQuote = invoicingApi.command('discardQuote', {
  title: 'Abandonner un brouillon de devis',
  tag: 'quotes',
  input: ByQuote,
  output: QuoteView,
})
export const issueQuote = invoicingApi.command('issueQuote', {
  title: 'Émettre un devis',
  tag: 'quotes',
  input: z.union([
    z.strictObject({ idempotencyKey: Key, quoteId: Text }),
    z.strictObject({ ...QuoteInput.shape, idempotencyKey: Key }),
  ]),
  output: QuoteView,
})
export const cancelQuote = invoicingApi.command('cancelQuote', {
  title: 'Annuler un devis',
  tag: 'quotes',
  input: ByQuote,
  output: QuoteView,
})
/** La facture est émise avec les lignes, les prix et les taux du devis. */
export const convertQuote = invoicingApi.command('convertQuote', {
  effect: 'money',
  title: 'Convertir un devis en facture',
  tag: 'quotes',
  input: z.object({ dueOn: z.iso.date().optional(), idempotencyKey: Key, quoteId: Text }),
  output: InvoiceView,
})
export const getQuote = invoicingApi.query('getQuote', {
  title: 'Lire un devis',
  tag: 'quotes',
  input: ByQuote,
  output: QuoteView,
})
export const listQuotes = invoicingApi.query('listQuotes', {
  title: 'Lister les devis',
  tag: 'quotes',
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
  title: 'Devis émis',
  tag: 'quotes',
  data: QuoteData,
  type: 'billing.quote.issued',
  version: 1,
})
export const QuoteConverted = invoicingApi.event('QuoteConverted', {
  title: 'Devis converti',
  tag: 'quotes',
  data: QuoteData.extend({ invoiceId: Text }),
  type: 'billing.quote.converted',
  version: 1,
})

export const recordPayment = invoicingApi.command('recordPayment', {
  effect: 'money',
  title: 'Imputer un paiement',
  tag: 'settlements',
  input: PaymentInput,
  output: SettlementView,
})
export const recordAdvance = invoicingApi.command('recordAdvance', {
  effect: 'money',
  title: 'Enregistrer une avance',
  tag: 'settlements',
  input: AdvanceInput,
  output: SettlementView,
})
export const listSettlements = invoicingApi.query('listSettlements', {
  title: 'Lister les règlements',
  tag: 'settlements',
  input: z.object({
    limit: z.number().int().positive().max(MAX_PAGE),
    offset: z.number().int().min(0).optional(),
    recipient: RefSchema.optional(),
  }),
  output: z.array(SettlementView),
})

/** Le règlement d'un paiement, donc son reçu. `null` : pas encore pris en compte. */
export const settlementOfPayment = invoicingApi.query('settlementOfPayment', {
  title: 'Retrouver le règlement d’un paiement',
  tag: 'settlements',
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
  title: 'Reçu émis',
  tag: 'settlements',
  data: SettlementData.extend({ kind: SettlementKind, number: Text }),
  type: 'billing.receipt.issued',
  version: 1,
})
/** De l'argent destiné à une facture, gardé sans y être imputé. */
export const SettlementUnallocated = invoicingApi.event('SettlementUnallocated', {
  title: 'Règlement non imputé',
  tag: 'settlements',
  data: SettlementData.extend({
    invoiceId: Text,
    reason: z.enum(['currency-mismatch', 'invoice-not-found', 'invoice-not-open']),
  }),
  type: 'billing.settlement.unallocated',
  version: 1,
})

export const getDocument = invoicingApi.query('getDocument', {
  title: 'Lire un document',
  tag: 'documents',
  input: DocumentQuery,
  output: DocumentOutput,
})
export const produceDocument = invoicingApi.command('produceDocument', {
  title: 'Produire un document',
  tag: 'documents',
  input: DocumentQuery,
  output: DocumentOutput,
})
export const DocumentProduced = invoicingApi.event('DocumentProduced', {
  title: 'Document produit',
  tag: 'documents',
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
  title: 'Facture émise',
  tag: 'invoices',
  data: InvoiceData,
  type: 'billing.invoice.issued',
  version: 1,
})
export const InvoiceSettled = invoicingApi.event('InvoiceSettled', {
  title: 'Facture réglée',
  tag: 'invoices',
  data: InvoiceData,
  type: 'billing.invoice.settled',
  version: 1,
})

export const InvoiceVoided = invoicingApi.event('InvoiceVoided', {
  title: 'Facture annulée',
  tag: 'invoices',
  data: InvoiceData,
  type: 'billing.invoice.voided',
  version: 1,
})
export const InvoiceReplaced = invoicingApi.event('InvoiceReplaced', {
  title: 'Facture remplacée',
  tag: 'invoices',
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
  title: 'Avoir émis',
  tag: 'invoices',
  data: AdjustmentData,
  type: 'billing.credit-note.issued',
  version: 1,
})
export const DebitNoteIssued = invoicingApi.event('DebitNoteIssued', {
  title: 'Note de débit émise',
  tag: 'invoices',
  data: AdjustmentData,
  type: 'billing.debit-note.issued',
  version: 1,
})

export const recordRefund = invoicingApi.command('recordRefund', {
  effect: 'money',
  title: 'Rembourser',
  tag: 'refunds',
  input: RefundInput,
  output: RefundView,
})
export const listRefunds = invoicingApi.query('listRefunds', {
  title: 'Lister les remboursements',
  tag: 'refunds',
  input: z.object({
    limit: z.number().int().positive().max(MAX_PAGE),
    offset: z.number().int().min(0).optional(),
    recipient: RefSchema.optional(),
  }),
  output: z.array(RefundView),
})
export const listAdjustments = invoicingApi.query('listAdjustments', {
  title: 'Lister les avoirs et les débits',
  tag: 'invoices',
  input: z.object({
    limit: z.number().int().positive().max(MAX_PAGE),
    offset: z.number().int().min(0).optional(),
  }),
  output: z.array(
    z.object({
      adjustmentId: Text,
      invoiceId: Text,
      issuedAt: Text,
      kind: z.enum(['credit', 'debit']),
      number: Text,
      reason: Text,
      totalMinor: Amount,
    }),
  ),
})
export const RefundRecorded = invoicingApi.event('RefundRecorded', {
  title: 'Remboursement enregistré',
  tag: 'refunds',
  data: z.object({
    amountMinor: z.number().int(),
    currency: Text,
    number: Text,
    recipient: RefSchema,
    refundId: Text,
  }),
  type: 'billing.refund.recorded',
  version: 1,
})

export const invoicingContract = invoicingApi.define([
  recordRefund,
  listRefunds,
  listAdjustments,
  RefundRecorded,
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
  invoiceStatusCounts,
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
  Templates,
  Theme,
} from './documents.js'

export {
  invoiceIssuedMessage,
  invoiceMessageInput,
  invoiceReminderMessage,
  receiptIssuedMessage,
  receiptMessageInput,
} from './messages.js'
