CREATE TYPE "public"."budget_entry_type" AS ENUM('ALLOCATION', 'WEEKLY_EXPENSE', 'ADJUSTMENT');--> statement-breakpoint
CREATE TYPE "public"."cash_in_category" AS ENUM('CUSTOMER_BILLING', 'CHECK_DEPOSIT', 'CASH_DEPOSIT', 'BANK_TRANSFER', 'OTHER_INCOME', 'CAPITAL_ALLOCATION', 'REFUND');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('ADMIN', 'FINANCE', 'VIEWER');--> statement-breakpoint
CREATE TYPE "public"."record_source" AS ENUM('MANUAL', 'IMPORT', 'DEMO');--> statement-breakpoint
CREATE TYPE "public"."vehicle_code" AS ENUM('NFS', 'NEP', 'NIG', 'SHARED');--> statement-breakpoint
CREATE TABLE "accounting_fees" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"fee_amount" numeric(14, 2),
	"paid" boolean DEFAULT false NOT NULL,
	"payment_date" date,
	"notes" text,
	"source" "record_source" DEFAULT 'MANUAL' NOT NULL,
	"import_batch_id" varchar(32),
	"import_ref" varchar(80),
	"created_by_id" varchar(32),
	"updated_by_id" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attachments" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"entity_type" varchar(40) NOT NULL,
	"entity_id" varchar(32) NOT NULL,
	"file_name" varchar(255) NOT NULL,
	"mime_type" varchar(100) NOT NULL,
	"size" integer NOT NULL,
	"storage_key" varchar(300) NOT NULL,
	"uploaded_by_id" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attachments_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"user_id" varchar(32),
	"user_name" varchar(120),
	"action" varchar(30) NOT NULL,
	"entity" varchar(40) NOT NULL,
	"entity_id" varchar(32),
	"summary" text,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bank_accounts" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"name" varchar(120) NOT NULL,
	"bank_name" varchar(120),
	"account_no_last4" varchar(4),
	"opening_balance" numeric(14, 2) DEFAULT '0' NOT NULL,
	"opening_date" date NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_accounts_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "bank_statement_balances" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"bank_account_id" varchar(32) NOT NULL,
	"date" date NOT NULL,
	"balance" numeric(14, 2) NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bank_transactions" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"bank_account_id" varchar(32) NOT NULL,
	"date" date NOT NULL,
	"sequence" integer DEFAULT 0 NOT NULL,
	"check_amount" numeric(14, 2),
	"cash_out" numeric(14, 2) DEFAULT '0' NOT NULL,
	"cash_in" numeric(14, 2) DEFAULT '0' NOT NULL,
	"affects_balance" boolean DEFAULT true NOT NULL,
	"description" varchar(300) NOT NULL,
	"reference_no" varchar(80),
	"remarks" text,
	"cleared" boolean DEFAULT false NOT NULL,
	"cleared_date" date,
	"cash_in_id" varchar(32),
	"source" "record_source" DEFAULT 'MANUAL' NOT NULL,
	"import_batch_id" varchar(32),
	"import_ref" varchar(80),
	"created_by_id" varchar(32),
	"updated_by_id" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_transactions_cash_in_id_unique" UNIQUE("cash_in_id")
);
--> statement-breakpoint
CREATE TABLE "budget_entries" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"type" "budget_entry_type" NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"date_coverage" varchar(120),
	"coverage_start" date,
	"coverage_end" date,
	"stated_balance" numeric(14, 2),
	"remarks" text,
	"sequence" integer DEFAULT 0 NOT NULL,
	"source" "record_source" DEFAULT 'MANUAL' NOT NULL,
	"import_batch_id" varchar(32),
	"import_ref" varchar(80),
	"created_by_id" varchar(32),
	"updated_by_id" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cash_ins" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"date" date,
	"billing_period" varchar(80),
	"period_start" date,
	"period_end" date,
	"client" varchar(160) NOT NULL,
	"category" "cash_in_category" DEFAULT 'CUSTOMER_BILLING' NOT NULL,
	"description" varchar(300),
	"reference_no" varchar(80),
	"billed_amount" numeric(14, 2),
	"gross_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"tax_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"net_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"expected_collection_date" date,
	"deposit_date" date,
	"bank_account_id" varchar(32),
	"payment_method" varchar(60),
	"remarks" text,
	"excluded" boolean DEFAULT false NOT NULL,
	"excluded_reason" text,
	"source" "record_source" DEFAULT 'MANUAL' NOT NULL,
	"import_batch_id" varchar(32),
	"import_ref" varchar(80),
	"created_by_id" varchar(32),
	"updated_by_id" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_categories" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"name" varchar(80) NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 100 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_categories_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"description" varchar(300) NOT NULL,
	"vehicle" "vehicle_code" NOT NULL,
	"category_id" varchar(32) NOT NULL,
	"original_category" varchar(120),
	"amount" numeric(14, 2) NOT NULL,
	"odometer" integer,
	"payment_method" varchar(60),
	"reference_no" varchar(80),
	"remarks" text,
	"source" "record_source" DEFAULT 'MANUAL' NOT NULL,
	"import_batch_id" varchar(32),
	"import_ref" varchar(80),
	"created_by_id" varchar(32),
	"updated_by_id" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_batches" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"file_name" varchar(255) NOT NULL,
	"status" varchar(20) DEFAULT 'PREVIEW' NOT NULL,
	"payload" jsonb NOT NULL,
	"summary" jsonb,
	"created_by_id" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"committed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "odometer_readings" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"vehicle" "vehicle_code" NOT NULL,
	"date" date NOT NULL,
	"reading" integer,
	"notes" text,
	"source" "record_source" DEFAULT 'MANUAL' NOT NULL,
	"import_batch_id" varchar(32),
	"import_ref" varchar(80),
	"created_by_id" varchar(32),
	"updated_by_id" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" varchar(80) PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"email" varchar(255) NOT NULL,
	"name" varchar(120) NOT NULL,
	"password_hash" text NOT NULL,
	"role" "role" DEFAULT 'VIEWER' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "vat_payments" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"year" integer NOT NULL,
	"quarter" integer NOT NULL,
	"due_date" date NOT NULL,
	"payable" numeric(14, 2),
	"remitted" numeric(14, 2),
	"payment_date" date,
	"notes" text,
	"source" "record_source" DEFAULT 'MANUAL' NOT NULL,
	"import_batch_id" varchar(32),
	"import_ref" varchar(80),
	"created_by_id" varchar(32),
	"updated_by_id" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_balances" ADD CONSTRAINT "bank_statement_balances_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_cash_in_id_cash_ins_id_fk" FOREIGN KEY ("cash_in_id") REFERENCES "public"."cash_ins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_ins" ADD CONSTRAINT "cash_ins_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_category_id_expense_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."expense_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fee_unique" ON "accounting_fees" USING btree ("year","month","source");--> statement-breakpoint
CREATE INDEX "attachments_entity_idx" ON "attachments" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_entity_idx" ON "audit_logs" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "audit_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "bank_statement_unique" ON "bank_statement_balances" USING btree ("bank_account_id","date");--> statement-breakpoint
CREATE INDEX "bank_tx_order_idx" ON "bank_transactions" USING btree ("bank_account_id","date","sequence");--> statement-breakpoint
CREATE INDEX "budget_order_idx" ON "budget_entries" USING btree ("date","sequence");--> statement-breakpoint
CREATE INDEX "cash_ins_date_idx" ON "cash_ins" USING btree ("date");--> statement-breakpoint
CREATE INDEX "cash_ins_period_idx" ON "cash_ins" USING btree ("period_start");--> statement-breakpoint
CREATE INDEX "expenses_date_idx" ON "expenses" USING btree ("date");--> statement-breakpoint
CREATE INDEX "expenses_vehicle_date_idx" ON "expenses" USING btree ("vehicle","date");--> statement-breakpoint
CREATE INDEX "expenses_category_date_idx" ON "expenses" USING btree ("category_id","date");--> statement-breakpoint
CREATE INDEX "odometer_vehicle_date_idx" ON "odometer_readings" USING btree ("vehicle","date");--> statement-breakpoint
CREATE UNIQUE INDEX "vat_unique" ON "vat_payments" USING btree ("year","quarter","source");