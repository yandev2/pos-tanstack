ALTER TABLE "cms_settings" ADD COLUMN "site_name" varchar(120) DEFAULT 'Unit Bisnis Bibit Sawit & Pupuk' NOT NULL;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "tagline" varchar(240);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "logo_url" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "whatsapp_admin" varchar(32) DEFAULT '628110000001' NOT NULL;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "email" varchar(120);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "store_address" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "copyright_text" varchar(180);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "hero_badge" varchar(80);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "hero_background_image_url" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "hero_overlay_opacity" integer DEFAULT 78 NOT NULL;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "hero_floating_text" varchar(140);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "hero_profile_video_url" varchar(255);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "about_badge" varchar(80);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "about_title" varchar(160);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "about_description" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "about_image_url" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "advantages_badge" varchar(80);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "advantages_title" varchar(160);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "advantages_subtitle" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "featured_badge" varchar(80);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "featured_title" varchar(160);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "testimonials_badge" varchar(80);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "testimonials_title" varchar(160);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "testimonials_subtitle" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "faq_badge" varchar(80);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "faq_title" varchar(160);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "faq_subtitle" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "catalog_banner_title" varchar(160);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "catalog_banner_subtitle" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "catalog_banner_image_url" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "sidebar_promo_title" varchar(120);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "sidebar_promo_subtitle" varchar(200);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "sidebar_promo_image_url" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "sidebar_promo_url" varchar(255);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "bottom_cta_title" varchar(160);
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "bottom_cta_subtitle" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "bottom_cta_image_url" text;
--> statement-breakpoint
ALTER TABLE "cms_settings" ADD COLUMN "bottom_cta_button_label" varchar(60);
--> statement-breakpoint
ALTER TABLE "cms_items" ALTER COLUMN "subtitle" TYPE varchar(180);
--> statement-breakpoint
ALTER TABLE "cms_items" ADD COLUMN "image_url" text;
--> statement-breakpoint
ALTER TABLE "cms_items" ADD COLUMN "icon" varchar(80);
--> statement-breakpoint
ALTER TABLE "cms_items" ADD COLUMN "rating" integer DEFAULT 5 NOT NULL;
--> statement-breakpoint
ALTER TABLE "cms_items" ADD COLUMN "is_featured" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
CREATE TABLE "cms_menus" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"location" varchar(24) NOT NULL,
	"label" varchar(80) NOT NULL,
	"target_url" varchar(255) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cms_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(120) NOT NULL,
	"title" varchar(160) NOT NULL,
	"content" text NOT NULL,
	"menu_group" varchar(24) DEFAULT 'FOOTER_INFO' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_published" boolean DEFAULT true NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cms_pages" ADD CONSTRAINT "cms_pages_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "cms_menus_loc_order_idx" ON "cms_menus" USING btree ("location","sort_order");
--> statement-breakpoint
CREATE UNIQUE INDEX "cms_pages_slug_uq" ON "cms_pages" USING btree ("slug");
--> statement-breakpoint
CREATE INDEX "cms_pages_group_order_idx" ON "cms_pages" USING btree ("menu_group","sort_order");
--> statement-breakpoint
UPDATE "cms_settings" cs
SET
  "site_name" = COALESCE(NULLIF(a."store_name", ''), cs."site_name"),
  "tagline" = COALESCE(cs."tagline", a."store_tagline"),
  "whatsapp_admin" = COALESCE(NULLIF(a."store_whatsapp", ''), cs."whatsapp_admin"),
  "store_address" = COALESCE(cs."store_address", a."store_address")
FROM "app_settings" a
WHERE cs."id" = 'default' AND a."id" = 'default';

