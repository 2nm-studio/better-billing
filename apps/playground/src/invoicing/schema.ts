// Généré par Better Billing : une nouvelle génération réécrit ce fichier.
import {
  bigint,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

export const billing_notifications = pgTable(
  'billing_notifications',
  {
    attempts: integer('attempts').notNull(),
    channel: text('channel').notNull(),
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    error: text('error'),
    id: text('id').primaryKey(),
    key: text('key').notNull().unique(),
    lockedUntil: timestamp('locked_until', { precision: 3 }),
    message: text('message').notNull(),
    providerId: text('provider_id'),
    sentAt: timestamp('sent_at', { precision: 3 }),
    status: text('status').notNull(),
    to: text('to').notNull(),
  },
  (table) => [index('billing_notifications_status_index').on(table.status)],
)

export const billing_invoices = pgTable(
  'billing_invoices',
  {
    contextType: text('context_type'),
    contextId: text('context_id'),
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    creditedMinor: bigint('credited_minor', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull(),
    debitedMinor: bigint('debited_minor', { mode: 'bigint' }).notNull(),
    discount: jsonb('discount'),
    discountMinor: bigint('discount_minor', { mode: 'bigint' }).notNull(),
    dueMinor: bigint('due_minor', { mode: 'bigint' }).notNull(),
    dueOn: date('due_on', { mode: 'string' }),
    grossMinor: bigint('gross_minor', { mode: 'bigint' }).notNull(),
    id: text('id').primaryKey(),
    issuedAt: timestamp('issued_at', { precision: 3 }),
    issuerType: text('issuer_type').notNull(),
    issuerId: text('issuer_id').notNull(),
    issuerDetails: jsonb('issuer_details'),
    netMinor: bigint('net_minor', { mode: 'bigint' }).notNull(),
    number: text('number'),
    overpaidMinor: bigint('overpaid_minor', { mode: 'bigint' }).notNull(),
    paidMinor: bigint('paid_minor', { mode: 'bigint' }).notNull(),
    recipientType: text('recipient_type').notNull(),
    recipientId: text('recipient_id').notNull(),
    recipientDetails: jsonb('recipient_details'),
    replacedById: text('replaced_by_id'),
    status: text('status').notNull(),
    taxMinor: bigint('tax_minor', { mode: 'bigint' }).notNull(),
    totalMinor: bigint('total_minor', { mode: 'bigint' }).notNull(),
  },
  (table) => [
    index('billing_invoices_context_type_context_id_index').on(table.contextType, table.contextId),
    index('billing_invoices_created_at_index').on(table.createdAt),
    index('billing_invoices_due_on_index').on(table.dueOn),
    index('billing_invoices_issuer_type_issuer_id_index').on(table.issuerType, table.issuerId),
    index('billing_invoices_number_index').on(table.number),
    index('billing_invoices_recipient_type_recipient_id_index').on(
      table.recipientType,
      table.recipientId,
    ),
    index('billing_invoices_status_index').on(table.status),
  ],
)

export const billing_document_lines = pgTable(
  'billing_document_lines',
  {
    description: text('description').notNull(),
    discount: jsonb('discount'),
    discountMinor: bigint('discount_minor', { mode: 'bigint' }).notNull(),
    documentId: text('document_id').notNull(),
    documentType: text('document_type').notNull(),
    dueMinor: bigint('due_minor', { mode: 'bigint' }).notNull(),
    grossMinor: bigint('gross_minor', { mode: 'bigint' }).notNull(),
    id: text('id').primaryKey(),
    netMinor: bigint('net_minor', { mode: 'bigint' }).notNull(),
    position: integer('position').notNull(),
    quantity: integer('quantity').notNull(),
    sharedDiscountMinor: bigint('shared_discount_minor', { mode: 'bigint' }).notNull(),
    sourceType: text('source_type'),
    sourceId: text('source_id'),
    taxMinor: bigint('tax_minor', { mode: 'bigint' }).notNull(),
    totalMinor: bigint('total_minor', { mode: 'bigint' }).notNull(),
    unitAmountMinor: bigint('unit_amount_minor', { mode: 'bigint' }).notNull(),
  },
  (table) => [index('billing_document_lines_document_id_index').on(table.documentId)],
)

export const billing_document_taxes = pgTable(
  'billing_document_taxes',
  {
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    baseMinor: bigint('base_minor', { mode: 'bigint' }).notNull(),
    code: text('code').notNull(),
    documentId: text('document_id').notNull(),
    documentType: text('document_type').notNull(),
    id: text('id').primaryKey(),
    label: text('label').notNull(),
    lineId: text('line_id').notNull(),
    position: integer('position').notNull(),
    rateBp: integer('rate_bp').notNull(),
    scope: text('scope').notNull(),
  },
  (table) => [index('billing_document_taxes_document_id_index').on(table.documentId)],
)

export const billing_adjustments = pgTable(
  'billing_adjustments',
  {
    discountMinor: bigint('discount_minor', { mode: 'bigint' }).notNull(),
    grossMinor: bigint('gross_minor', { mode: 'bigint' }).notNull(),
    id: text('id').primaryKey(),
    invoiceId: text('invoice_id').notNull(),
    issuedAt: timestamp('issued_at', { precision: 3 }).notNull(),
    kind: text('kind').notNull(),
    netMinor: bigint('net_minor', { mode: 'bigint' }).notNull(),
    number: text('number').notNull(),
    reason: text('reason').notNull(),
    taxMinor: bigint('tax_minor', { mode: 'bigint' }).notNull(),
    totalMinor: bigint('total_minor', { mode: 'bigint' }).notNull(),
  },
  (table) => [index('billing_adjustments_invoice_id_index').on(table.invoiceId)],
)

export const billing_quotes = pgTable(
  'billing_quotes',
  {
    contextType: text('context_type'),
    contextId: text('context_id'),
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    currency: text('currency').notNull(),
    discount: jsonb('discount'),
    discountMinor: bigint('discount_minor', { mode: 'bigint' }).notNull(),
    grossMinor: bigint('gross_minor', { mode: 'bigint' }).notNull(),
    id: text('id').primaryKey(),
    invoiceId: text('invoice_id'),
    issuedAt: timestamp('issued_at', { precision: 3 }),
    issuerType: text('issuer_type').notNull(),
    issuerId: text('issuer_id').notNull(),
    issuerDetails: jsonb('issuer_details'),
    netMinor: bigint('net_minor', { mode: 'bigint' }).notNull(),
    number: text('number'),
    recipientType: text('recipient_type').notNull(),
    recipientId: text('recipient_id').notNull(),
    recipientDetails: jsonb('recipient_details'),
    status: text('status').notNull(),
    taxMinor: bigint('tax_minor', { mode: 'bigint' }).notNull(),
    totalMinor: bigint('total_minor', { mode: 'bigint' }).notNull(),
    validUntil: date('valid_until', { mode: 'string' }),
  },
  (table) => [
    index('billing_quotes_context_type_context_id_index').on(table.contextType, table.contextId),
    index('billing_quotes_created_at_index').on(table.createdAt),
    index('billing_quotes_issuer_type_issuer_id_index').on(table.issuerType, table.issuerId),
    index('billing_quotes_number_index').on(table.number),
    index('billing_quotes_recipient_type_recipient_id_index').on(
      table.recipientType,
      table.recipientId,
    ),
    index('billing_quotes_status_index').on(table.status),
  ],
)

export const billing_settlements = pgTable(
  'billing_settlements',
  {
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    availableMinor: bigint('available_minor', { mode: 'bigint' }).notNull(),
    contextType: text('context_type'),
    contextId: text('context_id'),
    currency: text('currency').notNull(),
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    number: text('number'),
    paymentId: text('payment_id').notNull().unique(),
    receivedAt: timestamp('received_at', { precision: 3 }).notNull(),
    recipientType: text('recipient_type').notNull(),
    recipientId: text('recipient_id').notNull(),
  },
  (table) => [
    index('billing_settlements_received_at_index').on(table.receivedAt),
    index('billing_settlements_recipient_type_recipient_id_index').on(
      table.recipientType,
      table.recipientId,
    ),
  ],
)

export const billing_allocations = pgTable(
  'billing_allocations',
  {
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    id: text('id').primaryKey(),
    invoiceId: text('invoice_id').notNull(),
    settlementId: text('settlement_id').notNull(),
  },
  (table) => [
    index('billing_allocations_invoice_id_index').on(table.invoiceId),
    index('billing_allocations_settlement_id_index').on(table.settlementId),
    uniqueIndex('billing_allocations_settlement_id_invoice_id_unique').on(
      table.settlementId,
      table.invoiceId,
    ),
  ],
)

export const billing_documents = pgTable(
  'billing_documents',
  {
    content: jsonb('content').notNull(),
    contentHash: text('content_hash').notNull(),
    documentId: text('document_id').notNull(),
    documentType: text('document_type').notNull(),
    id: text('id').primaryKey(),
    state: text('state').notNull(),
    version: integer('version').notNull(),
  },
  (table) => [
    index('billing_documents_document_id_index').on(table.documentId),
    uniqueIndex('billing_documents_document_id_document_type_version_unique').on(
      table.documentId,
      table.documentType,
      table.version,
    ),
  ],
)

export const billing_document_files = pgTable(
  'billing_document_files',
  {
    copy: integer('copy').notNull(),
    documentRowId: text('document_row_id').notNull(),
    fileHash: text('file_hash').notNull(),
    id: text('id').primaryKey(),
    producedAt: timestamp('produced_at', { precision: 3 }).notNull(),
    size: integer('size').notNull(),
    storageKey: text('storage_key').notNull(),
    templateVersion: text('template_version').notNull(),
  },
  (table) => [
    index('billing_document_files_document_row_id_index').on(table.documentRowId),
    uniqueIndex('billing_document_files_document_row_id_copy_unique').on(
      table.documentRowId,
      table.copy,
    ),
  ],
)

export const billing_sequences = pgTable('billing_sequences', {
  id: text('id').primaryKey(),
  last: integer('last').notNull(),
  sequenceId: text('sequence_id').notNull().unique(),
})

export const billing_invoicing_operations = pgTable('billing_invoicing_operations', {
  command: text('command').notNull(),
  documentId: text('document_id').notNull(),
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
})

export const billing_workflow_runs = pgTable(
  'billing_workflow_runs',
  {
    anchorOn: date('anchor_on', { mode: 'string' }),
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    id: text('id').primaryKey(),
    input: jsonb('input').notNull(),
    key: text('key').notNull(),
    status: text('status').notNull(),
    version: integer('version').notNull(),
    workflow: text('workflow').notNull(),
  },
  (table) => [
    index('billing_workflow_runs_status_index').on(table.status),
    uniqueIndex('billing_workflow_runs_workflow_key_unique').on(table.workflow, table.key),
  ],
)

export const billing_workflow_steps = pgTable(
  'billing_workflow_steps',
  {
    attempts: integer('attempts').notNull(),
    doneAt: timestamp('done_at', { precision: 3 }),
    dueAt: timestamp('due_at', { precision: 3 }).notNull(),
    error: text('error'),
    id: text('id').primaryKey(),
    lockedUntil: timestamp('locked_until', { precision: 3 }),
    runId: text('run_id').notNull(),
    status: text('status').notNull(),
    step: text('step').notNull(),
  },
  (table) => [
    index('billing_workflow_steps_due_at_index').on(table.dueAt),
    index('billing_workflow_steps_run_id_index').on(table.runId),
    index('billing_workflow_steps_status_index').on(table.status),
    uniqueIndex('billing_workflow_steps_run_id_step_unique').on(table.runId, table.step),
  ],
)

export const billing_turns = pgTable('billing_turns', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  value: integer('value').notNull(),
})

export const billing_event_counters = pgTable('billing_event_counters', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  value: integer('value').notNull(),
})

export const billing_events = pgTable(
  'billing_events',
  {
    authId: text('auth_id'),
    authType: text('auth_type'),
    causationId: text('causation_id'),
    data: text('data').notNull(),
    id: text('id').primaryKey(),
    position: integer('position').notNull().unique(),
    source: text('source').notNull(),
    subject: text('subject'),
    time: text('time').notNull(),
    type: text('type').notNull(),
  },
  (table) => [index('billing_events_type_index').on(table.type)],
)

export const billing_event_cursors = pgTable('billing_event_cursors', {
  consumer: text('consumer').notNull().unique(),
  id: text('id').primaryKey(),
  lockedUntil: text('locked_until').notNull(),
  position: integer('position').notNull(),
})

export const billing_event_failures = pgTable(
  'billing_event_failures',
  {
    attempts: integer('attempts').notNull(),
    consumer: text('consumer').notNull(),
    error: text('error').notNull(),
    eventId: text('event_id').notNull(),
    id: text('id').primaryKey(),
    position: integer('position').notNull(),
    retryAt: text('retry_at').notNull(),
    subject: text('subject'),
  },
  (table) => [
    uniqueIndex('billing_event_failures_consumer_event_id_unique').on(
      table.consumer,
      table.eventId,
    ),
  ],
)
