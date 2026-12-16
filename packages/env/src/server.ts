import { z } from 'zod';
import { loadRootEnv } from './load.js';

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().min(1).default('POS Sawit & Pupuk'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  API_HOST: z.string().min(1).default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  CORS_ALLOWED_ORIGINS: z
    .string()
    .default('http://localhost:3100,http://127.0.0.1:3100')
    .transform((raw) =>
      raw
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    ),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgres://postgres:postgres@127.0.0.1:5432/pos_sawit_dev'),
  DB_POOL_MAX_API: z.coerce.number().int().min(1).max(100).default(10),
  DB_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30000),
  DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).default(5000),
  REDIS_URL: z
    .string()
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined)),
  CACHE_TTL_DASHBOARD_SECONDS: z.coerce.number().int().min(5).max(3600).default(60),
  AUTH_SECRET: z.string().min(16).default('dev-only-auth-secret-replace-in-production-32chars'),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(300).default(604800),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_ROOT: z.string().min(1).default('./apps/api/storage'),
  STORAGE_MAX_FILE_SIZE_MB: z.coerce.number().int().min(1).max(20).default(5),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function parseServerEnv(raw: Record<string, string | undefined>): ServerEnv {
  return serverEnvSchema.parse(raw);
}

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  loadRootEnv();
  cachedEnv = parseServerEnv(process.env);
  return cachedEnv;
}

/**
 * Mengembalikan salinan aman environment OS (termasuk PATH/SystemRoot) untuk spawning CLI eksternal
 * seperti `pg_dump` dan `psql` tanpa melanggar larangan akses langsung `process.env` di luar `@repo/env`.
 */
export function getChildProcessBaseEnv(): NodeJS.ProcessEnv {
  return { ...process.env };
}
