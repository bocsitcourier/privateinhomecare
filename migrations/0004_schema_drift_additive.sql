-- Additive, idempotent: brings older databases up to shared/schema.ts. Safe to re-run.
ALTER TABLE "care_type_pages" ADD COLUMN IF NOT EXISTS cta_form_enabled text NOT NULL DEFAULT 'yes';
--> statement-breakpoint
ALTER TABLE "caregiver_logs" ADD COLUMN IF NOT EXISTS agreed_to_terms text NOT NULL DEFAULT 'no';
--> statement-breakpoint
ALTER TABLE "caregiver_logs" ADD COLUMN IF NOT EXISTS agreed_to_policy text NOT NULL DEFAULT 'no';
--> statement-breakpoint
ALTER TABLE "caregiver_logs" ADD COLUMN IF NOT EXISTS agreement_timestamp timestamp;
--> statement-breakpoint
ALTER TABLE "intake_forms" ADD COLUMN IF NOT EXISTS case_record_no text;
--> statement-breakpoint
ALTER TABLE "intake_forms" ADD COLUMN IF NOT EXISTS agreed_to_terms text NOT NULL DEFAULT 'no';
--> statement-breakpoint
ALTER TABLE "intake_forms" ADD COLUMN IF NOT EXISTS agreed_to_policy text NOT NULL DEFAULT 'no';
--> statement-breakpoint
ALTER TABLE "intake_forms" ADD COLUMN IF NOT EXISTS agreement_timestamp timestamp;
--> statement-breakpoint
ALTER TABLE "job_applications" ADD COLUMN IF NOT EXISTS position_interested text;
--> statement-breakpoint
ALTER TABLE "job_applications" ADD COLUMN IF NOT EXISTS background_screening_consent text NOT NULL DEFAULT 'no';
--> statement-breakpoint
ALTER TABLE "job_applications" ADD COLUMN IF NOT EXISTS motivation text;
--> statement-breakpoint
ALTER TABLE "job_applications" ADD COLUMN IF NOT EXISTS adaptability text;
--> statement-breakpoint
ALTER TABLE "job_applications" ADD COLUMN IF NOT EXISTS conflict_handling text;
--> statement-breakpoint
ALTER TABLE "job_applications" ADD COLUMN IF NOT EXISTS safety_achievement text;
--> statement-breakpoint
ALTER TABLE "job_applications" ADD COLUMN IF NOT EXISTS experience_types text;
--> statement-breakpoint
ALTER TABLE "job_applications" ADD COLUMN IF NOT EXISTS agreed_to_terms text NOT NULL DEFAULT 'no';
--> statement-breakpoint
ALTER TABLE "job_applications" ADD COLUMN IF NOT EXISTS agreed_to_policy text NOT NULL DEFAULT 'no';
--> statement-breakpoint
ALTER TABLE "job_applications" ADD COLUMN IF NOT EXISTS agreement_timestamp timestamp;
--> statement-breakpoint
ALTER TABLE "job_applications" ALTER COLUMN "background_screening_consent" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "job_applications" ALTER COLUMN "job_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "location_faqs" ADD COLUMN IF NOT EXISTS is_active text NOT NULL DEFAULT 'yes';
--> statement-breakpoint
ALTER TABLE "location_reviews" ADD COLUMN IF NOT EXISTS is_verified text NOT NULL DEFAULT 'no';
--> statement-breakpoint
ALTER TABLE "location_reviews" ADD COLUMN IF NOT EXISTS is_active text NOT NULL DEFAULT 'yes';
--> statement-breakpoint
ALTER TABLE "service_types" ADD COLUMN IF NOT EXISTS is_active text NOT NULL DEFAULT 'yes';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "hipaa_acknowledgments" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_full_name" text NOT NULL,
	"client_date_of_birth" text NOT NULL,
	"acknowledged_receipt" text DEFAULT 'no' NOT NULL,
	"consented_to_tpo" text DEFAULT 'no' NOT NULL,
	"signature" text NOT NULL,
	"signature_date" text NOT NULL,
	"printed_name" text NOT NULL,
	"relationship_to_client" text,
	"client_refused" text DEFAULT 'no',
	"refusal_date" text,
	"refusal_time" text,
	"staff_name" text,
	"staff_signature" text,
	"refusal_reason" text,
	"agreed_to_terms" text DEFAULT 'no' NOT NULL,
	"agreed_to_policy" text DEFAULT 'no' NOT NULL,
	"agreement_timestamp" timestamp,
	"status" text DEFAULT 'submitted' NOT NULL,
	"reviewed_at" timestamp,
	"reviewed_by" text,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lead_magnets" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"resource_id" text NOT NULL,
	"resource_title" text NOT NULL,
	"source" text,
	"agreed_to_terms" text DEFAULT 'no' NOT NULL,
	"agreed_to_policy" text DEFAULT 'no' NOT NULL,
	"agreement_timestamp" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "location_services" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"care_type_page_id" varchar NOT NULL,
	"service_type_id" varchar NOT NULL,
	"is_available" text DEFAULT 'yes' NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "location_services_care_type_page_id_care_type_pages_id_fk" FOREIGN KEY ("care_type_page_id") REFERENCES "care_type_pages"("id"),
	CONSTRAINT "location_services_service_type_id_service_types_id_fk" FOREIGN KEY ("service_type_id") REFERENCES "service_types"("id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "referrals" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"referrer_name" text NOT NULL,
	"referrer_email" text NOT NULL,
	"referrer_phone" text NOT NULL,
	"relationship_to_referred" text NOT NULL,
	"referred_name" text NOT NULL,
	"referred_phone" text NOT NULL,
	"referred_email" text,
	"referred_location" text NOT NULL,
	"primary_need_for_care" text NOT NULL,
	"additional_info" text,
	"website" text,
	"agreed_to_terms" text DEFAULT 'no' NOT NULL,
	"agreed_to_policy" text DEFAULT 'no' NOT NULL,
	"agreement_timestamp" timestamp,
	"consent_to_contact" text DEFAULT 'no' NOT NULL,
	"acknowledged_credit_terms" text DEFAULT 'no' NOT NULL,
	"acknowledged_compliance_terms" text DEFAULT 'no' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"tracking_code" text,
	"hours_completed" text DEFAULT '0',
	"credit_issued" text DEFAULT 'no',
	"credit_issued_date" timestamp,
	"notes" text,
	"reviewed_at" timestamp,
	"reviewed_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
