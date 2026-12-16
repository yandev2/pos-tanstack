ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "badge_label" varchar(40);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "specifications_html" text;
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "care_instructions_html" text;
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "highlights_json" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "video_url" varchar(255);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cms_product_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE cascade,
	"sale_id" uuid REFERENCES "sales"("id") ON DELETE set null,
	"reviewer_name" varchar(120) NOT NULL,
	"display_name_mode" varchar(16) DEFAULT 'INITIAL' NOT NULL,
	"rating" integer NOT NULL CHECK ("rating" BETWEEN 1 AND 5),
	"comment" text NOT NULL,
	"is_verified_buyer" boolean DEFAULT false NOT NULL,
	"status" varchar(24) DEFAULT 'PENDING' NOT NULL,
	"moderated_by" uuid REFERENCES "users"("id") ON DELETE set null,
	"moderated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cms_reviews_product_status_idx" ON "cms_product_reviews" USING btree ("product_id","status","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cms_reviews_status_created_idx" ON "cms_product_reviews" USING btree ("status","created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "review_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sale_id" uuid NOT NULL REFERENCES "sales"("id") ON DELETE cascade,
	"token" varchar(64) NOT NULL,
	"status" varchar(24) DEFAULT 'ACTIVE' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"submitted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "review_tokens_sale_uq" ON "review_tokens" USING btree ("sale_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "review_tokens_token_uq" ON "review_tokens" USING btree ("token");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "review_tokens_status_expires_idx" ON "review_tokens" USING btree ("status","expires_at");

