ALTER TABLE "employees" ALTER COLUMN "daily_rate" SET DEFAULT '0';--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "nickname" varchar(60);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "birth_date" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "sex" varchar(10);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "civil_status" varchar(20);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "mobile" varchar(30);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "email" varchar(160);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "emergency_name" varchar(160);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "emergency_relationship" varchar(60);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "emergency_phone" varchar(30);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "employment_type" varchar(30);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "date_separated" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "separation_reason" varchar(200);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "license_no" varchar(30);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "license_type" varchar(30);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "license_restrictions" varchar(60);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "license_expiry" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "nbi_expiry" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "drug_test_expiry" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "medical_expiry" date;