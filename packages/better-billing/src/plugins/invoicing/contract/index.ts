/** Ce que les autres voient d'invoicing : ses fonctions, ses événements et ses tables. */
import { z } from 'zod'
import {
  AdjustmentInput,
  AdjustmentView,
  Amount,
  Currency,
  DocumentInput,
  InvoiceStatus,
  InvoiceSummary,
  InvoiceView,
  RefSchema,
  Text,
} from './schemas.js'
import { invoicingApi } from './tables.js'

export {
  adjustmentsTable,
  invoicesTable,
  linesTable,
  operationsTable,
  sequencesTable,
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
])
