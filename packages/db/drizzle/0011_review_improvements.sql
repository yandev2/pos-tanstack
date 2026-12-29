CREATE UNIQUE INDEX IF NOT EXISTS "cms_reviews_sale_product_uq" ON "cms_product_reviews" USING btree ("sale_id","product_id") WHERE "sale_id" IS NOT NULL;

