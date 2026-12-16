import { z } from 'zod';
import { PAYMENT_METHOD, PRODUCT_TYPE } from './constants.js';

export const SALE_STATUS = {
  Completed: 'COMPLETED',
  PartialVoid: 'PARTIAL_VOID',
  Void: 'VOID',
} as const;
export type SaleStatus = (typeof SALE_STATUS)[keyof typeof SALE_STATUS];

export const VOID_ITEM_CONDITION = {
  Good: 'GOOD',
  Damaged: 'DAMAGED',
} as const;
export type VoidItemCondition = (typeof VOID_ITEM_CONDITION)[keyof typeof VOID_ITEM_CONDITION];

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const posSaleItemInputSchema = z.object({
  productId: z.string().uuid(),
  qty: z.coerce.number().positive('Kuantitas harus lebih dari 0'),
  unitPrice: z.coerce.number().min(0).optional(),
  preferredBatchId: z.string().uuid().nullable().optional(),
});
export type PosSaleItemInput = z.infer<typeof posSaleItemInputSchema>;

export const createPosSaleSchema = z.object({
  saleDate: z.string().regex(isoDateRegex, 'Format tanggal harus YYYY-MM-DD'),
  customerName: z.string().trim().min(1).max(140).default('Pelanggan Umum'),
  customerPhone: z.string().trim().max(32).nullable().optional(),
  customerAddress: z.string().trim().max(300).nullable().optional(),
  paymentMethod: z
    .enum([PAYMENT_METHOD.Cash, PAYMENT_METHOD.BankTransfer])
    .default(PAYMENT_METHOD.Cash),
  paidAmount: z.coerce.number().min(0).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  items: z.array(posSaleItemInputSchema).min(1, 'Keranjang belanja minimal memiliki 1 item'),
});
export type CreatePosSaleInput = z.infer<typeof createPosSaleSchema>;

export const saleListQuerySchema = z.object({
  startDate: z.string().regex(isoDateRegex).optional(),
  endDate: z.string().regex(isoDateRegex).optional(),
  status: z.enum([SALE_STATUS.Completed, SALE_STATUS.PartialVoid, SALE_STATUS.Void]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type SaleListQuery = z.infer<typeof saleListQuerySchema>;

export const voidSaleItemInputSchema = z.object({
  saleItemId: z.string().uuid(),
  qty: z.coerce.number().positive('Jumlah item void harus lebih dari 0'),
  condition: z.enum([VOID_ITEM_CONDITION.Good, VOID_ITEM_CONDITION.Damaged]),
});
export type VoidSaleItemInput = z.infer<typeof voidSaleItemInputSchema>;

export const voidSaleSchema = z.object({
  reason: z.string().trim().min(3, 'Alasan pembatalan (Void) wajib diisi').max(300),
  items: z.array(voidSaleItemInputSchema).min(1).optional(),
});
export type VoidSaleInput = z.infer<typeof voidSaleSchema>;

export const voidListQuerySchema = z.object({
  productId: z.string().uuid().optional(),
  condition: z.enum([VOID_ITEM_CONDITION.Good, VOID_ITEM_CONDITION.Damaged]).optional(),
  startDate: z.string().regex(isoDateRegex).optional(),
  endDate: z.string().regex(isoDateRegex).optional(),
  search: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});
export type VoidListQuery = z.infer<typeof voidListQuerySchema>;

export const profitReportQuerySchema = z.object({
  startDate: z.string().regex(isoDateRegex).optional(),
  endDate: z.string().regex(isoDateRegex).optional(),
  productType: z.enum([PRODUCT_TYPE.BibitSawit, PRODUCT_TYPE.Pupuk]).optional(),
});
export type ProfitReportQuery = z.infer<typeof profitReportQuerySchema>;
