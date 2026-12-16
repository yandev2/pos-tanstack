ALTER TABLE "cms_product_reviews" ADD COLUMN IF NOT EXISTS "show_on_home" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cms_reviews_home_idx" ON "cms_product_reviews" USING btree ("show_on_home","status","created_at");
--> statement-breakpoint
DELETE FROM "cms_items" WHERE "item_type" = 'TESTIMONIAL';

