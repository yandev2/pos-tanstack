ALTER TABLE "products" ADD COLUMN "has_mentoring_benefit" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "mentoring_duration_months" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "mentoring_min_qty" numeric(14, 3) DEFAULT '1' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "customer_phone_snapshot" varchar(32);
--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "customer_address_snapshot" text;
--> statement-breakpoint
CREATE TABLE "mentoring_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mentoring_number" varchar(48) NOT NULL,
	"sale_id" uuid NOT NULL,
	"sale_item_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"product_name_snapshot" varchar(180) NOT NULL,
	"unit_snapshot" varchar(32) NOT NULL,
	"qty_purchased" numeric(14, 3) NOT NULL,
	"min_qty_snapshot" numeric(14, 3) NOT NULL,
	"duration_months_snapshot" integer NOT NULL,
	"customer_name" varchar(140) DEFAULT 'Pelanggan Umum' NOT NULL,
	"customer_phone" varchar(32),
	"customer_address" text,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"status" varchar(24) DEFAULT 'ACTIVE' NOT NULL,
	"notes" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mentoring_records" ADD CONSTRAINT "mentoring_records_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mentoring_records" ADD CONSTRAINT "mentoring_records_sale_item_id_sale_items_id_fk" FOREIGN KEY ("sale_item_id") REFERENCES "public"."sale_items"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mentoring_records" ADD CONSTRAINT "mentoring_records_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mentoring_records" ADD CONSTRAINT "mentoring_records_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mentoring_records" ADD CONSTRAINT "mentoring_records_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "mentoring_records_number_uq" ON "mentoring_records" USING btree ("mentoring_number");
--> statement-breakpoint
CREATE UNIQUE INDEX "mentoring_records_sale_item_uq" ON "mentoring_records" USING btree ("sale_item_id");
--> statement-breakpoint
CREATE INDEX "mentoring_records_status_end_idx" ON "mentoring_records" USING btree ("status","end_date");
--> statement-breakpoint
CREATE INDEX "mentoring_records_product_idx" ON "mentoring_records" USING btree ("product_id");
--> statement-breakpoint
CREATE INDEX "mentoring_records_sale_idx" ON "mentoring_records" USING btree ("sale_id");
--> statement-breakpoint
INSERT INTO "document_sequences" ("code", "prefix", "last_number") VALUES ('MENTORING', 'PDM', 0) ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role", "permission") VALUES
	('superadmin', 'mentoring:view'),
	('superadmin', 'mentoring:manage'),
	('pimpinan', 'mentoring:view'),
	('pimpinan', 'mentoring:manage'),
	('kasir', 'mentoring:view')
ON CONFLICT ("role", "permission") DO NOTHING;

