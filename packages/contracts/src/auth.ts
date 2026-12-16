import { z } from 'zod';
import { USER_ROLE } from './constants.js';

export const PERMISSION = {
  DashboardViewBasic: 'dashboard:view_basic',
  DashboardViewProfit: 'dashboard:view_profit',
  PosCreateSale: 'pos:create_sale',
  SalesView: 'sales:view',
  SalesVoid: 'sales:void',
  MentoringView: 'mentoring:view',
  MentoringManage: 'mentoring:manage',
  ProductsView: 'products:view',
  ProductsViewCost: 'products:view_cost',
  ProductsManage: 'products:manage',
  InboundView: 'inbound:view',
  InboundCreate: 'inbound:create',
  OpnameView: 'opname:view',
  OpnameCreate: 'opname:create',
  ProfitReportView: 'reports:profit_view',
  ReportsExport: 'reports:export',
  CmsManage: 'cms:manage',
  UsersManage: 'users:manage',
  RolesManage: 'roles:manage',
  BackupManage: 'backup:manage',
  BackupRestore: 'backup:restore',
} as const;
export type Permission = (typeof PERMISSION)[keyof typeof PERMISSION];

export interface PermissionMetaItem {
  readonly key: Permission;
  readonly group: string;
  readonly label: string;
  readonly description: string;
}

export const PERMISSION_CATALOG: readonly PermissionMetaItem[] = [
  {
    key: PERMISSION.DashboardViewBasic,
    group: 'Dashboard',
    label: 'Lihat Dashboard Ringkas',
    description: 'Melihat statistik produk, stok menipis, dan penjualan harian.',
  },
  {
    key: PERMISSION.DashboardViewProfit,
    group: 'Dashboard',
    label: 'Lihat Keuntungan di Dashboard',
    description: 'Melihat ringkasan nilai modal beli & total keuntungan (Harga Jual - Harga Beli).',
  },
  {
    key: PERMISSION.PosCreateSale,
    group: 'Kasir & Penjualan',
    label: 'Akses Kasir (POS)',
    description: 'Membuat transaksi penjualan baru dan mencetak struk.',
  },
  {
    key: PERMISSION.SalesView,
    group: 'Kasir & Penjualan',
    label: 'Lihat Riwayat Penjualan',
    description: 'Melihat daftar transaksi penjualan yang telah selesai atau dibatalkan.',
  },
  {
    key: PERMISSION.SalesVoid,
    group: 'Kasir & Penjualan',
    label: 'Batalkan Nota (Void)',
    description: 'Membatalkan transaksi penjualan dan mengembalikan stok ke batch asal.',
  },
  {
    key: PERMISSION.ProfitReportView,
    group: 'Kasir & Penjualan',
    label: 'Lihat Rekap Keuntungan',
    description: 'Melihat rincian modal harga beli dan keuntungan per transaksi/periode.',
  },
  {
    key: PERMISSION.ReportsExport,
    group: 'Kasir & Penjualan',
    label: 'Export Laporan Multi-Sheet',
    description:
      'Menjalankan export rekap data operasional ke Excel (.xlsx) di latar belakang dan mengunduhnya.',
  },
  {
    key: PERMISSION.MentoringView,
    group: 'Pendampingan Pelanggan',
    label: 'Lihat Data Pendampingan',
    description:
      'Melihat daftar pelanggan penerima benefit pendampingan yang berjalan dan sudah tidak berjalan.',
  },
  {
    key: PERMISSION.MentoringManage,
    group: 'Pendampingan Pelanggan',
    label: 'Kelola Catatan & Status Pendampingan',
    description:
      'Memperbarui catatan pendampingan, kontak WhatsApp pelanggan, atau menghentikan pendampingan.',
  },
  {
    key: PERMISSION.ProductsView,
    group: 'Produk & Stok',
    label: 'Lihat Daftar Produk & Batch',
    description: 'Melihat daftar produk, harga jual, stok, dan umur kelompok bibit.',
  },
  {
    key: PERMISSION.ProductsViewCost,
    group: 'Produk & Stok',
    label: 'Lihat Harga Beli & Margin Produk',
    description: 'Menampilkan kolom Harga Beli dan estimasi keuntungan per unit produk.',
  },
  {
    key: PERMISSION.ProductsManage,
    group: 'Produk & Stok',
    label: 'Tambah & Edit Produk',
    description: 'Membuat produk baru, mengubah harga beli/jual, stok minimum, dan detail produk.',
  },
  {
    key: PERMISSION.InboundView,
    group: 'Barang Masuk & Opname',
    label: 'Lihat Riwayat Barang Masuk',
    description: 'Melihat daftar transaksi barang masuk (Internal & External).',
  },
  {
    key: PERMISSION.InboundCreate,
    group: 'Barang Masuk & Opname',
    label: 'Input Barang Masuk',
    description: 'Mencatat stok masuk baru lengkap dengan harga beli dan nama pemasok.',
  },
  {
    key: PERMISSION.OpnameView,
    group: 'Barang Masuk & Opname',
    label: 'Lihat Riwayat Opname Stok',
    description: 'Melihat daftar histori penyesuaian / opname stok fisik.',
  },
  {
    key: PERMISSION.OpnameCreate,
    group: 'Barang Masuk & Opname',
    label: 'Input Opname Stok',
    description: 'Melakukan penghitungan dan penyesuaian stok fisik produk & batch.',
  },
  {
    key: PERMISSION.CmsManage,
    group: 'Publikasi & Pengaturan',
    label: 'Kelola Etalase Web (CMS)',
    description: 'Mengatur konten halaman utama, FAQ, dan testimoni katalog publik.',
  },
  {
    key: PERMISSION.UsersManage,
    group: 'Publikasi & Pengaturan',
    label: 'Kelola Pengguna & Toko',
    description: 'Menambah/mengubah akun pengguna dan pengaturan profil toko.',
  },
  {
    key: PERMISSION.RolesManage,
    group: 'Publikasi & Pengaturan',
    label: 'Kelola Role & Permission',
    description: 'Mengatur hak akses dinamis untuk setiap role pengguna.',
  },
  {
    key: PERMISSION.BackupManage,
    group: 'Sistem & Backup',
    label: 'Kelola Backup Sistem',
    description:
      'Membuat backup manual (DB Only / Full), mengatur jadwal otomatis, mengunggah, mengunduh, dan menghapus arsip backup.',
  },
  {
    key: PERMISSION.BackupRestore,
    group: 'Sistem & Backup',
    label: 'Restore Atomik Database & Storage',
    description:
      'Memulihkan database PostgreSQL dan berkas storage secara atomik dari arsip backup dengan verifikasi kata sandi.',
  },
];

export const ROLE_VALUES = [USER_ROLE.Superadmin, USER_ROLE.Pimpinan, USER_ROLE.Kasir] as const;

export const loginRequestSchema = z.object({
  email: z.string().trim().email('Format email tidak valid').max(160),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter').max(128),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const authUserSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string().email(),
  phone: z.string().nullable(),
  role: z.enum(ROLE_VALUES),
  permissions: z.array(z.string()),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const loginResponseSchema = z.object({
  user: authUserSchema,
  expiresAt: z.string().datetime(),
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(120),
  email: z.string().trim().email('Format email tidak valid').max(160),
  phone: z.string().trim().max(32).nullable().optional(),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter').max(128),
  role: z.enum(ROLE_VALUES),
  isActive: z.boolean().default(true),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  password: z.string().min(6).max(128).optional(),
  role: z.enum(ROLE_VALUES).optional(),
  isActive: z.boolean().optional(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const updateRolePermissionsSchema = z.object({
  permissions: z.array(z.string()),
});
export type UpdateRolePermissionsInput = z.infer<typeof updateRolePermissionsSchema>;

export const updateStoreSettingsSchema = z.object({
  storeName: z.string().trim().min(2).max(160),
  storeTagline: z.string().trim().max(240).nullable().optional(),
  storeAddress: z.string().trim().max(500).nullable().optional(),
  storePhone: z.string().trim().max(32).nullable().optional(),
  storeWhatsapp: z.string().trim().max(32).nullable().optional(),
  receiptHeader: z.string().trim().max(500).nullable().optional(),
  receiptFooter: z.string().trim().max(500).nullable().optional(),
});
export type UpdateStoreSettingsInput = z.infer<typeof updateStoreSettingsSchema>;

export const errorResponseSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
