import { z } from 'zod';

export const BACKUP_UPLOAD_MAX_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB
export const BACKUP_UPLOAD_DEFAULT_CHUNK_BYTES = 5 * 1024 * 1024; // 5 MB (aman di bawah batas Nginx 15m)
export const BACKUP_UPLOAD_MAX_CHUNK_BYTES = 10 * 1024 * 1024; // 10 MB

export const createBackupSchema = z
  .object({
    mode: z.enum(['db_only', 'full']).default('db_only'),
  })
  .strict();

export type CreateBackupInput = z.infer<typeof createBackupSchema>;

export const restoreBackupSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(5)
      .max(200)
      .regex(/^[A-Za-z0-9._-]+\.zip$/, 'Nama berkas backup tidak valid (wajib .zip tanpa path).'),
    currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi untuk konfirmasi restore.'),
  })
  .strict();

export type RestoreBackupInput = z.infer<typeof restoreBackupSchema>;

export const backupScheduleSchema = z
  .object({
    enabled: z.boolean(),
    frequency: z.enum(['daily', 'weekly']).default('daily'),
    timeWib: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format jam WIB wajib HH:mm (contoh: 02:30)'),
    mode: z.enum(['db_only', 'full']).default('db_only'),
    retentionDays: z.coerce.number().int().min(1).max(365).default(14),
  })
  .strict();

export type BackupScheduleConfig = z.infer<typeof backupScheduleSchema>;

export const initBackupUploadSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(5, 'Nama berkas backup wajib minimal 5 karakter.')
      .max(200, 'Nama berkas backup maksimal 200 karakter.')
      .refine((v) => v.toLowerCase().endsWith('.zip'), {
        message: 'Berkas backup wajib berformat .zip.',
      }),
    totalSizeBytes: z.coerce
      .number()
      .int()
      .positive('Ukuran berkas harus lebih besar dari 0 byte.')
      .max(BACKUP_UPLOAD_MAX_BYTES, 'Ukuran unggah via browser maksimal 10 GB.'),
    chunkSizeBytes: z.coerce
      .number()
      .int()
      .min(256 * 1024, 'Ukuran chunk minimal 256 KB.')
      .max(BACKUP_UPLOAD_MAX_CHUNK_BYTES, 'Ukuran chunk maksimal 10 MB.')
      .default(BACKUP_UPLOAD_DEFAULT_CHUNK_BYTES),
    totalChunks: z.coerce.number().int().min(1).max(40_960),
  })
  .strict();

export type InitBackupUploadInput = z.infer<typeof initBackupUploadSchema>;

export interface BackupArchiveItem {
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly createdAt: string;
  readonly mode: 'db_only' | 'full';
}

export interface SystemBackupJobStatus {
  readonly status: 'idle' | 'processing' | 'completed' | 'failed';
  readonly type: 'backup' | 'restore' | null;
  readonly progress: number;
  readonly stage: string;
  readonly fileName?: string;
  readonly error?: string;
  readonly updatedAt: string;
}

export interface ScheduledBackupLastRun {
  readonly slotKey: string;
  readonly runDateWib: string;
  readonly executedAt: string;
  readonly fileName: string;
  readonly mode: 'db_only' | 'full';
}

export interface UploadedBackupResult {
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly mode: 'db_only' | 'full';
  readonly entryCount: number;
  readonly storageFileCount: number;
}
