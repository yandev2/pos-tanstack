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
import { users } from './auth-system.js';
import { productBatches, products } from './catalog-contacts.js';

export const inboundEntries = pgTable(
  'inbound_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    inboundNumber: varchar('inbound_number', { length: 48 }).notNull(),
    supplierType: varchar('supplier_type', { length: 16 }).notNull(),
    supplierName: varchar('supplier_name', { length: 160 }).notNull(),
    inboundDate: date('inbound_date').notNull(),
    totalAmount: numeric('total_amount', { precision: 18, scale: 2 }).notNull(),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('inbound_entries_number_uq').on(t.inboundNumber),
    index('inbound_entries_date_idx').on(t.inboundDate),
    index('inbound_entries_supplier_type_idx').on(t.supplierType),
  ],
);

export const inboundItems = pgTable(
  'inbound_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    inboundId: uuid('inbound_id')
      .notNull()
      .references(() => inboundEntries.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    productNameSnapshot: varchar('product_name_snapshot', { length: 180 }).notNull(),
    unitSnapshot: varchar('unit_snapshot', { length: 32 }).notNull(),
    qty: numeric('qty', { precision: 14, scale: 3 }).notNull(),
    unitCost: numeric('unit_cost', { precision: 18, scale: 2 }).notNull(),
    sellingPrice: numeric('selling_price', { precision: 18, scale: 2 }).notNull().default('0'),
    subtotal: numeric('subtotal', { precision: 18, scale: 2 }).notNull(),
    batchCode: varchar('batch_code', { length: 64 }).notNull(),
    plantedAt: date('planted_at'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('inbound_items_inbound_idx').on(t.inboundId)],
);

export const sales = pgTable(
  'sales',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    invoiceNumber: varchar('invoice_number', { length: 48 }).notNull(),
    customerNameSnapshot: varchar('customer_name_snapshot', { length: 140 })
      .notNull()
      .default('Pelanggan Umum'),
    customerPhoneSnapshot: varchar('customer_phone_snapshot', { length: 32 }),
    customerAddressSnapshot: text('customer_address_snapshot'),
    saleDate: date('sale_date').notNull(),
    totalAmount: numeric('total_amount', { precision: 18, scale: 2 }).notNull(),
    totalCost: numeric('total_cost', { precision: 18, scale: 2 }).notNull().default('0'),
    totalProfit: numeric('total_profit', { precision: 18, scale: 2 }).notNull().default('0'),
    voidedAmount: numeric('voided_amount', { precision: 18, scale: 2 }).notNull().default('0'),
    voidedCost: numeric('voided_cost', { precision: 18, scale: 2 }).notNull().default('0'),
    paymentMethod: varchar('payment_method', { length: 24 }).notNull().default('CASH'),
    paidAmount: numeric('paid_amount', { precision: 18, scale: 2 }).notNull().default('0'),
    status: varchar('status', { length: 24 }).notNull().default('COMPLETED'),
    notes: text('notes'),
    voidedAt: timestamp('voided_at', { withTimezone: true }),
    voidedBy: uuid('voided_by').references(() => users.id, { onDelete: 'set null' }),
    voidReason: text('void_reason'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('sales_invoice_uq').on(t.invoiceNumber),
    index('sales_date_status_idx').on(t.saleDate, t.status),
  ],
);

export const saleItems = pgTable(
  'sale_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    productNameSnapshot: varchar('product_name_snapshot', { length: 180 }).notNull(),
    productTypeSnapshot: varchar('product_type_snapshot', { length: 24 }).notNull(),
    unitSnapshot: varchar('unit_snapshot', { length: 32 }).notNull(),
    qty: numeric('qty', { precision: 14, scale: 3 }).notNull(),
    unitPrice: numeric('unit_price', { precision: 18, scale: 2 }).notNull(),
    subtotal: numeric('subtotal', { precision: 18, scale: 2 }).notNull(),
    totalCogs: numeric('total_cogs', { precision: 18, scale: 2 }).notNull().default('0'),
    profit: numeric('profit', { precision: 18, scale: 2 }).notNull().default('0'),
    voidedQty: numeric('voided_qty', { precision: 14, scale: 3 }).notNull().default('0'),
    voidedSubtotal: numeric('voided_subtotal', { precision: 18, scale: 2 }).notNull().default('0'),
    voidedCogs: numeric('voided_cogs', { precision: 18, scale: 2 }).notNull().default('0'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sale_items_sale_idx').on(t.saleId)],
);

export const saleItemBatches = pgTable(
  'sale_item_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    saleItemId: uuid('sale_item_id')
      .notNull()
      .references(() => saleItems.id, { onDelete: 'cascade' }),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => productBatches.id, { onDelete: 'restrict' }),
    qty: numeric('qty', { precision: 14, scale: 3 }).notNull(),
    voidedQty: numeric('voided_qty', { precision: 14, scale: 3 }).notNull().default('0'),
    unitCost: numeric('unit_cost', { precision: 18, scale: 2 }).notNull(),
    totalCost: numeric('total_cost', { precision: 18, scale: 2 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('sale_item_batches_item_idx').on(t.saleItemId),
    index('sale_item_batches_batch_idx').on(t.batchId),
  ],
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    batchId: uuid('batch_id').references(() => productBatches.id, { onDelete: 'restrict' }),
    movementType: varchar('movement_type', { length: 32 }).notNull(),
    qtyDelta: numeric('qty_delta', { precision: 14, scale: 3 }).notNull(),
    balanceAfter: numeric('balance_after', { precision: 14, scale: 3 }).notNull(),
    unitCost: numeric('unit_cost', { precision: 18, scale: 2 }).notNull().default('0'),
    referenceType: varchar('reference_type', { length: 48 }).notNull(),
    referenceId: varchar('reference_id', { length: 64 }).notNull(),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('stock_movements_product_date_idx').on(t.productId, t.createdAt),
    index('stock_movements_batch_idx').on(t.batchId),
  ],
);

export const stockOpnames = pgTable(
  'stock_opnames',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    opnameNumber: varchar('opname_number', { length: 48 }).notNull(),
    opnameDate: date('opname_date').notNull(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    batchId: uuid('batch_id').references(() => productBatches.id, { onDelete: 'restrict' }),
    reason: varchar('reason', { length: 32 }).notNull(),
    systemQty: numeric('system_qty', { precision: 14, scale: 3 }).notNull(),
    physicalQty: numeric('physical_qty', { precision: 14, scale: 3 }).notNull(),
    qtyDelta: numeric('qty_delta', { precision: 14, scale: 3 }).notNull(),
    unitCost: numeric('unit_cost', { precision: 18, scale: 2 }).notNull(),
    totalValue: numeric('total_value', { precision: 18, scale: 2 }).notNull(),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('stock_opnames_number_uq').on(t.opnameNumber),
    index('stock_opnames_product_idx').on(t.productId),
    index('stock_opnames_date_idx').on(t.opnameDate),
  ],
);

export const mentoringRecords = pgTable(
  'mentoring_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    mentoringNumber: varchar('mentoring_number', { length: 48 }).notNull(),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    saleItemId: uuid('sale_item_id')
      .notNull()
      .references(() => saleItems.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    productNameSnapshot: varchar('product_name_snapshot', { length: 180 }).notNull(),
    unitSnapshot: varchar('unit_snapshot', { length: 32 }).notNull(),
    qtyPurchased: numeric('qty_purchased', { precision: 14, scale: 3 }).notNull(),
    minQtySnapshot: numeric('min_qty_snapshot', { precision: 14, scale: 3 }).notNull(),
    durationMonthsSnapshot: integer('duration_months_snapshot').notNull(),
    customerName: varchar('customer_name', { length: 140 }).notNull().default('Pelanggan Umum'),
    customerPhone: varchar('customer_phone', { length: 32 }),
    customerAddress: text('customer_address'),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    status: varchar('status', { length: 24 }).notNull().default('ACTIVE'),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('mentoring_records_number_uq').on(t.mentoringNumber),
    uniqueIndex('mentoring_records_sale_item_uq').on(t.saleItemId),
    index('mentoring_records_status_end_idx').on(t.status, t.endDate),
    index('mentoring_records_product_idx').on(t.productId),
    index('mentoring_records_sale_idx').on(t.saleId),
  ],
);

export const saleVoids = pgTable(
  'sale_voids',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    voidNumber: varchar('void_number', { length: 48 }).notNull(),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    voidDate: date('void_date').notNull(),
    reason: text('reason').notNull(),
    totalVoidAmount: numeric('total_void_amount', { precision: 18, scale: 2 })
      .notNull()
      .default('0'),
    totalLossAmount: numeric('total_loss_amount', { precision: 18, scale: 2 })
      .notNull()
      .default('0'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('sale_voids_number_uq').on(t.voidNumber),
    index('sale_voids_sale_idx').on(t.saleId),
    index('sale_voids_date_idx').on(t.voidDate),
  ],
);

export const saleVoidItems = pgTable(
  'sale_void_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    saleVoidId: uuid('sale_void_id')
      .notNull()
      .references(() => saleVoids.id, { onDelete: 'cascade' }),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    saleItemId: uuid('sale_item_id')
      .notNull()
      .references(() => saleItems.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    productNameSnapshot: varchar('product_name_snapshot', { length: 180 }).notNull(),
    unitSnapshot: varchar('unit_snapshot', { length: 32 }).notNull(),
    qtyVoided: numeric('qty_voided', { precision: 14, scale: 3 }).notNull(),
    condition: varchar('condition', { length: 16 }).notNull(),
    restoredToStock: boolean('restored_to_stock').notNull(),
    unitPrice: numeric('unit_price', { precision: 18, scale: 2 }).notNull(),
    voidAmount: numeric('void_amount', { precision: 18, scale: 2 }).notNull(),
    unitCost: numeric('unit_cost', { precision: 18, scale: 2 }).notNull(),
    totalCost: numeric('total_cost', { precision: 18, scale: 2 }).notNull(),
    lossAmount: numeric('loss_amount', { precision: 18, scale: 2 }).notNull().default('0'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('sale_void_items_void_idx').on(t.saleVoidId),
    index('sale_void_items_sale_idx').on(t.saleId),
    index('sale_void_items_product_idx').on(t.productId),
  ],
);

export const exportJobs = pgTable(
  'export_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    jobNumber: varchar('job_number', { length: 48 }).notNull(),
    modulesJson: jsonb('modules_json').notNull().default([]),
    includeAllModules: boolean('include_all_modules').notNull().default(false),
    dateFrom: date('date_from'),
    dateTo: date('date_to'),
    status: varchar('status', { length: 24 }).notNull().default('QUEUED'),
    totalRows: integer('total_rows').notNull().default(0),
    fileName: varchar('file_name', { length: 200 }).notNull(),
    storageKey: text('storage_key'),
    fileSizeBytes: integer('file_size_bytes'),
    errorMessage: text('error_message'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    expiredAt: timestamp('expired_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('export_jobs_number_uq').on(t.jobNumber),
    index('export_jobs_status_created_idx').on(t.status, t.createdAt),
    index('export_jobs_expires_status_idx').on(t.expiresAt, t.status),
    index('export_jobs_created_by_idx').on(t.createdBy, t.createdAt),
  ],
);
