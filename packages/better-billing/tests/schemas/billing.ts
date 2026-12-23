// Généré par Better Billing : une nouvelle génération réécrit ce fichier.
import { boolean, integer, pgTable, text } from 'drizzle-orm/pg-core'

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
