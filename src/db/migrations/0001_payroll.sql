CREATE TYPE "public"."loan_type" AS ENUM('CASH_ADVANCE', 'SSS_LOAN', 'PAGIBIG_LOAN', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."payroll_status" AS ENUM('DRAFT', 'FINALIZED');--> statement-breakpoint
CREATE TABLE "employee_loans" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"employee_id" varchar(32) NOT NULL,
	"type" "loan_type" DEFAULT 'CASH_ADVANCE' NOT NULL,
	"description" varchar(200),
	"principal" numeric(14, 2) NOT NULL,
	"deduction_per_run" numeric(14, 2) NOT NULL,
	"start_date" date NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"source" "record_source" DEFAULT 'MANUAL' NOT NULL,
	"import_batch_id" varchar(32),
	"import_ref" varchar(80),
	"created_by_id" varchar(32),
	"updated_by_id" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"employee_no" varchar(30),
	"name" varchar(160) NOT NULL,
	"position" varchar(80) DEFAULT 'Driver' NOT NULL,
	"vehicle" "vehicle_code" DEFAULT 'SHARED' NOT NULL,
	"daily_rate" numeric(14, 2) NOT NULL,
	"trip_rate" numeric(14, 2) DEFAULT '0' NOT NULL,
	"ot_hourly_rate" numeric(14, 2),
	"is_minimum_wage_earner" boolean DEFAULT false NOT NULL,
	"sss_no" varchar(20),
	"philhealth_no" varchar(20),
	"pagibig_no" varchar(20),
	"tin" varchar(20),
	"hire_date" date,
	"active" boolean DEFAULT true NOT NULL,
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
CREATE TABLE "payroll_items" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"run_id" varchar(32) NOT NULL,
	"employee_id" varchar(32) NOT NULL,
	"vehicle" "vehicle_code" NOT NULL,
	"days_worked" numeric(5, 2) DEFAULT '0' NOT NULL,
	"daily_rate" numeric(14, 2) NOT NULL,
	"trips" integer DEFAULT 0 NOT NULL,
	"trip_rate" numeric(14, 2) DEFAULT '0' NOT NULL,
	"ot_hours" numeric(6, 2) DEFAULT '0' NOT NULL,
	"ot_rate" numeric(14, 2) DEFAULT '0' NOT NULL,
	"other_taxable" numeric(14, 2) DEFAULT '0' NOT NULL,
	"other_non_taxable" numeric(14, 2) DEFAULT '0' NOT NULL,
	"other_deductions" numeric(14, 2) DEFAULT '0' NOT NULL,
	"is_minimum_wage_earner" boolean DEFAULT false NOT NULL,
	"basic_pay" numeric(14, 2) DEFAULT '0' NOT NULL,
	"trip_pay" numeric(14, 2) DEFAULT '0' NOT NULL,
	"ot_pay" numeric(14, 2) DEFAULT '0' NOT NULL,
	"thirteenth_month" numeric(14, 2) DEFAULT '0' NOT NULL,
	"gross" numeric(14, 2) DEFAULT '0' NOT NULL,
	"sss_ee" numeric(14, 2) DEFAULT '0' NOT NULL,
	"sss_er" numeric(14, 2) DEFAULT '0' NOT NULL,
	"ec" numeric(14, 2) DEFAULT '0' NOT NULL,
	"phic_ee" numeric(14, 2) DEFAULT '0' NOT NULL,
	"phic_er" numeric(14, 2) DEFAULT '0' NOT NULL,
	"hdmf_ee" numeric(14, 2) DEFAULT '0' NOT NULL,
	"hdmf_er" numeric(14, 2) DEFAULT '0' NOT NULL,
	"taxable_income" numeric(14, 2) DEFAULT '0' NOT NULL,
	"withholding_tax" numeric(14, 2) DEFAULT '0' NOT NULL,
	"loan_deductions" numeric(14, 2) DEFAULT '0' NOT NULL,
	"net_pay" numeric(14, 2) DEFAULT '0' NOT NULL,
	"remarks" text
);
--> statement-breakpoint
CREATE TABLE "payroll_loan_deductions" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"item_id" varchar(32) NOT NULL,
	"loan_id" varchar(32) NOT NULL,
	"amount" numeric(14, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payroll_runs" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"pay_date" date NOT NULL,
	"status" "payroll_status" DEFAULT 'DRAFT' NOT NULL,
	"deduct_contributions" boolean DEFAULT false NOT NULL,
	"include_thirteenth" boolean DEFAULT false NOT NULL,
	"notes" text,
	"finalized_at" timestamp with time zone,
	"finalized_by_id" varchar(32),
	"source" "record_source" DEFAULT 'MANUAL' NOT NULL,
	"import_batch_id" varchar(32),
	"import_ref" varchar(80),
	"created_by_id" varchar(32),
	"updated_by_id" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "employee_loans" ADD CONSTRAINT "employee_loans_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD CONSTRAINT "payroll_items_run_id_payroll_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."payroll_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_items" ADD CONSTRAINT "payroll_items_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_loan_deductions" ADD CONSTRAINT "payroll_loan_deductions_item_id_payroll_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."payroll_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_loan_deductions" ADD CONSTRAINT "payroll_loan_deductions_loan_id_employee_loans_id_fk" FOREIGN KEY ("loan_id") REFERENCES "public"."employee_loans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "loans_employee_idx" ON "employee_loans" USING btree ("employee_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_item_unique" ON "payroll_items" USING btree ("run_id","employee_id");--> statement-breakpoint
CREATE INDEX "payroll_items_employee_idx" ON "payroll_items" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "loan_ded_loan_idx" ON "payroll_loan_deductions" USING btree ("loan_id");--> statement-breakpoint
CREATE INDEX "payroll_runs_paydate_idx" ON "payroll_runs" USING btree ("pay_date");