import { contract, field } from '../../../core/index.js'
import { Details, DiscountSchema, InvoiceStatus, QuoteStatus } from './schemas.js'

export const invoicingApi = contract('invoicing', 1)

export const invoicesTable = invoicingApi.table('billing_invoices', {
  context: field.ref({ index: true }).optional(),
  createdAt: field.timestamp({ index: true }),
  creditedMinor: field.bigint(),
  currency: field.string(),
  debitedMinor: field.bigint(),
  discount: field.json(DiscountSchema).optional(),
  discountMinor: field.bigint(),
  dueMinor: field.bigint(),
  dueOn: field.date({ index: true }).optional(),
  grossMinor: field.bigint(),
  id: field.id(),
  issuedAt: field.timestamp().optional(),
  issuer: field.ref({ index: true }),
  issuerDetails: field.json(Details).optional(),
  netMinor: field.bigint(),
  number: field.string({ index: true }).optional(),
  overpaidMinor: field.bigint(),
  paidMinor: field.bigint(),
  recipient: field.ref({ index: true }),
  recipientDetails: field.json(Details).optional(),
  replacedById: field.string().optional(),
  status: field.enum(InvoiceStatus.options, { index: true }),
  taxMinor: field.bigint(),
  totalMinor: field.bigint(),
})

export const quotesTable = invoicingApi.table('billing_quotes', {
  context: field.ref({ index: true }).optional(),
  createdAt: field.timestamp({ index: true }),
  currency: field.string(),
  discount: field.json(DiscountSchema).optional(),
  discountMinor: field.bigint(),
  grossMinor: field.bigint(),
  id: field.id(),
  invoiceId: field.string().optional(),
  issuedAt: field.timestamp().optional(),
  issuer: field.ref({ index: true }),
  issuerDetails: field.json(Details).optional(),
  netMinor: field.bigint(),
  number: field.string({ index: true }).optional(),
  recipient: field.ref({ index: true }),
  recipientDetails: field.json(Details).optional(),
  status: field.enum(QuoteStatus.options, { index: true }),
  taxMinor: field.bigint(),
  totalMinor: field.bigint(),
  validUntil: field.date().optional(),
})

export const linesTable = invoicingApi.table('billing_document_lines', {
  description: field.string(),
  discount: field.json(DiscountSchema).optional(),
  discountMinor: field.bigint(),
  documentId: field.string({ index: true }),
  documentType: field.string(),
  dueMinor: field.bigint(),
  grossMinor: field.bigint(),
  id: field.id(),
  netMinor: field.bigint(),
  position: field.integer(),
  quantity: field.integer(),
  sharedDiscountMinor: field.bigint(),
  source: field.ref().optional(),
  taxMinor: field.bigint(),
  totalMinor: field.bigint(),
  unitAmountMinor: field.bigint(),
})

export const taxesTable = invoicingApi.table('billing_document_taxes', {
  amountMinor: field.bigint(),
  baseMinor: field.bigint(),
  code: field.string(),
  documentId: field.string({ index: true }),
  documentType: field.string(),
  id: field.id(),
  label: field.string(),
  lineId: field.string(),
  position: field.integer(),
  rateBp: field.integer(),
  scope: field.enum(['document', 'line']),
})

export const adjustmentsTable = invoicingApi.table('billing_adjustments', {
  discountMinor: field.bigint(),
  grossMinor: field.bigint(),
  id: field.id(),
  invoiceId: field.string({ index: true }),
  issuedAt: field.timestamp(),
  kind: field.enum(['credit', 'debit']),
  netMinor: field.bigint(),
  number: field.string(),
  reason: field.string(),
  taxMinor: field.bigint(),
  totalMinor: field.bigint(),
})

export const sequencesTable = invoicingApi.table('billing_sequences', {
  id: field.id(),
  last: field.integer(),
  sequenceId: field.string({ unique: true }),
})

export const operationsTable = invoicingApi.table('billing_invoicing_operations', {
  command: field.string(),
  documentId: field.string(),
  id: field.id(),
  key: field.string({ unique: true }),
})

export const invoicingTables = [
  invoicesTable,
  linesTable,
  taxesTable,
  adjustmentsTable,
  quotesTable,
  sequencesTable,
  operationsTable,
] as const
