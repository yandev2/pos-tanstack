ALTER TABLE "sales" ADD COLUMN "voided_amount" numeric(18, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "voided_cost" numeric(18, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "voided_qty" numeric(14, 3) DEFAULT '0' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "voided_subtotal" numeric(18, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "voided_cogs" numeric(18, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sale_item_batches" ADD COLUMN "voided_qty" numeric(14, 3) DEFAULT '0' NOT NULL;
--> statement-breakpoint
CREATE TABLE "sale_voids" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"void_number" varchar(48) NOT NULL,
	"sale_id" uuid NOT NULL,
	"void_date" date NOT NULL,
	"reason" text NOT NULL,
	"total_void_amount" numeric(18, 2) DEFAULT '0' NOT NULL,
	"total_loss_amount" numeric(18, 2) DEFAULT '0' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sale_void_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sale_void_id" uuid NOT NULL,
	"sale_id" uuid NOT NULL,
	"sale_item_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"product_name_snapshot" varchar(180) NOT NULL,
	"unit_snapshot" varchar(32) NOT NULL,
	"qty_voided" numeric(14, 3) NOT NULL,
	"condition" varchar(16) NOT NULL,
	"restored_to_stock" boolean NOT NULL,
	"unit_price" numeric(18, 2) NOT NULL,
	"void_amount" numeric(18, 2) NOT NULL,
	"unit_cost" numeric(18, 2) NOT NULL,
	"total_cost" numeric(18, 2) NOT NULL,
	"loss_amount" numeric(18, 2) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sale_voids" ADD CONSTRAINT "sale_voids_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sale_voids" ADD CONSTRAINT "sale_voids_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sale_void_items" ADD CONSTRAINT "sale_void_items_sale_void_id_sale_voids_id_fk" FOREIGN KEY ("sale_void_id") REFERENCES "public"."sale_voids"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sale_void_items" ADD CONSTRAINT "sale_void_items_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sale_void_items" ADD CONSTRAINT "sale_void_items_sale_item_id_sale_items_id_fk" FOREIGN KEY ("sale_item_id") REFERENCES "public"."sale_items"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sale_void_items" ADD CONSTRAINT "sale_void_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "sale_voids_number_uq" ON "sale_voids" USING btree ("void_number");
--> statement-breakpoint
CREATE INDEX "sale_voids_sale_idx" ON "sale_voids" USING btree ("sale_id");
--> statement-breakpoint
CREATE INDEX "sale_voids_date_idx" ON "sale_voids" USING btree ("void_date");
--> statement-breakpoint
CREATE INDEX "sale_void_items_void_idx" ON "sale_void_items" USING btree ("sale_void_id");
--> statement-breakpoint
CREATE INDEX "sale_void_items_sale_idx" ON "sale_void_items" USING btree ("sale_id");
--> statement-breakpoint
CREATE INDEX "sale_void_items_product_idx" ON "sale_void_items" USING btree ("product_id");
--> statement-breakpoint
INSERT INTO "document_sequences" ("code", "prefix", "last_number") VALUES ('SALE_VOID', 'VOID', 0) ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
UPDATE "sales" SET "voided_amount" = "total_amount", "voided_cost" = "total_cost" WHERE "status" = 'VOID' AND "voided_amount" = 0;

