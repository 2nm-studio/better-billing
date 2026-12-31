// Généré par Better Billing : une nouvelle génération réécrit ce fichier.
import { sql } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

export const shop_invoices = pgTable('shop_invoices', {
  id: text('id').primaryKey(),
  recipientId: text('recipient_id').notNull(),
  status: text('status').notNull(),
})

export const shop_journal = pgTable('shop_journal', {
  id: text('id').primaryKey(),
  saleId: text('sale_id').notNull(),
})

export const billing_payments = pgTable('billing_payments', {
  amountMinor: text('amount_minor').notNull(),
  id: text('id').primaryKey(),
  note: text('note'),
  orderId: text('order_id').notNull(),
  status: text('status').notNull(),
})

export const ledger_lines = pgTable('ledger_lines', {
  id: text('id').primaryKey(),
  note: text('note'),
  orderId: text('order_id').notNull(),
  quantity: integer('quantity'),
  urgent: boolean('urgent'),
})

export const shop_orders = pgTable('shop_orders', {
  id: text('id').primaryKey(),
  reference: text('reference').notNull(),
  channel: text('channel').notNull().default('web'),
  terminal: text('terminal'),
  internalRef: text('internal_ref'),
  source: text('source').notNull().default('app'),
  stamp: text('stamp'),
})

export const shop_receipts = pgTable(
  'shop_receipts',
  {
    id: text('id').primaryKey(),
    number: text('number').notNull().unique(),
    orderId: text('order_id')
      .notNull()
      .references(() => shop_orders.id, { onDelete: 'restrict' }),
    previousId: text('previous_id').references((): AnyPgColumn => shop_receipts.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [index('shop_receipts_order_id_index').on(table.orderId)],
)

export const shop_receipt_lines = pgTable(
  'shop_receipt_lines',
  {
    id: text('id').primaryKey(),
    position: integer('position').notNull(),
    receiptId: text('receipt_id')
      .notNull()
      .references(() => shop_receipts.id, { onDelete: 'cascade' }),
  },
  (table) => [
    uniqueIndex('shop_receipt_lines_receipt_id_position_unique').on(
      table.receiptId,
      table.position,
    ),
  ],
)

export const shop_renewals = pgTable(
  'shop_renewals',
  {
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    credit: bigint('credit', { mode: 'bigint' }).notNull().default(sql`0`),
    customerType: text('customer_type').notNull(),
    customerId: text('customer_id').notNull(),
    details: jsonb('details'),
    dueOn: date('due_on', { mode: 'string' }).notNull(),
    id: text('id').primaryKey(),
    issuedAt: timestamp('issued_at', { precision: 3 }).notNull(),
    mandateType: text('mandate_type'),
    mandateId: text('mandate_id'),
    openedAt: timestamp('opened_at', { precision: 3 })
      .notNull()
      .default(new Date('2026-01-01T00:00:00.000Z')),
    paidAt: timestamp('paid_at', { precision: 3 }),
    since: date('since', { mode: 'string' }).notNull().default('2026-01-01'),
    tags: jsonb('tags').notNull(),
  },
  (table) => [
    index('shop_renewals_amount_index').on(table.amount),
    index('shop_renewals_customer_type_customer_id_index').on(table.customerType, table.customerId),
    index('shop_renewals_due_on_index').on(table.dueOn),
    uniqueIndex('shop_renewals_mandate_type_mandate_id_unique').on(
      table.mandateType,
      table.mandateId,
    ),
  ],
)

export const shop_sales = pgTable('shop_sales', {
  id: text('id').primaryKey(),
  status: text('status').notNull(),
})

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
