import { z } from 'zod';
import { PRODUCT_TYPE, SUPPLIER_TYPE } from './constants.js';

export const STOCK_MOVEMENT_TYPE = {
  Inbound: 'INBOUND',
  Opname: 'OPNAME',
  SaleOut: 'SALE_OUT',
  SaleVoidIn: 'SALE_VOID_IN',
} as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPE)[keyof typeof STOCK_MOVEMENT_TYPE];

export const STOCK_OPNAME_REASON = {
  PhysicalCount: 'OPNAME_RUTIN',
  SeedlingDead: 'SEEDLING_DEAD',
  OverAgeCull: 'OVER_AGE_CULL',
  FertilizerDamaged: 'FERTILIZER_DAMAGED',
  InternalUse: 'INTERNAL_USE',
} as const;
export type StockOpnameReason = (typeof STOCK_OPNAME_REASON)[keyof typeof STOCK_OPNAME_REASON];

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(255)
  .refine(
    (v) => v === '' || /^https?:\/\/.+/i.test(v),
    'URL video harus diawali http:// atau https://',
  )
  .transform((v) => (v === '' ? null : v));

export const createProductSchema = z.object({
  sku: z.string().trim().min(2).max(64),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(160)
    .regex(/^[a-z0-9-]+$/, 'Slug hanya boleh huruf kecil, angka, dan strip'),
  name: z.string().trim().min(2).max(180),
  productType: z.enum([PRODUCT_TYPE.BibitSawit, PRODUCT_TYPE.Pupuk]),
  baseUnit: z.string().trim().min(1).max(32),
  retailUnitName: z.string().trim().max(32).nullable().optional(),
  retailConversionFactor: z.coerce.number().positive().nullable().optional(),
  maxAgeMonths: z.coerce.number().int().min(1).max(60).nullable().optional(),
  initialStock: z.coerce.number().min(0).default(0),
  minStock: z.coerce.number().min(0).default(0),
  purchasePrice: z.coerce.number().min(0, 'Harga beli tidak boleh negatif').default(0),
  sellingPrice: z.coerce.number().min(0, 'Harga jual tidak boleh negatif').default(0),
  compareAtPrice: z.coerce.number().min(0).nullable().optional(),
  badgeLabel: z.string().trim().max(40).nullable().optional(),
  shortDescription: z.string().trim().max(500).nullable().optional(),
  descriptionHtml: z.string().max(20000).nullable().optional(),
  specificationsHtml: z.string().max(20000).nullable().optional(),
  careInstructionsHtml: z.string().max(20000).nullable().optional(),
  highlights: z.array(z.string().trim().min(1).max(160)).max(3).optional(),
  videoUrl: safeHttpUrlSchema.nullable().optional(),
  imageUrl: z.string().trim().max(500).nullable().optional(),
  secondaryImageUrl: z.string().trim().max(500).nullable().optional(),
  showOnWeb: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  hasMentoringBenefit: z.boolean().default(false),
  mentoringDurationMonths: z.coerce.number().int().min(0).max(120).default(0),
  mentoringMinQty: z.coerce.number().min(0).default(1),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = z.object({
  sku: z.string().trim().min(2).max(64).optional(),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(160)
    .regex(/^[a-z0-9-]+$/, 'Slug hanya boleh huruf kecil, angka, dan strip')
    .optional(),
  name: z.string().trim().min(2).max(180).optional(),
  productType: z.enum([PRODUCT_TYPE.BibitSawit, PRODUCT_TYPE.Pupuk]).optional(),
  baseUnit: z.string().trim().min(1).max(32).optional(),
  retailUnitName: z.string().trim().max(32).nullable().optional(),
  retailConversionFactor: z.coerce.number().positive().nullable().optional(),
  maxAgeMonths: z.coerce.number().int().min(1).max(60).nullable().optional(),
  minStock: z.coerce.number().min(0).optional(),
  purchasePrice: z.coerce.number().min(0, 'Harga beli tidak boleh negatif').optional(),
  sellingPrice: z.coerce.number().min(0, 'Harga jual tidak boleh negatif').optional(),
  compareAtPrice: z.coerce.number().min(0).nullable().optional(),
  badgeLabel: z.string().trim().max(40).nullable().optional(),
  shortDescription: z.string().trim().max(500).nullable().optional(),
  descriptionHtml: z.string().max(20000).nullable().optional(),
  specificationsHtml: z.string().max(20000).nullable().optional(),
  careInstructionsHtml: z.string().max(20000).nullable().optional(),
  highlights: z.array(z.string().trim().min(1).max(160)).max(3).optional(),
  videoUrl: safeHttpUrlSchema.nullable().optional(),
  imageUrl: z.string().trim().max(500).nullable().optional(),
  secondaryImageUrl: z.string().trim().max(500).nullable().optional(),
  showOnWeb: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  hasMentoringBenefit: z.boolean().optional(),
  mentoringDurationMonths: z.coerce.number().int().min(0).max(120).optional(),
  mentoringMinQty: z.coerce.number().min(0).optional(),
  isActive: z.boolean().optional(),
});
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const productListQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  productType: z.enum([PRODUCT_TYPE.BibitSawit, PRODUCT_TYPE.Pupuk]).optional(),
  activeOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});
export type ProductListQuery = z.infer<typeof productListQuerySchema>;

export const stockInboundItemSchema = z.object({
  productId: z.string().uuid(),
  qty: z.coerce.number().positive('Kuantitas harus lebih dari 0'),
  unitCost: z.coerce.number().min(0, 'Harga beli tidak boleh negatif'),
  sellingPrice: z.coerce.number().min(0, 'Harga jual tidak boleh negatif'),
  batchCode: z.string().trim().min(2).max(64).optional(),
  ageMonthsAtReceipt: z.coerce.number().int().min(0).max(60).optional(),
  plantedAt: z.string().regex(isoDateRegex).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});
export type StockInboundItemInput = z.infer<typeof stockInboundItemSchema>;

export const createStockInboundSchema = z.object({
  supplierType: z.enum([SUPPLIER_TYPE.Internal, SUPPLIER_TYPE.External]),
  supplierName: z
    .string()
    .trim()
    .min(2, 'Nama pemasok / sumber wajib ditulis (minimal 2 karakter)')
    .max(160),
  inboundDate: z.string().regex(isoDateRegex, 'Format tanggal harus YYYY-MM-DD'),
  notes: z.string().trim().max(500).nullable().optional(),
  items: z.array(stockInboundItemSchema).min(1, 'Minimal 1 item produk wajib diisi'),
});
export type CreateStockInboundInput = z.infer<typeof createStockInboundSchema>;

export const inboundListQuerySchema = z.object({
  supplierType: z.enum([SUPPLIER_TYPE.Internal, SUPPLIER_TYPE.External]).optional(),
  productId: z.string().uuid('ID produk tidak valid').optional(),
  startDate: z.string().regex(isoDateRegex, 'Format tanggal mulai harus YYYY-MM-DD').optional(),
  endDate: z.string().regex(isoDateRegex, 'Format tanggal akhir harus YYYY-MM-DD').optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type InboundListQuery = z.infer<typeof inboundListQuerySchema>;

export const createStockOpnameSchema = z.object({
  opnameDate: z.string().regex(isoDateRegex, 'Format tanggal harus YYYY-MM-DD'),
  productId: z.string().uuid(),
  batchId: z.string().uuid().nullable().optional(),
  physicalStock: z.coerce.number().min(0, 'Stok fisik tidak boleh negatif'),
  reason: z.enum([
    STOCK_OPNAME_REASON.PhysicalCount,
    STOCK_OPNAME_REASON.SeedlingDead,
    STOCK_OPNAME_REASON.OverAgeCull,
    STOCK_OPNAME_REASON.FertilizerDamaged,
    STOCK_OPNAME_REASON.InternalUse,
  ]),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type CreateStockOpnameInput = z.infer<typeof createStockOpnameSchema>;

export const opnameListQuerySchema = z.object({
  reason: z
    .enum([
      STOCK_OPNAME_REASON.PhysicalCount,
      STOCK_OPNAME_REASON.SeedlingDead,
      STOCK_OPNAME_REASON.OverAgeCull,
      STOCK_OPNAME_REASON.FertilizerDamaged,
      STOCK_OPNAME_REASON.InternalUse,
    ])
    .optional(),
  productId: z.string().uuid('ID produk tidak valid').optional(),
  startDate: z.string().regex(isoDateRegex, 'Format tanggal mulai harus YYYY-MM-DD').optional(),
  endDate: z.string().regex(isoDateRegex, 'Format tanggal akhir harus YYYY-MM-DD').optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type OpnameListQuery = z.infer<typeof opnameListQuerySchema>;
