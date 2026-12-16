import { z } from 'zod';

export const EXPORT_RETENTION_DAYS = 7 as const;

export const EXPORT_MODULE = {
  Products: 'products',
  Batches: 'batches',
  Inbound: 'inbound',
  Sales: 'sales',
  SaleItems: 'sale_items',
  Voids: 'voids',
  Opname: 'opname',
  Mentoring: 'mentoring',
} as const;
export type ExportModule = (typeof EXPORT_MODULE)[keyof typeof EXPORT_MODULE];

export const ALL_EXPORT_MODULES: readonly ExportModule[] = [
  EXPORT_MODULE.Products,
  EXPORT_MODULE.Batches,
  EXPORT_MODULE.Inbound,
  EXPORT_MODULE.Sales,
  EXPORT_MODULE.SaleItems,
  EXPORT_MODULE.Voids,
  EXPORT_MODULE.Opname,
  EXPORT_MODULE.Mentoring,
];

export interface ExportModuleMeta {
  readonly key: ExportModule;
  readonly sheetName: string;
  readonly label: string;
  readonly description: string;
  readonly supportsDateRange: boolean;
}

export const EXPORT_MODULE_CATALOG: readonly ExportModuleMeta[] = [
  {
    key: EXPORT_MODULE.Products,
    sheetName: 'Produk & Stok',
    label: 'Master Produk & Stok',
    description: 'Daftar SKU, tipe produk, satuan, stok total, min. stok, dan harga jual FIFO.',
    supportsDateRange: false,
  },
  {
    key: EXPORT_MODULE.Batches,
    sheetName: 'Batch Stok',
    label: 'Batch Stok & Umur Bibit',
    description: 'Detail seluruh batch, pemasok, tanggal semai, umur (bulan), sisa qty, dan harga.',
    supportsDateRange: false,
  },
  {
    key: EXPORT_MODULE.Inbound,
    sheetName: 'Barang Masuk',
    label: 'Riwayat Barang Masuk',
    description: 'Catatan penerimaan barang masuk per batch, pemasok, harga beli, dan petugas.',
    supportsDateRange: true,
  },
  {
    key: EXPORT_MODULE.Sales,
    sheetName: 'Penjualan',
    label: 'Transaksi Penjualan',
    description: 'Rekap nota penjualan, pelanggan, metode bayar, omzet, modal, dan keuntungan.',
    supportsDateRange: true,
  },
  {
    key: EXPORT_MODULE.SaleItems,
    sheetName: 'Detail Item Terjual',
    label: 'Detail Item Penjualan',
    description: 'Rincian item & batch per nota penjualan beserta qty, harga jual, dan untung.',
    supportsDateRange: true,
  },
  {
    key: EXPORT_MODULE.Voids,
    sheetName: 'Riwayat Void',
    label: 'Riwayat Void / Pembatalan',
    description: 'Data pembatalan nota/item, kondisi barang, status kembali ke stok, dan kerugian.',
    supportsDateRange: true,
  },
  {
    key: EXPORT_MODULE.Opname,
    sheetName: 'Opname Stok',
    label: 'Riwayat Opname Stok',
    description: 'Penyesuaian stok fisik vs sistem, selisih, alasan, petugas, dan nilai dampak.',
    supportsDateRange: true,
  },
  {
    key: EXPORT_MODULE.Mentoring,
    sheetName: 'Pendampingan',
    label: 'Program Pendampingan',
    description: 'Daftar pelanggan penerima benefit pendampingan, periode, status, dan catatan.',
    supportsDateRange: true,
  },
];

export const EXPORT_JOB_STATUS = {
  Queued: 'QUEUED',
  Processing: 'PROCESSING',
  Completed: 'COMPLETED',
  Failed: 'FAILED',
  Expired: 'EXPIRED',
} as const;
export type ExportJobStatus = (typeof EXPORT_JOB_STATUS)[keyof typeof EXPORT_JOB_STATUS];

const exportModuleEnum = z.enum([
  EXPORT_MODULE.Products,
  EXPORT_MODULE.Batches,
  EXPORT_MODULE.Inbound,
  EXPORT_MODULE.Sales,
  EXPORT_MODULE.SaleItems,
  EXPORT_MODULE.Voids,
  EXPORT_MODULE.Opname,
  EXPORT_MODULE.Mentoring,
]);

export const createExportJobSchema = z
  .object({
    modules: z
      .array(exportModuleEnum)
      .min(1, 'Pilih minimal 1 modul data untuk di-export.')
      .max(ALL_EXPORT_MODULES.length),
    dateFrom: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal awal harus YYYY-MM-DD')
      .nullable()
      .optional(),
    dateTo: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal akhir harus YYYY-MM-DD')
      .nullable()
      .optional(),
  })
  .refine((val) => !(val.dateFrom && val.dateTo && val.dateFrom > val.dateTo), {
    message: 'Tanggal awal tidak boleh lebih besar dari tanggal akhir.',
    path: ['dateTo'],
  });

export type CreateExportJobInput = z.infer<typeof createExportJobSchema>;
