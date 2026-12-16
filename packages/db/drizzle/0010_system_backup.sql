CREATE TABLE IF NOT EXISTS "system_kv_settings" (
	"key" varchar(100) PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"group" varchar(64) DEFAULT 'general' NOT NULL,
	"display_name" varchar(160) DEFAULT '' NOT NULL,
	"type" varchar(32) DEFAULT 'string' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

