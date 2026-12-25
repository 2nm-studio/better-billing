// La base de l'application : un PostgreSQL en mémoire, avec ses tables écrites à la main.
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { PGlite } from '@electric-sql/pglite'
import { asc } from 'drizzle-orm'
import { bigint, date, integer, jsonb, pgTable, text, timestamp, unique } from 'drizzle-orm/pg-core'
import { drizzle } from 'drizzle-orm/pglite'

const billingTurns = pgTable('billing_turns', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  value: integer('value').notNull(),
})

const billingEvents = pgTable('billing_events', {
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
})

const billingEventCounters = pgTable('billing_event_counters', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  value: integer('value').notNull(),
})

const billingEventCursors = pgTable('billing_event_cursors', {
  consumer: text('consumer').notNull().unique(),
  id: text('id').primaryKey(),
  lockedUntil: text('locked_until').notNull(),
  position: integer('position').notNull(),
})

const billingEventFailures = pgTable('billing_event_failures', {
  attempts: integer('attempts').notNull(),
  consumer: text('consumer').notNull(),
  error: text('error').notNull(),
  eventId: text('event_id').notNull(),
  id: text('id').primaryKey(),
  position: integer('position').notNull(),
  retryAt: text('retry_at').notNull(),
  subject: text('subject'),
})

const digestEntries = pgTable('digest_entries', {
  id: text('id').primaryKey(),
  note: text('note').notNull(),
})

const demoBills = pgTable('demo_bills', {
  id: text('id').primaryKey(),
  recipientId: text('recipient_id').notNull(),
  status: text('status').notNull(),
})

const demoDebts = pgTable('demo_debts', {
  amount: integer('amount').notNull(),
  client: text('client').notNull(),
  id: text('id').primaryKey(),
  reference: text('reference').notNull(),
  status: text('status').notNull(),
})

const demoRenewals = pgTable('demo_renewals', {
  amount: bigint('amount', { mode: 'bigint' }).notNull(),
  customerId: text('customer_id').notNull(),
  customerType: text('customer_type').notNull(),
  details: jsonb('details'),
  dueOn: date('due_on', { mode: 'string' }).notNull(),
  id: text('id').primaryKey(),
  issuedAt: timestamp('issued_at', { precision: 3 }).notNull(),
})

const instant = (name: string) => timestamp(name, { precision: 3 })

const billingWorkflowRuns = pgTable(
  'billing_workflow_runs',
  {
    anchorOn: date('anchor_on', { mode: 'string' }),
    createdAt: instant('created_at').notNull(),
    id: text('id').primaryKey(),
    input: jsonb('input').notNull(),
    key: text('key').notNull(),
    status: text('status').notNull(),
    version: integer('version').notNull(),
    workflow: text('workflow').notNull(),
  },
  (table) => [unique().on(table.workflow, table.key)],
)

const billingWorkflowSteps = pgTable(
  'billing_workflow_steps',
  {
    attempts: integer('attempts').notNull(),
    doneAt: instant('done_at'),
    dueAt: instant('due_at').notNull(),
    error: text('error'),
    id: text('id').primaryKey(),
    lockedUntil: instant('locked_until'),
    runId: text('run_id').notNull(),
    status: text('status').notNull(),
    step: text('step').notNull(),
  },
  (table) => [unique().on(table.runId, table.step)],
)

const billingAuditEntries = pgTable('billing_audit_entries', {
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
  time: instant('time').notNull(),
})

const billingPayments = pgTable('billing_payments', {
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  createdAt: instant('created_at').notNull(),
  currency: text('currency').notNull(),
  decidedAt: instant('decided_at'),
  id: text('id').primaryKey(),
  payerId: text('payer_id').notNull(),
  payerType: text('payer_type').notNull(),
  status: text('status').notNull(),
  targetId: text('target_id').notNull(),
  targetType: text('target_type').notNull(),
})

const billingPaymentAttempts = pgTable('billing_payment_attempts', {
  createdAt: instant('created_at').notNull(),
  decidedAt: instant('decided_at'),
  id: text('id').primaryKey(),
  method: text('method'),
  note: text('note'),
  paymentId: text('payment_id').notNull(),
  position: integer('position').notNull(),
  provider: text('provider').notNull(),
  providerStatus: text('provider_status').notNull(),
  reference: text('reference'),
  status: text('status').notNull(),
})

const billingPaymentTransitions = pgTable('billing_payment_transitions', {
  at: instant('at').notNull(),
  attemptId: text('attempt_id').notNull(),
  fromStatus: text('from_status'),
  id: text('id').primaryKey(),
  note: text('note'),
  position: integer('position').notNull(),
  status: text('status').notNull(),
  toStatus: text('to_status').notNull(),
})

const billingWebhooks = pgTable('billing_webhooks', {
  error: text('error'),
  eventId: text('event_id'),
  id: text('id').primaryKey(),
  processedAt: instant('processed_at'),
  provider: text('provider').notNull(),
  receivedAt: instant('received_at').notNull(),
  reference: text('reference'),
  request: jsonb('request').notNull(),
  status: text('status').notNull(),
  tries: integer('tries').notNull(),
})

const schema = {
  billing_webhooks: billingWebhooks,
  billing_audit_entries: billingAuditEntries,
  billing_payment_attempts: billingPaymentAttempts,
  billing_payment_transitions: billingPaymentTransitions,
  billing_payments: billingPayments,
  billing_event_counters: billingEventCounters,
  billing_event_cursors: billingEventCursors,
  billing_event_failures: billingEventFailures,
  billing_events: billingEvents,
  billing_turns: billingTurns,
  billing_workflow_runs: billingWorkflowRuns,
  billing_workflow_steps: billingWorkflowSteps,
  demo_bills: demoBills,
  demo_debts: demoDebts,
  demo_renewals: demoRenewals,
  digest_entries: digestEntries,
}

const client = new PGlite('memory://')
await client.exec(`
  create table billing_workflow_runs (
    anchor_on date,
    created_at timestamp(3) not null,
    id text primary key,
    input jsonb not null,
    key text not null,
    status text not null,
    version integer not null,
    workflow text not null,
    unique (workflow, key)
  );
  create table billing_workflow_steps (
    attempts integer not null,
    done_at timestamp(3),
    due_at timestamp(3) not null,
    error text,
    id text primary key,
    locked_until timestamp(3),
    run_id text not null,
    status text not null,
    step text not null,
    unique (run_id, step)
  );
  create table billing_turns (
    id text primary key,
    name text not null unique,
    value integer not null
  );
  create table billing_events (
    auth_id text,
    auth_type text,
    causation_id text,
    data text not null,
    id text primary key,
    position integer not null unique,
    source text not null,
    subject text,
    time text not null,
    type text not null
  );
  create index billing_events_type_index on billing_events (type);
  create table billing_event_counters (
    id text primary key,
    name text not null unique,
    value integer not null
  );
  create table billing_event_cursors (
    consumer text not null unique,
    id text primary key,
    locked_until text not null,
    position integer not null
  );
  create table billing_event_failures (
    attempts integer not null,
    consumer text not null,
    error text not null,
    event_id text not null,
    id text primary key,
    position integer not null,
    retry_at text not null,
    subject text,
    unique (consumer, event_id)
  );
  create table billing_audit_entries (
    action_id text not null,
    actor_id text,
    actor_type text,
    effect text not null,
    error_code text,
    id text primary key,
    kind text not null,
    metadata jsonb,
    operation text not null,
    origin text not null,
    outcome text not null,
    target_id text,
    target_type text,
    time timestamp(3) not null
  );
  create table billing_payments (
    amount_minor bigint not null,
    created_at timestamp(3) not null,
    currency text not null,
    decided_at timestamp(3),
    id text primary key,
    payer_id text not null,
    payer_type text not null,
    status text not null,
    target_id text not null,
    target_type text not null
  );
  create table billing_payment_attempts (
    created_at timestamp(3) not null,
    decided_at timestamp(3),
    id text primary key,
    method text,
    note text,
    payment_id text not null references billing_payments (id) on delete cascade,
    position integer not null,
    provider text not null,
    provider_status text not null,
    reference text,
    status text not null
  );
  create table billing_payment_transitions (
    at timestamp(3) not null,
    attempt_id text not null references billing_payment_attempts (id) on delete cascade,
    from_status text,
    id text primary key,
    note text,
    position integer not null,
    status text not null,
    to_status text not null
  );
  create table billing_webhooks (
    error text,
    event_id text,
    id text primary key,
    processed_at timestamp(3),
    provider text not null,
    received_at timestamp(3) not null,
    reference text,
    request jsonb not null,
    status text not null,
    tries integer not null
  );
  create table demo_bills (
    id text primary key,
    recipient_id text not null,
    status text not null
  );
  create table demo_debts (
    amount integer not null,
    client text not null,
    id text primary key,
    reference text not null,
    status text not null
  );
  create table demo_renewals (
    amount bigint not null,
    customer_id text not null,
    customer_type text not null,
    details jsonb,
    due_on date not null,
    id text primary key,
    issued_at timestamp(3) not null
  );
  create index demo_renewals_customer_index on demo_renewals (customer_type, customer_id);
  create table digest_entries (
    id text primary key,
    note text not null
  );
`)
const orm = drizzle(client, { schema })

export const database = drizzleAdapter(orm, { provider: 'pg', schema })

/** Lecture par l'application elle-même : aucun plugin ne voit ces tables. */
export const recordedEvents = async () =>
  await orm.select().from(billingEvents).orderBy(asc(billingEvents.position))

/** Ce que l'écouteur a écrit, et les événements qu'il n'a pas pu traiter. */
export const listenerState = async () => ({
  failures: await orm
    .select()
    .from(billingEventFailures)
    .orderBy(asc(billingEventFailures.position)),
  written: await orm.select().from(digestEntries),
})
