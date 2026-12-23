// L'application d'un projet à part : elle ne connaît que les paquets installés.
import { createBilling } from '@2nm-studio/better-billing'
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { digest } from '@2nm-studio/better-billing-digest'
import { drizzleDigest } from '@2nm-studio/better-billing-digest/drizzle'
import { notes } from '@2nm-studio/better-billing-notes'
import { PGlite } from '@electric-sql/pglite'
import { integer, pgTable, text } from 'drizzle-orm/pg-core'
import { drizzle } from 'drizzle-orm/pglite'

const counter = (name) =>
  pgTable(name, {
    id: text('id').primaryKey(),
    name: text('name').notNull().unique(),
    value: integer('value').notNull(),
  })

const schema = {
  billing_event_counters: counter('billing_event_counters'),
  billing_event_cursors: pgTable('billing_event_cursors', {
    consumer: text('consumer').notNull().unique(),
    id: text('id').primaryKey(),
    lockedUntil: text('locked_until').notNull(),
    position: integer('position').notNull(),
  }),
  billing_event_failures: pgTable('billing_event_failures', {
    attempts: integer('attempts').notNull(),
    consumer: text('consumer').notNull(),
    error: text('error').notNull(),
    eventId: text('event_id').notNull(),
    id: text('id').primaryKey(),
    position: integer('position').notNull(),
    retryAt: text('retry_at').notNull(),
    subject: text('subject'),
  }),
  billing_events: pgTable('billing_events', {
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
  }),
  billing_turns: counter('billing_turns'),
  digest_entries: pgTable('digest_entries', {
    id: text('id').primaryKey(),
    note: text('note').notNull(),
  }),
}

const client = new PGlite('memory://')
await client.exec(`
  create table billing_turns (id text primary key, name text not null unique, value integer not null);
  create table billing_event_counters (id text primary key, name text not null unique, value integer not null);
  create table billing_event_cursors (consumer text not null unique, id text primary key,
    locked_until text not null, position integer not null);
  create table billing_event_failures (attempts integer not null, consumer text not null,
    error text not null, event_id text not null, id text primary key, position integer not null,
    retry_at text not null, subject text, unique (consumer, event_id));
  create table billing_events (auth_id text, auth_type text, causation_id text, data text not null,
    id text primary key, position integer not null unique, source text not null, subject text,
    time text not null, type text not null);
  create index billing_events_type_index on billing_events (type);
  create table digest_entries (id text primary key, note text not null);
`)

const billing = createBilling({
  database: drizzleAdapter(drizzle(client, { schema }), { provider: 'pg', schema }),
  plugins: [digest({ repository: { drizzle: drizzleDigest } }), notes()],
})

await billing.notes.add({ style: 'plain', text: 'appeler Awa' })
await billing.notes.add({ style: 'plain', text: 'relancer Paul' })
await billing.notes.add({ style: 'plain', text: 'appeler Awa' })

process.stdout.write(
  JSON.stringify({
    mostNoted: await billing.digest.mostNoted({}),
    summary: await billing.digest.summary({}),
  }),
)
