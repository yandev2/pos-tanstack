CREATE TABLE "role_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role" varchar(32) NOT NULL,
	"permission" varchar(64) NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "role_permissions_role_perm_uq" ON "role_permissions" USING btree ("role","permission");
--> statement-breakpoint
CREATE INDEX "role_permissions_role_idx" ON "role_permissions" USING btree ("role");
--> statement-breakpoint
UPDATE "users" SET "role" = CASE
	WHEN "role" = 'owner_admin' THEN 'superadmin'
	WHEN "role" = 'accountant' THEN 'pimpinan'
	WHEN "role" = 'cashier' THEN 'kasir'
	WHEN "role" IN ('superadmin', 'pimpinan', 'kasir') THEN "role"
	ELSE 'kasir'
END;
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'kasir';
--> statement-breakpoint
ALTER TABLE "app_settings" DROP COLUMN IF EXISTS "period_lock_date";
--> statement-breakpoint
ALTER TABLE "product_batches" ADD COLUMN "supplier_name" varchar(160);
--> statement-breakpoint
ALTER TABLE "product_batches" RENAME COLUMN "purchase_item_id" TO "inbound_item_id";
--> statement-breakpoint
UPDATE "product_batches" SET "source_type" = CASE
	WHEN "source_type" = 'OWN_NURSERY' THEN 'INTERNAL'
	WHEN "source_type" = 'INTERNAL' THEN 'INTERNAL'
	ELSE 'EXTERNAL'
END;
--> statement-breakpoint
CREATE TABLE "inbound_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"inbound_number" varchar(48) NOT NULL,
	"supplier_type" varchar(16) NOT NULL,
	"supplier_name" varchar(160) NOT NULL,
	"inbound_date" date NOT NULL,
	"total_amount" numeric(18, 2) NOT NULL,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inbound_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"inbound_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"product_name_snapshot" varchar(180) NOT NULL,
	"unit_snapshot" varchar(32) NOT NULL,
	"qty" numeric(14, 3) NOT NULL,
	"unit_cost" numeric(18, 2) NOT NULL,
	"subtotal" numeric(18, 2) NOT NULL,
	"batch_code" varchar(64) NOT NULL,
	"planted_at" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inbound_entries" ADD CONSTRAINT "inbound_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "inbound_items" ADD CONSTRAINT "inbound_items_inbound_id_inbound_entries_id_fk" FOREIGN KEY ("inbound_id") REFERENCES "public"."inbound_entries"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "inbound_items" ADD CONSTRAINT "inbound_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "inbound_entries_number_uq" ON "inbound_entries" USING btree ("inbound_number");
--> statement-breakpoint
CREATE INDEX "inbound_entries_date_idx" ON "inbound_entries" USING btree ("inbound_date");
--> statement-breakpoint
CREATE INDEX "inbound_entries_supplier_type_idx" ON "inbound_entries" USING btree ("supplier_type");
--> statement-breakpoint
CREATE INDEX "inbound_items_inbound_idx" ON "inbound_items" USING btree ("inbound_id");
--> statement-breakpoint
INSERT INTO "inbound_entries" ("id", "inbound_number", "supplier_type", "supplier_name", "inbound_date", "total_amount", "notes", "created_by", "created_at", "updated_at")
SELECT
	p."id",
	p."purchase_number",
	CASE WHEN p."source_type" = 'OWN_NURSERY' THEN 'INTERNAL' ELSE 'EXTERNAL' END,
	COALESCE(s."name", CASE WHEN p."source_type" = 'OWN_NURSERY' THEN 'Pembibitan Internal' ELSE 'Pemasok Luar' END),
	p."purchase_date",
	p."total_amount",
	p."notes",
	p."created_by",
	p."created_at",
	p."updated_at"
FROM "purchases" p
LEFT JOIN "suppliers" s ON s."id" = p."supplier_id";
--> statement-breakpoint
INSERT INTO "inbound_items" ("id", "inbound_id", "product_id", "product_name_snapshot", "unit_snapshot", "qty", "unit_cost", "subtotal", "batch_code", "planted_at", "created_at")
SELECT
	pi."id",
	pi."purchase_id",
	pi."product_id",
	pi."product_name_snapshot",
	pi."unit_snapshot",
	pi."qty",
	pi."unit_cost",
	pi."subtotal",
	pi."batch_code",
	pi."planted_at",
	pi."created_at"
FROM "purchase_items" pi;
--> statement-breakpoint
CREATE TABLE "stock_opnames" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"opname_number" varchar(48) NOT NULL,
	"opname_date" date NOT NULL,
	"product_id" uuid NOT NULL,
	"batch_id" uuid,
	"reason" varchar(32) NOT NULL,
	"system_qty" numeric(14, 3) NOT NULL,
	"physical_qty" numeric(14, 3) NOT NULL,
	"qty_delta" numeric(14, 3) NOT NULL,
	"unit_cost" numeric(18, 2) NOT NULL,
	"total_value" numeric(18, 2) NOT NULL,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stock_opnames" ADD CONSTRAINT "stock_opnames_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "stock_opnames" ADD CONSTRAINT "stock_opnames_batch_id_product_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."product_batches"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "stock_opnames" ADD CONSTRAINT "stock_opnames_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "stock_opnames_number_uq" ON "stock_opnames" USING btree ("opname_number");
--> statement-breakpoint
CREATE INDEX "stock_opnames_product_idx" ON "stock_opnames" USING btree ("product_id");
--> statement-breakpoint
CREATE INDEX "stock_opnames_date_idx" ON "stock_opnames" USING btree ("opname_date");
--> statement-breakpoint
INSERT INTO "stock_opnames" ("id", "opname_number", "opname_date", "product_id", "batch_id", "reason", "system_qty", "physical_qty", "qty_delta", "unit_cost", "total_value", "notes", "created_by", "created_at")
SELECT
	sa."id",
	sa."adjustment_number",
	sa."created_at"::date,
	sa."product_id",
	sa."batch_id",
	CASE WHEN sa."reason" = 'PHYSICAL_COUNT' THEN 'OPNAME_RUTIN' ELSE sa."reason" END,
	0,
	GREATEST(0, sa."qty_delta"),
	sa."qty_delta",
	sa."unit_cost",
	sa."total_value",
	sa."notes",
	sa."created_by",
	sa."created_at"
FROM "stock_adjustments" sa;
--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "profit" numeric(18, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
UPDATE "sale_items" SET "profit" = COALESCE("subtotal", 0) - COALESCE("total_cogs", 0);
--> statement-breakpoint
ALTER TABLE "sale_items" DROP COLUMN IF EXISTS "discount_amount";
--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "total_amount" numeric(18, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "total_cost" numeric(18, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "total_profit" numeric(18, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
UPDATE "sales" s SET
	"total_amount" = GREATEST(0, COALESCE(s."subtotal_amount", 0) - COALESCE(s."discount_amount", 0)),
	"total_cost" = COALESCE((SELECT SUM(si."total_cogs") FROM "sale_items" si WHERE si."sale_id" = s."id"), 0),
	"total_profit" = GREATEST(0, COALESCE(s."subtotal_amount", 0) - COALESCE(s."discount_amount", 0)) - COALESCE((SELECT SUM(si."total_cogs") FROM "sale_items" si WHERE si."sale_id" = s."id"), 0),
	"status" = CASE WHEN s."status" = 'VOID' THEN 'VOID' ELSE 'COMPLETED' END,
	"payment_method" = CASE WHEN s."payment_method" = 'BANK_TRANSFER' THEN 'BANK_TRANSFER' ELSE 'CASH' END;
--> statement-breakpoint
ALTER TABLE "sales" ALTER COLUMN "customer_name_snapshot" SET DEFAULT 'Pelanggan Umum';
--> statement-breakpoint
ALTER TABLE "sales" ALTER COLUMN "payment_method" SET DEFAULT 'CASH';
--> statement-breakpoint
ALTER TABLE "sales" ALTER COLUMN "status" SET DEFAULT 'COMPLETED';
--> statement-breakpoint
DROP INDEX IF EXISTS "sales_customer_idx";
--> statement-breakpoint
ALTER TABLE "sales" DROP CONSTRAINT IF EXISTS "sales_customer_id_customers_id_fk";
--> statement-breakpoint
ALTER TABLE "sales" DROP CONSTRAINT IF EXISTS "sales_cash_account_id_cash_accounts_id_fk";
--> statement-breakpoint
ALTER TABLE "sales" DROP CONSTRAINT IF EXISTS "sales_transfer_account_id_cash_accounts_id_fk";
--> statement-breakpoint
ALTER TABLE "sales" DROP CONSTRAINT IF EXISTS "sales_journal_entry_id_journal_entries_id_fk";
--> statement-breakpoint
ALTER TABLE "sales"
	DROP COLUMN IF EXISTS "customer_id",
	DROP COLUMN IF EXISTS "customer_whatsapp_snapshot",
	DROP COLUMN IF EXISTS "subtotal_amount",
	DROP COLUMN IF EXISTS "discount_amount",
	DROP COLUMN IF EXISTS "shipping_fee",
	DROP COLUMN IF EXISTS "grand_total",
	DROP COLUMN IF EXISTS "cash_account_id",
	DROP COLUMN IF EXISTS "cash_paid_amount",
	DROP COLUMN IF EXISTS "transfer_account_id",
	DROP COLUMN IF EXISTS "transfer_paid_amount",
	DROP COLUMN IF EXISTS "transfer_reference",
	DROP COLUMN IF EXISTS "due_amount",
	DROP COLUMN IF EXISTS "due_date",
	DROP COLUMN IF EXISTS "delivery_type",
	DROP COLUMN IF EXISTS "delivery_address",
	DROP COLUMN IF EXISTS "delivery_status",
	DROP COLUMN IF EXISTS "journal_entry_id";
--> statement-breakpoint
DROP TABLE IF EXISTS "payment_records" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "expenses" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "cash_transfers" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "cash_movements" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "cash_accounts" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "fiscal_closings" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "account_mappings" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "journal_entry_lines" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "journal_entries" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "chart_of_accounts" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "customers" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "suppliers" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "purchase_items" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "purchases" CASCADE;
--> statement-breakpoint
DROP TABLE IF EXISTS "stock_adjustments" CASCADE;
--> statement-breakpoint
UPDATE "document_sequences" SET "code" = 'INBOUND', "prefix" = 'BM' WHERE "code" = 'PURCHASE';
--> statement-breakpoint
UPDATE "document_sequences" SET "code" = 'OPNAME', "prefix" = 'OPN' WHERE "code" = 'ADJUSTMENT';
--> statement-breakpoint
DELETE FROM "document_sequences" WHERE "code" IN ('NURSERY', 'EXPENSE', 'TRANSFER', 'PAYMENT', 'JOURNAL', 'RETURN');
