ALTER TABLE "product_batches" ADD COLUMN "selling_price" numeric(18, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
ALTER TABLE "inbound_items" ADD COLUMN "selling_price" numeric(18, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
UPDATE "product_batches" pb
SET "selling_price" = p."selling_price"
FROM "products" p
WHERE pb."product_id" = p."id" AND pb."selling_price" = 0;
--> statement-breakpoint
UPDATE "inbound_items" ii
SET "selling_price" = p."selling_price"
FROM "products" p
WHERE ii."product_id" = p."id" AND ii."selling_price" = 0;

