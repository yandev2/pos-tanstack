CREATE TABLE IF NOT EXISTS "export_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_number" varchar(48) NOT NULL,
	"modules_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"include_all_modules" boolean DEFAULT false NOT NULL,
	"date_from" date,
	"date_to" date,
	"status" varchar(24) DEFAULT 'QUEUED' NOT NULL,
	"total_rows" integer DEFAULT 0 NOT NULL,
	"file_name" varchar(200) NOT NULL,
	"storage_key" text,
	"file_size_bytes" integer,
	"error_message" text,
	"created_by" uuid REFERENCES "users"("id") ON DELETE set null,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"expired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "export_jobs_number_uq" ON "export_jobs" USING btree ("job_number");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "export_jobs_status_created_idx" ON "export_jobs" USING btree ("status","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "export_jobs_expires_status_idx" ON "export_jobs" USING btree ("expires_at","status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "export_jobs_created_by_idx" ON "export_jobs" USING btree ("created_by","created_at");
--> statement-breakpoint
INSERT INTO "document_sequences" ("code", "prefix", "last_number") VALUES ('EXPORT', 'EXP', 0) ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role", "permission") VALUES ('pimpinan', 'reports:export') ON CONFLICT DO NOTHING;
