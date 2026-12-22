CREATE TABLE "remittance_payments" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"agency" varchar(12) NOT NULL,
	"month" varchar(7) NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"paid_on" date NOT NULL,
	"reference_no" varchar(60),
	"notes" text,
	"created_by_id" varchar(32),
	"updated_by_id" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "remittance_agency_month" ON "remittance_payments" USING btree ("agency","month");