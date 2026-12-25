import { z } from 'zod'
import { contract, field } from '../../../core/index.js'
import {
  Details,
  DiscountSchema,
  InvoiceStatus,
  QuoteStatus,
  RefundMethod,
  SettlementKind,
} from './schemas.js'

export const invoicingApi = contract('invoicing', 1, {
  title: 'Facturation',
  description: 'Devis, factures, règlements et leurs documents.',
  tags: {
    quotes: { title: 'Devis' },
    invoices: { title: 'Factures' },
    settlements: { title: 'Règlements' },
    documents: { title: 'Documents' },
    refunds: { title: 'Remboursements' },
  },
})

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

export const settlementsTable = invoicingApi.table('billing_settlements', {
  amountMinor: field.bigint(),
  availableMinor: field.bigint(),
  context: field.ref().optional(),
  currency: field.string(),
  id: field.id(),
  kind: field.enum(SettlementKind.options),
  number: field.string().optional(),
  paymentId: field.string({ unique: true }),
  receivedAt: field.timestamp({ index: true }),
  recipient: field.ref({ index: true }),
})

export const allocationsTable = invoicingApi.table(
  'billing_allocations',
  {
    amountMinor: field.bigint(),
    id: field.id(),
    invoiceId: field.string({ index: true }),
    settlementId: field.string({ index: true }),
  },
  { indexes: [{ fields: ['settlementId', 'invoiceId'], unique: true }] },
)

export const refundsTable = invoicingApi.table('billing_refunds', {
  amountMinor: field.bigint(),
  currency: field.string(),
  id: field.id(),
  invoiceId: field.string({ index: true }).optional(),
  method: field.enum(RefundMethod.options),
  number: field.string(),
  reason: field.string(),
  recipient: field.ref({ index: true }),
  reference: field.string().optional(),
  refundedAt: field.timestamp({ index: true }),
  settlementId: field.string({ index: true }).optional(),
})

export const documentsTable = invoicingApi.table(
  'billing_documents',
  {
    content: field.json(z.record(z.string(), z.unknown())),
    contentHash: field.string(),
    documentId: field.string({ index: true }),
    documentType: field.enum([
      'invoice',
      'quote',
      'receipt',
      'credit-note',
      'debit-note',
      'refund',
    ]),
    id: field.id(),
    state: field.enum(['open', 'paid', 'voided']),
    version: field.integer(),
  },
  { indexes: [{ fields: ['documentId', 'documentType', 'version'], unique: true }] },
)

export const documentFilesTable = invoicingApi.table(
  'billing_document_files',
  {
    copy: field.integer(),
    documentRowId: field.string({ index: true }),
    fileHash: field.string(),
    id: field.id(),
    producedAt: field.timestamp(),
    size: field.integer(),
    storageKey: field.string(),
    templateVersion: field.string(),
  },
  { indexes: [{ fields: ['documentRowId', 'copy'], unique: true }] },
)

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
  refundsTable,
  invoicesTable,
  linesTable,
  taxesTable,
  adjustmentsTable,
  quotesTable,
  settlementsTable,
  allocationsTable,
  documentsTable,
  documentFilesTable,
  sequencesTable,
  operationsTable,
] as const
