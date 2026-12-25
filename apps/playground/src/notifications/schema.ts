// Généré par Better Billing : une nouvelle génération réécrit ce fichier.
import { index, integer, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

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
