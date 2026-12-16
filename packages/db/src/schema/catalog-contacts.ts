import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sku: varchar('sku', { length: 64 }).notNull(),
    slug: varchar('slug', { length: 160 }).notNull(),
    name: varchar('name', { length: 180 }).notNull(),
    productType: varchar('product_type', { length: 24 }).notNull(),
    baseUnit: varchar('base_unit', { length: 32 }).notNull(),
    retailUnitName: varchar('retail_unit_name', { length: 32 }),
    retailConversionFactor: numeric('retail_conversion_factor', { precision: 14, scale: 3 }),
    maxAgeMonths: integer('max_age_months'),
    stockQty: numeric('stock_qty', { precision: 14, scale: 3 }).notNull().default('0'),
    minStock: numeric('min_stock', { precision: 14, scale: 3 }).notNull().default('0'),
    lastPurchasePrice: numeric('last_purchase_price', { precision: 18, scale: 2 })
      .notNull()
      .default('0'),
    sellingPrice: numeric('selling_price', { precision: 18, scale: 2 }).notNull().default('0'),
    compareAtPrice: numeric('compare_at_price', { precision: 18, scale: 2 }),
    badgeLabel: varchar('badge_label', { length: 40 }),
    shortDescription: text('short_description'),
    descriptionHtml: text('description_html'),
    specificationsHtml: text('specifications_html'),
    careInstructionsHtml: text('care_instructions_html'),
    highlightsJson: jsonb('highlights_json').notNull().default([]),
    videoUrl: varchar('video_url', { length: 255 }),
    imageUrl: text('image_url'),
    secondaryImageUrl: text('secondary_image_url'),
    showOnWeb: boolean('show_on_web').notNull().default(true),
    isFeatured: boolean('is_featured').notNull().default(false),
    hasMentoringBenefit: boolean('has_mentoring_benefit').notNull().default(false),
    mentoringDurationMonths: integer('mentoring_duration_months').notNull().default(0),
    mentoringMinQty: numeric('mentoring_min_qty', { precision: 14, scale: 3 })
      .notNull()
      .default('1'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('products_sku_uq').on(t.sku),
    uniqueIndex('products_slug_uq').on(t.slug),
    index('products_type_active_idx').on(t.productType, t.isActive),
    index('products_web_featured_idx').on(t.showOnWeb, t.isFeatured),
  ],
);

export const productBatches = pgTable(
  'product_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    batchCode: varchar('batch_code', { length: 64 }).notNull(),
    sourceType: varchar('source_type', { length: 24 }).notNull(),
    supplierName: varchar('supplier_name', { length: 160 }),
    inboundItemId: uuid('inbound_item_id'),
    receivedAt: date('received_at').notNull(),
    plantedAt: date('planted_at'),
    initialQty: numeric('initial_qty', { precision: 14, scale: 3 }).notNull(),
    remainingQty: numeric('remaining_qty', { precision: 14, scale: 3 }).notNull(),
    unitCost: numeric('unit_cost', { precision: 18, scale: 2 }).notNull(),
    sellingPrice: numeric('selling_price', { precision: 18, scale: 2 }).notNull().default('0'),
    notes: text('notes'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('product_batches_product_code_uq').on(t.productId, t.batchCode),
    index('product_batches_fifo_idx').on(t.productId, t.receivedAt, t.remainingQty),
    index('product_batches_planted_idx').on(t.productId, t.plantedAt),
  ],
);
