// Généré par Better Billing : une nouvelle génération réécrit ce fichier.
import {
  bigint,
  boolean,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

export const billing_audit_entries = pgTable(
  'billing_audit_entries',
  {
    actionId: text('action_id').notNull(),
    actorId: text('actor_id'),
    actorType: text('actor_type'),
    effect: text('effect').notNull(),
    errorCode: text('error_code'),
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    metadata: jsonb('metadata'),
    operation: text('operation').notNull(),
    origin: text('origin').notNull(),
    outcome: text('outcome').notNull(),
    targetId: text('target_id'),
    targetType: text('target_type'),
    time: timestamp('time', { precision: 3 }).notNull(),
  },
  (table) => [
    index('billing_audit_entries_action_id_index').on(table.actionId),
    index('billing_audit_entries_actor_id_index').on(table.actorId),
    index('billing_audit_entries_operation_index').on(table.operation),
    index('billing_audit_entries_target_id_index').on(table.targetId),
    index('billing_audit_entries_time_index').on(table.time),
  ],
)

export const billing_products = pgTable(
  'billing_products',
  {
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    id: text('id').primaryKey(),
    key: text('key').notNull().unique(),
    kind: text('kind').notNull(),
    name: text('name').notNull(),
    status: text('status').notNull(),
    updatedAt: timestamp('updated_at', { precision: 3 }).notNull(),
  },
  (table) => [index('billing_products_status_index').on(table.status)],
)

export const billing_features = pgTable(
  'billing_features',
  {
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    id: text('id').primaryKey(),
    key: text('key').notNull(),
    name: text('name'),
    productId: text('product_id')
      .notNull()
      .references(() => billing_products.id, { onDelete: 'restrict' }),
    type: text('type').notNull(),
    unit: text('unit'),
  },
  (table) => [
    index('billing_features_product_id_index').on(table.productId),
    uniqueIndex('billing_features_product_id_key_unique').on(table.productId, table.key),
  ],
)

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

export const billing_payments = pgTable(
  'billing_payments',
  {
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    currency: text('currency').notNull(),
    decidedAt: timestamp('decided_at', { precision: 3 }),
    id: text('id').primaryKey(),
    payerId: text('payer_id').notNull(),
    payerType: text('payer_type').notNull(),
    status: text('status').notNull(),
    targetId: text('target_id').notNull(),
    targetType: text('target_type').notNull(),
  },
  (table) => [
    index('billing_payments_status_index').on(table.status),
    index('billing_payments_target_type_target_id_index').on(table.targetType, table.targetId),
    index('billing_payments_payer_type_payer_id_index').on(table.payerType, table.payerId),
  ],
)

export const billing_payment_attempts = pgTable(
  'billing_payment_attempts',
  {
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    decidedAt: timestamp('decided_at', { precision: 3 }),
    id: text('id').primaryKey(),
    method: text('method'),
    note: text('note'),
    position: integer('position').notNull(),
    paymentId: text('payment_id')
      .notNull()
      .references(() => billing_payments.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerStatus: text('provider_status').notNull(),
    reference: text('reference'),
    status: text('status').notNull(),
  },
  (table) => [
    index('billing_payment_attempts_payment_id_index').on(table.paymentId),
    index('billing_payment_attempts_provider_index').on(table.provider),
  ],
)

export const billing_payment_transitions = pgTable(
  'billing_payment_transitions',
  {
    at: timestamp('at', { precision: 3 }).notNull(),
    attemptId: text('attempt_id').notNull(),
    fromStatus: text('from_status'),
    id: text('id').primaryKey(),
    note: text('note'),
    position: integer('position').notNull(),
    status: text('status').notNull(),
    toStatus: text('to_status').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'billing_payment_transitions_attempt_id_billing_paym_a46bd8cc_fk',
      columns: [table.attemptId],
      foreignColumns: [billing_payment_attempts.id],
    }).onDelete('cascade'),
    index('billing_payment_transitions_attempt_id_index').on(table.attemptId),
  ],
)

export const billing_refunds = pgTable(
  'billing_refunds',
  {
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull(),
    id: text('id').primaryKey(),
    invoiceId: text('invoice_id'),
    method: text('method').notNull(),
    number: text('number').notNull(),
    reason: text('reason').notNull(),
    recipientType: text('recipient_type').notNull(),
    recipientId: text('recipient_id').notNull(),
    reference: text('reference'),
    refundedAt: timestamp('refunded_at', { precision: 3 }).notNull(),
    settlementId: text('settlement_id'),
  },
  (table) => [
    index('billing_refunds_invoice_id_index').on(table.invoiceId),
    index('billing_refunds_recipient_type_recipient_id_index').on(
      table.recipientType,
      table.recipientId,
    ),
    index('billing_refunds_refunded_at_index').on(table.refundedAt),
    index('billing_refunds_settlement_id_index').on(table.settlementId),
  ],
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
    templateName: text('template_name').notNull(),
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

export const billing_checkout_sessions = pgTable('billing_checkout_sessions', {
  amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
  cancelledAt: timestamp('cancelled_at', { precision: 3 }),
  createdAt: timestamp('created_at', { precision: 3 }).notNull(),
  currency: text('currency').notNull(),
  expiresAt: timestamp('expires_at', { precision: 3 }).notNull(),
  id: text('id').primaryKey(),
  partial: jsonb('partial'),
  payerId: text('payer_id').notNull(),
  payerType: text('payer_type').notNull(),
  returnUrl: text('return_url'),
  targetId: text('target_id').notNull(),
  targetType: text('target_type').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
})

export const billing_seat_pools = pgTable(
  'billing_seat_pools',
  {
    assignment: text('assignment').notNull(),
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    customerType: text('customer_type').notNull(),
    customerId: text('customer_id').notNull(),
    id: text('id').primaryKey(),
    reassignment: text('reassignment').notNull(),
    source: text('source').notNull().unique(),
  },
  (table) => [
    index('billing_seat_pools_created_at_index').on(table.createdAt),
    index('billing_seat_pools_customer_type_customer_id_index').on(
      table.customerType,
      table.customerId,
    ),
  ],
)

export const billing_assignments = pgTable(
  'billing_assignments',
  {
    assignedAt: timestamp('assigned_at', { precision: 3 }).notNull(),
    holderType: text('holder_type').notNull(),
    holderId: text('holder_id').notNull(),
    holderKey: text('holder_key').unique(),
    id: text('id').primaryKey(),
    poolId: text('pool_id')
      .notNull()
      .references(() => billing_seat_pools.id, { onDelete: 'restrict' }),
    releasedAt: timestamp('released_at', { precision: 3 }),
    seat: integer('seat').notNull(),
    seatKey: text('seat_key').unique(),
  },
  (table) => [index('billing_assignments_pool_id_index').on(table.poolId)],
)

export const billing_beneficiaries = pgTable(
  'billing_beneficiaries',
  {
    customerType: text('customer_type').notNull(),
    customerId: text('customer_id').notNull(),
    id: text('id').primaryKey(),
    key: text('key').notNull().unique(),
    personType: text('person_type').notNull(),
    personId: text('person_id').notNull(),
    position: integer('position').notNull(),
    removedAt: timestamp('removed_at', { precision: 3 }),
  },
  (table) => [
    index('billing_beneficiaries_customer_type_customer_id_index').on(
      table.customerType,
      table.customerId,
    ),
  ],
)

export const billing_grants = pgTable(
  'billing_grants',
  {
    anchorAt: timestamp('anchor_at', { precision: 3 }).notNull(),
    beneficiaryType: text('beneficiary_type'),
    beneficiaryId: text('beneficiary_id'),
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    customerType: text('customer_type').notNull(),
    customerId: text('customer_id').notNull(),
    endsAt: timestamp('ends_at', { precision: 3 }),
    firstSeat: integer('first_seat').notNull(),
    id: text('id').primaryKey(),
    poolId: text('pool_id'),
    seats: integer('seats').notNull(),
    source: text('source').notNull(),
    sourceKey: text('source_key').notNull().unique(),
    startsAt: timestamp('starts_at', { precision: 3 }).notNull(),
  },
  (table) => [
    index('billing_grants_customer_type_customer_id_index').on(
      table.customerType,
      table.customerId,
    ),
    index('billing_grants_pool_id_index').on(table.poolId),
    index('billing_grants_source_index').on(table.source),
  ],
)

export const billing_grant_values = pgTable(
  'billing_grant_values',
  {
    allocation: text('allocation'),
    beyondCurrency: text('beyond_currency'),
    beyondMinor: bigint('beyond_minor', { mode: 'bigint' }),
    featureKey: text('feature_key'),
    grantId: text('grant_id')
      .notNull()
      .references(() => billing_grants.id, { onDelete: 'restrict' }),
    id: text('id').primaryKey(),
    productKey: text('product_key').notNull(),
    reset: text('reset'),
    resetCount: integer('reset_count'),
    type: text('type'),
    value: text('value'),
  },
  (table) => [index('billing_grant_values_grant_id_index').on(table.grantId)],
)

export const billing_counters = pgTable(
  'billing_counters',
  {
    counterKey: text('counter_key').notNull().unique(),
    feature: text('feature').notNull(),
    id: text('id').primaryKey(),
    scope: text('scope').notNull(),
    used: bigint('used', { mode: 'bigint' }).notNull(),
  },
  (table) => [index('billing_counters_scope_index').on(table.scope)],
)

export const billing_consumptions = pgTable(
  'billing_consumptions',
  {
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    asked: bigint('asked', { mode: 'bigint' }).notNull(),
    beneficiaryType: text('beneficiary_type'),
    beneficiaryId: text('beneficiary_id'),
    claimId: text('claim_id'),
    counterId: text('counter_id').notNull(),
    currency: text('currency'),
    over: bigint('over', { mode: 'bigint' }),
    source: text('source'),
    unitMinor: bigint('unit_minor', { mode: 'bigint' }),
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    customerType: text('customer_type').notNull(),
    customerId: text('customer_id').notNull(),
    featureKey: text('feature_key').notNull(),
    id: text('id').primaryKey(),
    lineKey: text('line_key').notNull().unique(),
    operationKey: text('operation_key').notNull(),
    position: integer('position').notNull(),
    productKey: text('product_key').notNull(),
    status: text('status').notNull(),
    type: text('type').notNull(),
  },
  (table) => [
    index('billing_consumptions_claim_id_index').on(table.claimId),
    index('billing_consumptions_source_index').on(table.source),
    index('billing_consumptions_created_at_index').on(table.createdAt),
    index('billing_consumptions_customer_type_customer_id_index').on(
      table.customerType,
      table.customerId,
    ),
    index('billing_consumptions_operation_key_index').on(table.operationKey),
  ],
)

export const billing_plans = pgTable(
  'billing_plans',
  {
    archivedAt: timestamp('archived_at', { precision: 3 }),
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    id: text('id').primaryKey(),
    isDefault: boolean('is_default'),
    name: text('name').notNull(),
    status: text('status').notNull(),
    visibility: text('visibility').notNull(),
  },
  (table) => [
    index('billing_plans_created_at_index').on(table.createdAt),
    index('billing_plans_status_index').on(table.status),
    index('billing_plans_visibility_index').on(table.visibility),
  ],
)

export const billing_plan_versions = pgTable(
  'billing_plan_versions',
  {
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    assignment: text('assignment').notNull(),
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    currency: text('currency').notNull(),
    everyCount: integer('every_count').notNull(),
    everyUnit: text('every_unit').notNull(),
    existingSubscribers: text('existing_subscribers').notNull(),
    fallbackPlanId: text('fallback_plan_id'),
    id: text('id').primaryKey(),
    number: integer('number').notNull(),
    per: text('per'),
    planId: text('plan_id')
      .notNull()
      .references(() => billing_plans.id, { onDelete: 'restrict' }),
    reassignment: text('reassignment').notNull(),
    trialCount: integer('trial_count'),
    trialAtEnd: text('trial_at_end'),
    trialUnit: text('trial_unit'),
  },
  (table) => [
    index('billing_plan_versions_plan_id_index').on(table.planId),
    uniqueIndex('billing_plan_versions_plan_id_number_unique').on(table.planId, table.number),
  ],
)

export const billing_plan_version_products = pgTable(
  'billing_plan_version_products',
  {
    id: text('id').primaryKey(),
    planVersionId: text('plan_version_id').notNull(),
    productKey: text('product_key').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'billing_plan_version_products_plan_version_id_billi_5a383f95_fk',
      columns: [table.planVersionId],
      foreignColumns: [billing_plan_versions.id],
    }).onDelete('restrict'),
    index('billing_plan_version_products_plan_version_id_index').on(table.planVersionId),
    uniqueIndex('billing_plan_version_products_plan_version_id_p_4ca5be4d_unique').on(
      table.planVersionId,
      table.productKey,
    ),
  ],
)

export const billing_plan_version_durations = pgTable(
  'billing_plan_version_durations',
  {
    count: integer('count').notNull(),
    discountType: text('discount_type'),
    discountValue: bigint('discount_value', { mode: 'bigint' }),
    id: text('id').primaryKey(),
    installments: text('installments'),
    planVersionId: text('plan_version_id').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'billing_plan_version_durations_plan_version_id_bill_2e901156_fk',
      columns: [table.planVersionId],
      foreignColumns: [billing_plan_versions.id],
    }).onDelete('restrict'),
    index('billing_plan_version_durations_plan_version_id_index').on(table.planVersionId),
    uniqueIndex('billing_plan_version_durations_plan_version_id_count_unique').on(
      table.planVersionId,
      table.count,
    ),
  ],
)

export const billing_plan_version_features = pgTable(
  'billing_plan_version_features',
  {
    allocation: text('allocation').notNull(),
    beyondMinor: bigint('beyond_minor', { mode: 'bigint' }),
    featureKey: text('feature_key').notNull(),
    id: text('id').primaryKey(),
    planVersionId: text('plan_version_id').notNull(),
    productKey: text('product_key').notNull(),
    reset: text('reset'),
    type: text('type').notNull(),
    value: text('value').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'billing_plan_version_features_plan_version_id_billi_54d9d764_fk',
      columns: [table.planVersionId],
      foreignColumns: [billing_plan_versions.id],
    }).onDelete('restrict'),
    index('billing_plan_version_features_plan_version_id_index').on(table.planVersionId),
    uniqueIndex('billing_plan_version_features_plan_version_id_p_50cca28f_unique').on(
      table.planVersionId,
      table.productKey,
      table.featureKey,
    ),
  ],
)

export const billing_plan_trial_features = pgTable(
  'billing_plan_trial_features',
  {
    allocation: text('allocation').notNull(),
    featureKey: text('feature_key').notNull(),
    id: text('id').primaryKey(),
    planVersionId: text('plan_version_id').notNull(),
    productKey: text('product_key').notNull(),
    reset: text('reset'),
    type: text('type').notNull(),
    value: text('value').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'billing_plan_trial_features_plan_version_id_billing_b85029a8_fk',
      columns: [table.planVersionId],
      foreignColumns: [billing_plan_versions.id],
    }).onDelete('restrict'),
    index('billing_plan_trial_features_plan_version_id_index').on(table.planVersionId),
    uniqueIndex('billing_plan_trial_features_plan_version_id_pro_7176b9cb_unique').on(
      table.planVersionId,
      table.productKey,
      table.featureKey,
    ),
  ],
)

export const billing_trials = pgTable('billing_trials', {
  createdAt: timestamp('created_at', { precision: 3 }).notNull(),
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  subscriptionId: text('subscription_id').notNull(),
})

export const billing_subscriptions = pgTable(
  'billing_subscriptions',
  {
    anchorDay: integer('anchor_day'),
    cancelledAt: timestamp('cancelled_at', { precision: 3 }),
    commitmentCreditMinor: bigint('commitment_credit_minor', { mode: 'bigint' }),
    commitmentPaid: integer('commitment_paid'),
    commitmentPaidMinor: bigint('commitment_paid_minor', { mode: 'bigint' }),
    commitmentTotalMinor: bigint('commitment_total_minor', { mode: 'bigint' }),
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    duration: integer('duration'),
    id: text('id').primaryKey(),
    installments: integer('installments'),
    endedAt: timestamp('ended_at', { precision: 3 }),
    nextDuration: integer('next_duration'),
    nextInstallments: integer('next_installments'),
    nextPlanId: text('next_plan_id'),
    nextVersionId: text('next_version_id'),
    nextQuantity: integer('next_quantity'),
    paidUntil: timestamp('paid_until', { precision: 3 }),
    planVersionId: text('plan_version_id').notNull(),
    quantity: integer('quantity').notNull(),
    subscriberType: text('subscriber_type').notNull(),
    subscriberId: text('subscriber_id').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'billing_subscriptions_plan_version_id_billing_plan__920cb94c_fk',
      columns: [table.planVersionId],
      foreignColumns: [billing_plan_versions.id],
    }).onDelete('restrict'),
    index('billing_subscriptions_created_at_index').on(table.createdAt),
    index('billing_subscriptions_paid_until_index').on(table.paidUntil),
    index('billing_subscriptions_plan_version_id_index').on(table.planVersionId),
    index('billing_subscriptions_subscriber_type_subscriber_id_index').on(
      table.subscriberType,
      table.subscriberId,
    ),
  ],
)

export const billing_periods = pgTable(
  'billing_periods',
  {
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    claimId: text('claim_id').unique(),
    commitmentCreditMinor: bigint('commitment_credit_minor', { mode: 'bigint' }),
    commitmentTotalMinor: bigint('commitment_total_minor', { mode: 'bigint' }),
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    creditMinor: bigint('credit_minor', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull(),
    discountMinor: bigint('discount_minor', { mode: 'bigint' }),
    duration: integer('duration'),
    dueKey: text('due_key').unique(),
    endsAt: timestamp('ends_at', { precision: 3 }),
    id: text('id').primaryKey(),
    installmentCount: integer('installment_count'),
    installmentIndex: integer('installment_index'),
    kind: text('kind').notNull(),
    paymentReference: text('payment_reference'),
    planVersionId: text('plan_version_id')
      .notNull()
      .references(() => billing_plan_versions.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    startsAt: timestamp('starts_at', { precision: 3 }),
    status: text('status').notNull(),
    subscriptionId: text('subscription_id')
      .notNull()
      .references(() => billing_subscriptions.id, { onDelete: 'restrict' }),
  },
  (table) => [
    index('billing_periods_plan_version_id_index').on(table.planVersionId),
    index('billing_periods_subscription_id_index').on(table.subscriptionId),
  ],
)

export const billing_offers = pgTable(
  'billing_offers',
  {
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    id: text('id').primaryKey(),
    planVersionId: text('plan_version_id')
      .notNull()
      .references(() => billing_plan_versions.id, { onDelete: 'restrict' }),
    status: text('status').notNull(),
    subscriberType: text('subscriber_type').notNull(),
    subscriberId: text('subscriber_id').notNull(),
    subscriptionId: text('subscription_id'),
    validUntil: timestamp('valid_until', { precision: 3 }).notNull(),
  },
  (table) => [
    index('billing_offers_created_at_index').on(table.createdAt),
    index('billing_offers_plan_version_id_index').on(table.planVersionId),
    index('billing_offers_subscriber_type_subscriber_id_index').on(
      table.subscriberType,
      table.subscriberId,
    ),
  ],
)

export const billing_webhook_calls = pgTable(
  'billing_webhook_calls',
  {
    error: text('error'),
    id: text('id').primaryKey(),
    key: text('key').notNull(),
    path: text('path').notNull(),
    processedAt: timestamp('processed_at', { precision: 3 }),
    receivedAt: timestamp('received_at', { precision: 3 }).notNull(),
    reply: jsonb('reply'),
    request: jsonb('request').notNull(),
    status: text('status').notNull(),
    tries: integer('tries').notNull(),
  },
  (table) => [
    uniqueIndex('billing_webhook_calls_key_unique').on(table.key),
    index('billing_webhook_calls_status_index').on(table.status),
  ],
)

export const billing_webhook_destinations = pgTable('billing_webhook_destinations', {
  active: boolean('active').notNull(),
  createdAt: timestamp('created_at', { precision: 3 }).notNull(),
  id: text('id').primaryKey(),
  url: text('url').notNull(),
})

export const billing_webhook_destination_events = pgTable(
  'billing_webhook_destination_events',
  {
    destinationId: text('destination_id').notNull(),
    eventType: text('event_type').notNull(),
    id: text('id').primaryKey(),
  },
  (table) => [
    foreignKey({
      name: 'billing_webhook_destination_events_destination_id_b_ea6b711e_fk',
      columns: [table.destinationId],
      foreignColumns: [billing_webhook_destinations.id],
    }).onDelete('cascade'),
    index('billing_webhook_destination_events_event_type_index').on(table.eventType),
    uniqueIndex('billing_webhook_destination_events_destination__462497b4_unique').on(
      table.destinationId,
      table.eventType,
    ),
  ],
)

export const billing_webhook_dispatches = pgTable(
  'billing_webhook_dispatches',
  {
    createdAt: timestamp('created_at', { precision: 3 }).notNull(),
    destinationId: text('destination_id').notNull(),
    eventId: text('event_id').notNull(),
    eventType: text('event_type').notNull(),
    id: text('id').primaryKey(),
    lastError: text('last_error'),
    nextTryAt: timestamp('next_try_at', { precision: 3 }).notNull(),
    payload: jsonb('payload').notNull(),
    responseStatus: integer('response_status'),
    sentAt: timestamp('sent_at', { precision: 3 }),
    status: text('status').notNull(),
    tries: integer('tries').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'billing_webhook_dispatches_destination_id_billing_w_0c33690c_fk',
      columns: [table.destinationId],
      foreignColumns: [billing_webhook_destinations.id],
    }).onDelete('cascade'),
    uniqueIndex('billing_webhook_dispatches_destination_id_event_id_unique').on(
      table.destinationId,
      table.eventId,
    ),
    index('billing_webhook_dispatches_status_index').on(table.status),
  ],
)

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
