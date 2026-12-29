import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './auth-system.js';
import { products } from './catalog-contacts.js';
import { sales } from './transactions.js';

export const cmsSettings = pgTable('cms_settings', {
  id: varchar('id', { length: 32 }).primaryKey().default('default'),
  siteName: varchar('site_name', { length: 120 })
    .notNull()
    .default('Unit Bisnis Bibit Sawit & Pupuk'),
  tagline: varchar('tagline', { length: 240 }),
  logoUrl: text('logo_url'),
  whatsappAdmin: varchar('whatsapp_admin', { length: 32 }).notNull().default('628110000001'),
  email: varchar('email', { length: 120 }),
  storeAddress: text('store_address'),
  copyrightText: varchar('copyright_text', { length: 180 }),
  heroBadge: varchar('hero_badge', { length: 80 }),
  heroTitle: varchar('hero_title', { length: 200 }).notNull(),
  heroSubtitle: text('hero_subtitle'),
  heroImageUrl: text('hero_image_url'),
  heroBackgroundImageUrl: text('hero_background_image_url'),
  heroOverlayOpacity: integer('hero_overlay_opacity').notNull().default(78),
  heroFloatingText: varchar('hero_floating_text', { length: 140 }),
  heroProfileVideoUrl: varchar('hero_profile_video_url', { length: 255 }),
  aboutBadge: varchar('about_badge', { length: 80 }),
  aboutTitle: varchar('about_title', { length: 160 }),
  aboutDescription: text('about_description'),
  aboutImageUrl: text('about_image_url'),
  advantagesBadge: varchar('advantages_badge', { length: 80 }),
  advantagesTitle: varchar('advantages_title', { length: 160 }),
  advantagesSubtitle: text('advantages_subtitle'),
  featuredBadge: varchar('featured_badge', { length: 80 }),
  featuredTitle: varchar('featured_title', { length: 160 }),
  testimonialsBadge: varchar('testimonials_badge', { length: 80 }),
  testimonialsTitle: varchar('testimonials_title', { length: 160 }),
  testimonialsSubtitle: text('testimonials_subtitle'),
  faqBadge: varchar('faq_badge', { length: 80 }),
  faqTitle: varchar('faq_title', { length: 160 }),
  faqSubtitle: text('faq_subtitle'),
  catalogBannerTitle: varchar('catalog_banner_title', { length: 160 }),
  catalogBannerSubtitle: text('catalog_banner_subtitle'),
  catalogBannerImageUrl: text('catalog_banner_image_url'),
  catalogBannerOverlayOpacity: integer('catalog_banner_overlay_opacity').notNull().default(78),
  sidebarPromoTitle: varchar('sidebar_promo_title', { length: 120 }),
  sidebarPromoSubtitle: varchar('sidebar_promo_subtitle', { length: 200 }),
  sidebarPromoImageUrl: text('sidebar_promo_image_url'),
  sidebarPromoUrl: varchar('sidebar_promo_url', { length: 255 }),
  bottomCtaTitle: varchar('bottom_cta_title', { length: 160 }),
  bottomCtaSubtitle: text('bottom_cta_subtitle'),
  bottomCtaImageUrl: text('bottom_cta_image_url'),
  bottomCtaButtonLabel: varchar('bottom_cta_button_label', { length: 60 }),
  highlightsJson: jsonb('highlights_json').notNull().default([]),
  socialLinksJson: jsonb('social_links_json').notNull().default({}),
  openingHours: varchar('opening_hours', { length: 160 }),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const cmsItems = pgTable(
  'cms_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    itemType: varchar('item_type', { length: 24 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    subtitle: varchar('subtitle', { length: 180 }),
    content: text('content').notNull(),
    imageUrl: text('image_url'),
    icon: varchar('icon', { length: 80 }),
    rating: integer('rating').notNull().default(5),
    isFeatured: boolean('is_featured').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('cms_items_type_order_idx').on(t.itemType, t.sortOrder)],
);

export const cmsMenus = pgTable(
  'cms_menus',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    location: varchar('location', { length: 24 }).notNull(),
    label: varchar('label', { length: 80 }).notNull(),
    targetUrl: varchar('target_url', { length: 255 }).notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('cms_menus_loc_order_idx').on(t.location, t.sortOrder)],
);

export const cmsPages = pgTable(
  'cms_pages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: varchar('slug', { length: 120 }).notNull(),
    title: varchar('title', { length: 160 }).notNull(),
    content: text('content').notNull(),
    menuGroup: varchar('menu_group', { length: 24 }).notNull().default('FOOTER_INFO'),
    sortOrder: integer('sort_order').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(true),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('cms_pages_slug_uq').on(t.slug),
    index('cms_pages_group_order_idx').on(t.menuGroup, t.sortOrder),
  ],
);

export const cmsProductReviews = pgTable(
  'cms_product_reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    saleId: uuid('sale_id').references(() => sales.id, { onDelete: 'set null' }),
    reviewerName: varchar('reviewer_name', { length: 120 }).notNull(),
    displayNameMode: varchar('display_name_mode', { length: 16 }).notNull().default('INITIAL'),
    rating: integer('rating').notNull(),
    comment: text('comment').notNull(),
    isVerifiedBuyer: boolean('is_verified_buyer').notNull().default(false),
    status: varchar('status', { length: 24 }).notNull().default('PENDING'),
    showOnHome: boolean('show_on_home').notNull().default(false),
    moderatedBy: uuid('moderated_by').references(() => users.id, { onDelete: 'set null' }),
    moderatedAt: timestamp('moderated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('cms_reviews_product_status_idx').on(t.productId, t.status, t.createdAt),
    index('cms_reviews_status_created_idx').on(t.status, t.createdAt),
    index('cms_reviews_home_idx').on(t.showOnHome, t.status, t.createdAt),
    uniqueIndex('cms_reviews_sale_product_uq')
      .on(t.saleId, t.productId)
      .where(sql`${t.saleId} IS NOT NULL`),
  ],
);

export const reviewTokens = pgTable(
  'review_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    token: varchar('token', { length: 64 }).notNull(),
    status: varchar('status', { length: 24 }).notNull().default('ACTIVE'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('review_tokens_sale_uq').on(t.saleId),
    uniqueIndex('review_tokens_token_uq').on(t.token),
    index('review_tokens_status_expires_idx').on(t.status, t.expiresAt),
  ],
);
