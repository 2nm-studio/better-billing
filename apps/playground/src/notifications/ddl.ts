/** Le SQL des tables de schema.ts, tiré par drizzle-kit. */
export const ddl = `
CREATE TABLE "billing_notifications" (
	"attempts" integer NOT NULL,
	"channel" text NOT NULL,
	"created_at" timestamp (3) NOT NULL,
	"error" text,
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"locked_until" timestamp (3),
	"message" text NOT NULL,
	"provider_id" text,
	"sent_at" timestamp (3),
	"status" text NOT NULL,
	"to" text NOT NULL,
	CONSTRAINT "billing_notifications_key_unique" UNIQUE("key")
);


CREATE TABLE "billing_turns" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"value" integer NOT NULL,
	CONSTRAINT "billing_turns_name_unique" UNIQUE("name")
);


CREATE TABLE "billing_event_counters" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"value" integer NOT NULL,
	CONSTRAINT "billing_event_counters_name_unique" UNIQUE("name")
);


CREATE TABLE "billing_events" (
	"auth_id" text,
	"auth_type" text,
	"causation_id" text,
	"data" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"position" integer NOT NULL,
	"source" text NOT NULL,
	"subject" text,
	"time" text NOT NULL,
	"type" text NOT NULL,
	CONSTRAINT "billing_events_position_unique" UNIQUE("position")
);


CREATE TABLE "billing_event_cursors" (
	"consumer" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"locked_until" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "billing_event_cursors_consumer_unique" UNIQUE("consumer")
);


CREATE TABLE "billing_event_failures" (
	"attempts" integer NOT NULL,
	"consumer" text NOT NULL,
	"error" text NOT NULL,
	"event_id" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"position" integer NOT NULL,
	"retry_at" text NOT NULL,
	"subject" text
);


CREATE INDEX "billing_notifications_status_index" ON "billing_notifications" USING btree ("status");

CREATE INDEX "billing_events_type_index" ON "billing_events" USING btree ("type");

CREATE UNIQUE INDEX "billing_event_failures_consumer_event_id_unique" ON "billing_event_failures" USING btree ("consumer","event_id");
`
