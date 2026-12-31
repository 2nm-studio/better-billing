/** Le SQL des tables de schema.ts, tiré par drizzle-kit. */
export const ddl = `
CREATE TABLE "billing_audit_entries" (
	"action_id" text NOT NULL,
	"actor_id" text,
	"actor_type" text,
	"effect" text NOT NULL,
	"error_code" text,
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"metadata" jsonb,
	"operation" text NOT NULL,
	"origin" text NOT NULL,
	"outcome" text NOT NULL,
	"target_id" text,
	"target_type" text,
	"time" timestamp (3) NOT NULL
);


CREATE TABLE "billing_products" (
	"created_at" timestamp (3) NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"updated_at" timestamp (3) NOT NULL,
	CONSTRAINT "billing_products_key_unique" UNIQUE("key")
);


CREATE TABLE "billing_features" (
	"created_at" timestamp (3) NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name" text,
	"product_id" text NOT NULL,
	"type" text NOT NULL,
	"unit" text
);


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


CREATE TABLE "billing_payments" (
	"amount_minor" bigint NOT NULL,
	"created_at" timestamp (3) NOT NULL,
	"currency" text NOT NULL,
	"decided_at" timestamp (3),
	"id" text PRIMARY KEY NOT NULL,
	"payer_id" text NOT NULL,
	"payer_type" text NOT NULL,
	"status" text NOT NULL,
	"target_id" text NOT NULL,
	"target_type" text NOT NULL
);


CREATE TABLE "billing_payment_attempts" (
	"created_at" timestamp (3) NOT NULL,
	"decided_at" timestamp (3),
	"id" text PRIMARY KEY NOT NULL,
	"method" text,
	"note" text,
	"position" integer NOT NULL,
	"payment_id" text NOT NULL,
	"provider" text NOT NULL,
	"provider_status" text NOT NULL,
	"reference" text,
	"status" text NOT NULL
);


CREATE TABLE "billing_payment_transitions" (
	"at" timestamp (3) NOT NULL,
	"attempt_id" text NOT NULL,
	"from_status" text,
	"id" text PRIMARY KEY NOT NULL,
	"note" text,
	"position" integer NOT NULL,
	"status" text NOT NULL,
	"to_status" text NOT NULL
);


CREATE TABLE "billing_refunds" (
	"amount_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"invoice_id" text,
	"method" text NOT NULL,
	"number" text NOT NULL,
	"reason" text NOT NULL,
	"recipient_type" text NOT NULL,
	"recipient_id" text NOT NULL,
	"reference" text,
	"refunded_at" timestamp (3) NOT NULL,
	"settlement_id" text
);


CREATE TABLE "billing_invoices" (
	"context_type" text,
	"context_id" text,
	"created_at" timestamp (3) NOT NULL,
	"credited_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"debited_minor" bigint NOT NULL,
	"discount" jsonb,
	"discount_minor" bigint NOT NULL,
	"due_minor" bigint NOT NULL,
	"due_on" date,
	"gross_minor" bigint NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"issued_at" timestamp (3),
	"issuer_type" text NOT NULL,
	"issuer_id" text NOT NULL,
	"issuer_details" jsonb,
	"net_minor" bigint NOT NULL,
	"number" text,
	"overpaid_minor" bigint NOT NULL,
	"paid_minor" bigint NOT NULL,
	"recipient_type" text NOT NULL,
	"recipient_id" text NOT NULL,
	"recipient_details" jsonb,
	"replaced_by_id" text,
	"status" text NOT NULL,
	"tax_minor" bigint NOT NULL,
	"total_minor" bigint NOT NULL
);


CREATE TABLE "billing_document_lines" (
	"description" text NOT NULL,
	"discount" jsonb,
	"discount_minor" bigint NOT NULL,
	"document_id" text NOT NULL,
	"document_type" text NOT NULL,
	"due_minor" bigint NOT NULL,
	"gross_minor" bigint NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"net_minor" bigint NOT NULL,
	"position" integer NOT NULL,
	"quantity" integer NOT NULL,
	"shared_discount_minor" bigint NOT NULL,
	"source_type" text,
	"source_id" text,
	"tax_minor" bigint NOT NULL,
	"total_minor" bigint NOT NULL,
	"unit_amount_minor" bigint NOT NULL
);


CREATE TABLE "billing_document_taxes" (
	"amount_minor" bigint NOT NULL,
	"base_minor" bigint NOT NULL,
	"code" text NOT NULL,
	"document_id" text NOT NULL,
	"document_type" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"line_id" text NOT NULL,
	"position" integer NOT NULL,
	"rate_bp" integer NOT NULL,
	"scope" text NOT NULL
);


CREATE TABLE "billing_adjustments" (
	"discount_minor" bigint NOT NULL,
	"gross_minor" bigint NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"invoice_id" text NOT NULL,
	"issued_at" timestamp (3) NOT NULL,
	"kind" text NOT NULL,
	"net_minor" bigint NOT NULL,
	"number" text NOT NULL,
	"reason" text NOT NULL,
	"tax_minor" bigint NOT NULL,
	"total_minor" bigint NOT NULL
);


CREATE TABLE "billing_quotes" (
	"context_type" text,
	"context_id" text,
	"created_at" timestamp (3) NOT NULL,
	"currency" text NOT NULL,
	"discount" jsonb,
	"discount_minor" bigint NOT NULL,
	"gross_minor" bigint NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"invoice_id" text,
	"issued_at" timestamp (3),
	"issuer_type" text NOT NULL,
	"issuer_id" text NOT NULL,
	"issuer_details" jsonb,
	"net_minor" bigint NOT NULL,
	"number" text,
	"recipient_type" text NOT NULL,
	"recipient_id" text NOT NULL,
	"recipient_details" jsonb,
	"status" text NOT NULL,
	"tax_minor" bigint NOT NULL,
	"total_minor" bigint NOT NULL,
	"valid_until" date
);


CREATE TABLE "billing_settlements" (
	"amount_minor" bigint NOT NULL,
	"available_minor" bigint NOT NULL,
	"context_type" text,
	"context_id" text,
	"currency" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"number" text,
	"payment_id" text NOT NULL,
	"received_at" timestamp (3) NOT NULL,
	"recipient_type" text NOT NULL,
	"recipient_id" text NOT NULL,
	CONSTRAINT "billing_settlements_payment_id_unique" UNIQUE("payment_id")
);


CREATE TABLE "billing_allocations" (
	"amount_minor" bigint NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"invoice_id" text NOT NULL,
	"settlement_id" text NOT NULL
);


CREATE TABLE "billing_documents" (
	"content" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"document_id" text NOT NULL,
	"document_type" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"state" text NOT NULL,
	"version" integer NOT NULL
);


CREATE TABLE "billing_document_files" (
	"copy" integer NOT NULL,
	"document_row_id" text NOT NULL,
	"file_hash" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"produced_at" timestamp (3) NOT NULL,
	"size" integer NOT NULL,
	"storage_key" text NOT NULL,
	"template_name" text NOT NULL
);


CREATE TABLE "billing_sequences" (
	"id" text PRIMARY KEY NOT NULL,
	"last" integer NOT NULL,
	"sequence_id" text NOT NULL,
	CONSTRAINT "billing_sequences_sequence_id_unique" UNIQUE("sequence_id")
);


CREATE TABLE "billing_invoicing_operations" (
	"command" text NOT NULL,
	"document_id" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	CONSTRAINT "billing_invoicing_operations_key_unique" UNIQUE("key")
);


CREATE TABLE "billing_checkout_sessions" (
	"amount_minor" bigint NOT NULL,
	"cancelled_at" timestamp (3),
	"created_at" timestamp (3) NOT NULL,
	"currency" text NOT NULL,
	"expires_at" timestamp (3) NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"partial" jsonb,
	"payer_id" text NOT NULL,
	"payer_type" text NOT NULL,
	"return_url" text,
	"target_id" text NOT NULL,
	"target_type" text NOT NULL,
	"token_hash" text NOT NULL,
	CONSTRAINT "billing_checkout_sessions_token_hash_unique" UNIQUE("token_hash")
);


CREATE TABLE "billing_seat_pools" (
	"assignment" text NOT NULL,
	"created_at" timestamp (3) NOT NULL,
	"customer_type" text NOT NULL,
	"customer_id" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"reassignment" text NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "billing_seat_pools_source_unique" UNIQUE("source")
);


CREATE TABLE "billing_assignments" (
	"assigned_at" timestamp (3) NOT NULL,
	"holder_type" text NOT NULL,
	"holder_id" text NOT NULL,
	"holder_key" text,
	"id" text PRIMARY KEY NOT NULL,
	"pool_id" text NOT NULL,
	"released_at" timestamp (3),
	"seat" integer NOT NULL,
	"seat_key" text,
	CONSTRAINT "billing_assignments_holder_key_unique" UNIQUE("holder_key"),
	CONSTRAINT "billing_assignments_seat_key_unique" UNIQUE("seat_key")
);


CREATE TABLE "billing_beneficiaries" (
	"customer_type" text NOT NULL,
	"customer_id" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"person_type" text NOT NULL,
	"person_id" text NOT NULL,
	"position" integer NOT NULL,
	"removed_at" timestamp (3),
	CONSTRAINT "billing_beneficiaries_key_unique" UNIQUE("key")
);


CREATE TABLE "billing_grants" (
	"anchor_at" timestamp (3) NOT NULL,
	"beneficiary_type" text,
	"beneficiary_id" text,
	"created_at" timestamp (3) NOT NULL,
	"customer_type" text NOT NULL,
	"customer_id" text NOT NULL,
	"ends_at" timestamp (3),
	"first_seat" integer NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"pool_id" text,
	"seats" integer NOT NULL,
	"source" text NOT NULL,
	"source_key" text NOT NULL,
	"starts_at" timestamp (3) NOT NULL,
	CONSTRAINT "billing_grants_source_key_unique" UNIQUE("source_key")
);


CREATE TABLE "billing_grant_values" (
	"allocation" text,
	"beyond_currency" text,
	"beyond_minor" bigint,
	"feature_key" text,
	"grant_id" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"product_key" text NOT NULL,
	"reset" text,
	"reset_count" integer,
	"type" text,
	"value" text
);


CREATE TABLE "billing_counters" (
	"counter_key" text NOT NULL,
	"feature" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"used" bigint NOT NULL,
	CONSTRAINT "billing_counters_counter_key_unique" UNIQUE("counter_key")
);


CREATE TABLE "billing_consumptions" (
	"amount" bigint NOT NULL,
	"asked" bigint NOT NULL,
	"beneficiary_type" text,
	"beneficiary_id" text,
	"claim_id" text,
	"counter_id" text NOT NULL,
	"currency" text,
	"over" bigint,
	"source" text,
	"unit_minor" bigint,
	"created_at" timestamp (3) NOT NULL,
	"customer_type" text NOT NULL,
	"customer_id" text NOT NULL,
	"feature_key" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"line_key" text NOT NULL,
	"operation_key" text NOT NULL,
	"position" integer NOT NULL,
	"product_key" text NOT NULL,
	"status" text NOT NULL,
	"type" text NOT NULL,
	CONSTRAINT "billing_consumptions_line_key_unique" UNIQUE("line_key")
);


CREATE TABLE "billing_plans" (
	"archived_at" timestamp (3),
	"created_at" timestamp (3) NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"is_default" boolean,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"visibility" text NOT NULL
);


CREATE TABLE "billing_plan_versions" (
	"amount_minor" bigint NOT NULL,
	"assignment" text NOT NULL,
	"created_at" timestamp (3) NOT NULL,
	"currency" text NOT NULL,
	"every_count" integer NOT NULL,
	"every_unit" text NOT NULL,
	"existing_subscribers" text NOT NULL,
	"fallback_plan_id" text,
	"id" text PRIMARY KEY NOT NULL,
	"number" integer NOT NULL,
	"per" text,
	"plan_id" text NOT NULL,
	"reassignment" text NOT NULL,
	"trial_count" integer,
	"trial_at_end" text,
	"trial_unit" text
);


CREATE TABLE "billing_plan_version_products" (
	"id" text PRIMARY KEY NOT NULL,
	"plan_version_id" text NOT NULL,
	"product_key" text NOT NULL
);


CREATE TABLE "billing_plan_version_durations" (
	"count" integer NOT NULL,
	"discount_type" text,
	"discount_value" bigint,
	"id" text PRIMARY KEY NOT NULL,
	"installments" text,
	"plan_version_id" text NOT NULL
);


CREATE TABLE "billing_plan_version_features" (
	"allocation" text NOT NULL,
	"beyond_minor" bigint,
	"feature_key" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"plan_version_id" text NOT NULL,
	"product_key" text NOT NULL,
	"reset" text,
	"type" text NOT NULL,
	"value" text NOT NULL
);


CREATE TABLE "billing_plan_trial_features" (
	"allocation" text NOT NULL,
	"feature_key" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"plan_version_id" text NOT NULL,
	"product_key" text NOT NULL,
	"reset" text,
	"type" text NOT NULL,
	"value" text NOT NULL
);


CREATE TABLE "billing_trials" (
	"created_at" timestamp (3) NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"subscription_id" text NOT NULL,
	CONSTRAINT "billing_trials_key_unique" UNIQUE("key")
);


CREATE TABLE "billing_subscriptions" (
	"anchor_day" integer,
	"cancelled_at" timestamp (3),
	"commitment_credit_minor" bigint,
	"commitment_paid" integer,
	"commitment_paid_minor" bigint,
	"commitment_total_minor" bigint,
	"created_at" timestamp (3) NOT NULL,
	"duration" integer,
	"id" text PRIMARY KEY NOT NULL,
	"installments" integer,
	"ended_at" timestamp (3),
	"next_duration" integer,
	"next_installments" integer,
	"next_plan_id" text,
	"next_version_id" text,
	"next_quantity" integer,
	"paid_until" timestamp (3),
	"plan_version_id" text NOT NULL,
	"quantity" integer NOT NULL,
	"subscriber_type" text NOT NULL,
	"subscriber_id" text NOT NULL
);


CREATE TABLE "billing_periods" (
	"amount_minor" bigint NOT NULL,
	"claim_id" text,
	"commitment_credit_minor" bigint,
	"commitment_total_minor" bigint,
	"created_at" timestamp (3) NOT NULL,
	"credit_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"discount_minor" bigint,
	"duration" integer,
	"due_key" text,
	"ends_at" timestamp (3),
	"id" text PRIMARY KEY NOT NULL,
	"installment_count" integer,
	"installment_index" integer,
	"kind" text NOT NULL,
	"payment_reference" text,
	"plan_version_id" text NOT NULL,
	"quantity" integer NOT NULL,
	"starts_at" timestamp (3),
	"status" text NOT NULL,
	"subscription_id" text NOT NULL,
	CONSTRAINT "billing_periods_claim_id_unique" UNIQUE("claim_id"),
	CONSTRAINT "billing_periods_due_key_unique" UNIQUE("due_key")
);


CREATE TABLE "billing_offers" (
	"created_at" timestamp (3) NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"plan_version_id" text NOT NULL,
	"status" text NOT NULL,
	"subscriber_type" text NOT NULL,
	"subscriber_id" text NOT NULL,
	"subscription_id" text,
	"valid_until" timestamp (3) NOT NULL
);


CREATE TABLE "billing_webhook_calls" (
	"error" text,
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"path" text NOT NULL,
	"processed_at" timestamp (3),
	"received_at" timestamp (3) NOT NULL,
	"reply" jsonb,
	"request" jsonb NOT NULL,
	"status" text NOT NULL,
	"tries" integer NOT NULL
);


CREATE TABLE "billing_webhook_destinations" (
	"active" boolean NOT NULL,
	"created_at" timestamp (3) NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL
);


CREATE TABLE "billing_webhook_destination_events" (
	"destination_id" text NOT NULL,
	"event_type" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL
);


CREATE TABLE "billing_webhook_dispatches" (
	"created_at" timestamp (3) NOT NULL,
	"destination_id" text NOT NULL,
	"event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"last_error" text,
	"next_try_at" timestamp (3) NOT NULL,
	"payload" jsonb NOT NULL,
	"response_status" integer,
	"sent_at" timestamp (3),
	"status" text NOT NULL,
	"tries" integer NOT NULL
);


CREATE TABLE "billing_workflow_runs" (
	"anchor_on" date,
	"created_at" timestamp (3) NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"input" jsonb NOT NULL,
	"key" text NOT NULL,
	"status" text NOT NULL,
	"version" integer NOT NULL,
	"workflow" text NOT NULL
);


CREATE TABLE "billing_workflow_steps" (
	"attempts" integer NOT NULL,
	"done_at" timestamp (3),
	"due_at" timestamp (3) NOT NULL,
	"error" text,
	"id" text PRIMARY KEY NOT NULL,
	"locked_until" timestamp (3),
	"run_id" text NOT NULL,
	"status" text NOT NULL,
	"step" text NOT NULL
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


ALTER TABLE "billing_features" ADD CONSTRAINT "billing_features_product_id_billing_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."billing_products"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "billing_payment_attempts" ADD CONSTRAINT "billing_payment_attempts_payment_id_billing_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."billing_payments"("id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "billing_payment_transitions" ADD CONSTRAINT "billing_payment_transitions_attempt_id_billing_paym_a46bd8cc_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."billing_payment_attempts"("id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "billing_assignments" ADD CONSTRAINT "billing_assignments_pool_id_billing_seat_pools_id_fk" FOREIGN KEY ("pool_id") REFERENCES "public"."billing_seat_pools"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "billing_grant_values" ADD CONSTRAINT "billing_grant_values_grant_id_billing_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."billing_grants"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "billing_plan_versions" ADD CONSTRAINT "billing_plan_versions_plan_id_billing_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."billing_plans"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "billing_plan_version_products" ADD CONSTRAINT "billing_plan_version_products_plan_version_id_billi_5a383f95_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."billing_plan_versions"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "billing_plan_version_durations" ADD CONSTRAINT "billing_plan_version_durations_plan_version_id_bill_2e901156_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."billing_plan_versions"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "billing_plan_version_features" ADD CONSTRAINT "billing_plan_version_features_plan_version_id_billi_54d9d764_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."billing_plan_versions"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "billing_plan_trial_features" ADD CONSTRAINT "billing_plan_trial_features_plan_version_id_billing_b85029a8_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."billing_plan_versions"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "billing_subscriptions" ADD CONSTRAINT "billing_subscriptions_plan_version_id_billing_plan__920cb94c_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."billing_plan_versions"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "billing_periods" ADD CONSTRAINT "billing_periods_plan_version_id_billing_plan_versions_id_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."billing_plan_versions"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "billing_periods" ADD CONSTRAINT "billing_periods_subscription_id_billing_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."billing_subscriptions"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "billing_offers" ADD CONSTRAINT "billing_offers_plan_version_id_billing_plan_versions_id_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."billing_plan_versions"("id") ON DELETE restrict ON UPDATE no action;

ALTER TABLE "billing_webhook_destination_events" ADD CONSTRAINT "billing_webhook_destination_events_destination_id_b_ea6b711e_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."billing_webhook_destinations"("id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "billing_webhook_dispatches" ADD CONSTRAINT "billing_webhook_dispatches_destination_id_billing_w_0c33690c_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."billing_webhook_destinations"("id") ON DELETE cascade ON UPDATE no action;

CREATE INDEX "billing_audit_entries_action_id_index" ON "billing_audit_entries" USING btree ("action_id");

CREATE INDEX "billing_audit_entries_actor_id_index" ON "billing_audit_entries" USING btree ("actor_id");

CREATE INDEX "billing_audit_entries_operation_index" ON "billing_audit_entries" USING btree ("operation");

CREATE INDEX "billing_audit_entries_target_id_index" ON "billing_audit_entries" USING btree ("target_id");

CREATE INDEX "billing_audit_entries_time_index" ON "billing_audit_entries" USING btree ("time");

CREATE INDEX "billing_products_status_index" ON "billing_products" USING btree ("status");

CREATE INDEX "billing_features_product_id_index" ON "billing_features" USING btree ("product_id");

CREATE UNIQUE INDEX "billing_features_product_id_key_unique" ON "billing_features" USING btree ("product_id","key");

CREATE INDEX "billing_notifications_status_index" ON "billing_notifications" USING btree ("status");

CREATE INDEX "billing_payments_status_index" ON "billing_payments" USING btree ("status");

CREATE INDEX "billing_payments_target_type_target_id_index" ON "billing_payments" USING btree ("target_type","target_id");

CREATE INDEX "billing_payments_payer_type_payer_id_index" ON "billing_payments" USING btree ("payer_type","payer_id");

CREATE INDEX "billing_payment_attempts_payment_id_index" ON "billing_payment_attempts" USING btree ("payment_id");

CREATE INDEX "billing_payment_attempts_provider_index" ON "billing_payment_attempts" USING btree ("provider");

CREATE INDEX "billing_payment_transitions_attempt_id_index" ON "billing_payment_transitions" USING btree ("attempt_id");

CREATE INDEX "billing_refunds_invoice_id_index" ON "billing_refunds" USING btree ("invoice_id");

CREATE INDEX "billing_refunds_recipient_type_recipient_id_index" ON "billing_refunds" USING btree ("recipient_type","recipient_id");

CREATE INDEX "billing_refunds_refunded_at_index" ON "billing_refunds" USING btree ("refunded_at");

CREATE INDEX "billing_refunds_settlement_id_index" ON "billing_refunds" USING btree ("settlement_id");

CREATE INDEX "billing_invoices_context_type_context_id_index" ON "billing_invoices" USING btree ("context_type","context_id");

CREATE INDEX "billing_invoices_created_at_index" ON "billing_invoices" USING btree ("created_at");

CREATE INDEX "billing_invoices_due_on_index" ON "billing_invoices" USING btree ("due_on");

CREATE INDEX "billing_invoices_issuer_type_issuer_id_index" ON "billing_invoices" USING btree ("issuer_type","issuer_id");

CREATE INDEX "billing_invoices_number_index" ON "billing_invoices" USING btree ("number");

CREATE INDEX "billing_invoices_recipient_type_recipient_id_index" ON "billing_invoices" USING btree ("recipient_type","recipient_id");

CREATE INDEX "billing_invoices_status_index" ON "billing_invoices" USING btree ("status");

CREATE INDEX "billing_document_lines_document_id_index" ON "billing_document_lines" USING btree ("document_id");

CREATE INDEX "billing_document_taxes_document_id_index" ON "billing_document_taxes" USING btree ("document_id");

CREATE INDEX "billing_adjustments_invoice_id_index" ON "billing_adjustments" USING btree ("invoice_id");

CREATE INDEX "billing_quotes_context_type_context_id_index" ON "billing_quotes" USING btree ("context_type","context_id");

CREATE INDEX "billing_quotes_created_at_index" ON "billing_quotes" USING btree ("created_at");

CREATE INDEX "billing_quotes_issuer_type_issuer_id_index" ON "billing_quotes" USING btree ("issuer_type","issuer_id");

CREATE INDEX "billing_quotes_number_index" ON "billing_quotes" USING btree ("number");

CREATE INDEX "billing_quotes_recipient_type_recipient_id_index" ON "billing_quotes" USING btree ("recipient_type","recipient_id");

CREATE INDEX "billing_quotes_status_index" ON "billing_quotes" USING btree ("status");

CREATE INDEX "billing_settlements_received_at_index" ON "billing_settlements" USING btree ("received_at");

CREATE INDEX "billing_settlements_recipient_type_recipient_id_index" ON "billing_settlements" USING btree ("recipient_type","recipient_id");

CREATE INDEX "billing_allocations_invoice_id_index" ON "billing_allocations" USING btree ("invoice_id");

CREATE INDEX "billing_allocations_settlement_id_index" ON "billing_allocations" USING btree ("settlement_id");

CREATE UNIQUE INDEX "billing_allocations_settlement_id_invoice_id_unique" ON "billing_allocations" USING btree ("settlement_id","invoice_id");

CREATE INDEX "billing_documents_document_id_index" ON "billing_documents" USING btree ("document_id");

CREATE UNIQUE INDEX "billing_documents_document_id_document_type_version_unique" ON "billing_documents" USING btree ("document_id","document_type","version");

CREATE INDEX "billing_document_files_document_row_id_index" ON "billing_document_files" USING btree ("document_row_id");

CREATE UNIQUE INDEX "billing_document_files_document_row_id_copy_unique" ON "billing_document_files" USING btree ("document_row_id","copy");

CREATE INDEX "billing_seat_pools_created_at_index" ON "billing_seat_pools" USING btree ("created_at");

CREATE INDEX "billing_seat_pools_customer_type_customer_id_index" ON "billing_seat_pools" USING btree ("customer_type","customer_id");

CREATE INDEX "billing_assignments_pool_id_index" ON "billing_assignments" USING btree ("pool_id");

CREATE INDEX "billing_beneficiaries_customer_type_customer_id_index" ON "billing_beneficiaries" USING btree ("customer_type","customer_id");

CREATE INDEX "billing_grants_customer_type_customer_id_index" ON "billing_grants" USING btree ("customer_type","customer_id");

CREATE INDEX "billing_grants_pool_id_index" ON "billing_grants" USING btree ("pool_id");

CREATE INDEX "billing_grants_source_index" ON "billing_grants" USING btree ("source");

CREATE INDEX "billing_grant_values_grant_id_index" ON "billing_grant_values" USING btree ("grant_id");

CREATE INDEX "billing_counters_scope_index" ON "billing_counters" USING btree ("scope");

CREATE INDEX "billing_consumptions_claim_id_index" ON "billing_consumptions" USING btree ("claim_id");

CREATE INDEX "billing_consumptions_source_index" ON "billing_consumptions" USING btree ("source");

CREATE INDEX "billing_consumptions_created_at_index" ON "billing_consumptions" USING btree ("created_at");

CREATE INDEX "billing_consumptions_customer_type_customer_id_index" ON "billing_consumptions" USING btree ("customer_type","customer_id");

CREATE INDEX "billing_consumptions_operation_key_index" ON "billing_consumptions" USING btree ("operation_key");

CREATE INDEX "billing_plans_created_at_index" ON "billing_plans" USING btree ("created_at");

CREATE INDEX "billing_plans_status_index" ON "billing_plans" USING btree ("status");

CREATE INDEX "billing_plans_visibility_index" ON "billing_plans" USING btree ("visibility");

CREATE INDEX "billing_plan_versions_plan_id_index" ON "billing_plan_versions" USING btree ("plan_id");

CREATE UNIQUE INDEX "billing_plan_versions_plan_id_number_unique" ON "billing_plan_versions" USING btree ("plan_id","number");

CREATE INDEX "billing_plan_version_products_plan_version_id_index" ON "billing_plan_version_products" USING btree ("plan_version_id");

CREATE UNIQUE INDEX "billing_plan_version_products_plan_version_id_p_4ca5be4d_unique" ON "billing_plan_version_products" USING btree ("plan_version_id","product_key");

CREATE INDEX "billing_plan_version_durations_plan_version_id_index" ON "billing_plan_version_durations" USING btree ("plan_version_id");

CREATE UNIQUE INDEX "billing_plan_version_durations_plan_version_id_count_unique" ON "billing_plan_version_durations" USING btree ("plan_version_id","count");

CREATE INDEX "billing_plan_version_features_plan_version_id_index" ON "billing_plan_version_features" USING btree ("plan_version_id");

CREATE UNIQUE INDEX "billing_plan_version_features_plan_version_id_p_50cca28f_unique" ON "billing_plan_version_features" USING btree ("plan_version_id","product_key","feature_key");

CREATE INDEX "billing_plan_trial_features_plan_version_id_index" ON "billing_plan_trial_features" USING btree ("plan_version_id");

CREATE UNIQUE INDEX "billing_plan_trial_features_plan_version_id_pro_7176b9cb_unique" ON "billing_plan_trial_features" USING btree ("plan_version_id","product_key","feature_key");

CREATE INDEX "billing_subscriptions_created_at_index" ON "billing_subscriptions" USING btree ("created_at");

CREATE INDEX "billing_subscriptions_paid_until_index" ON "billing_subscriptions" USING btree ("paid_until");

CREATE INDEX "billing_subscriptions_plan_version_id_index" ON "billing_subscriptions" USING btree ("plan_version_id");

CREATE INDEX "billing_subscriptions_subscriber_type_subscriber_id_index" ON "billing_subscriptions" USING btree ("subscriber_type","subscriber_id");

CREATE INDEX "billing_periods_plan_version_id_index" ON "billing_periods" USING btree ("plan_version_id");

CREATE INDEX "billing_periods_subscription_id_index" ON "billing_periods" USING btree ("subscription_id");

CREATE INDEX "billing_offers_created_at_index" ON "billing_offers" USING btree ("created_at");

CREATE INDEX "billing_offers_plan_version_id_index" ON "billing_offers" USING btree ("plan_version_id");

CREATE INDEX "billing_offers_subscriber_type_subscriber_id_index" ON "billing_offers" USING btree ("subscriber_type","subscriber_id");

CREATE UNIQUE INDEX "billing_webhook_calls_key_unique" ON "billing_webhook_calls" USING btree ("key");

CREATE INDEX "billing_webhook_calls_status_index" ON "billing_webhook_calls" USING btree ("status");

CREATE INDEX "billing_webhook_destination_events_event_type_index" ON "billing_webhook_destination_events" USING btree ("event_type");

CREATE UNIQUE INDEX "billing_webhook_destination_events_destination__462497b4_unique" ON "billing_webhook_destination_events" USING btree ("destination_id","event_type");

CREATE UNIQUE INDEX "billing_webhook_dispatches_destination_id_event_id_unique" ON "billing_webhook_dispatches" USING btree ("destination_id","event_id");

CREATE INDEX "billing_webhook_dispatches_status_index" ON "billing_webhook_dispatches" USING btree ("status");

CREATE INDEX "billing_workflow_runs_status_index" ON "billing_workflow_runs" USING btree ("status");

CREATE UNIQUE INDEX "billing_workflow_runs_workflow_key_unique" ON "billing_workflow_runs" USING btree ("workflow","key");

CREATE INDEX "billing_workflow_steps_due_at_index" ON "billing_workflow_steps" USING btree ("due_at");

CREATE INDEX "billing_workflow_steps_run_id_index" ON "billing_workflow_steps" USING btree ("run_id");

CREATE INDEX "billing_workflow_steps_status_index" ON "billing_workflow_steps" USING btree ("status");

CREATE UNIQUE INDEX "billing_workflow_steps_run_id_step_unique" ON "billing_workflow_steps" USING btree ("run_id","step");

CREATE INDEX "billing_events_type_index" ON "billing_events" USING btree ("type");

CREATE UNIQUE INDEX "billing_event_failures_consumer_event_id_unique" ON "billing_event_failures" USING btree ("consumer","event_id");
`
