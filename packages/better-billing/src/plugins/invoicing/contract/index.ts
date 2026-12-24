/** Ce que les autres voient d'invoicing : ses fonctions, ses événements et ses tables. */
import { z } from 'zod'
import {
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

export const invoicingContract = invoicingApi.define([
  createDraft,
  updateDraft,
  discardDraft,
  issue,
  get,
  list,
  InvoiceIssued,
  InvoiceSettled,
])
