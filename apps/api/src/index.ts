import { serve } from '@hono/node-server';
import {
  createAuthService,
  createBackupService,
  createCacheService,
  createDashboardService,
  createExportService,
  createInboundService,
  createMediaCleanupObserver,
  createMentoringService,
  createOpnameService,
  createProductService,
  createProfitReportService,
  createRoleManagementService,
  createSalesService,
  createStorefrontService,
} from '@repo/core';
import { createDbClient } from '@repo/db';
import { getServerEnv } from '@repo/env/server';
import { createLogger } from '@repo/logger';
import { createLocalStorageProvider } from '@repo/storage';
import { createApiApp } from './app.js';

const env = getServerEnv();
const logger = createLogger({ service: 'api', level: env.LOG_LEVEL });
const { db, sql } = createDbClient(env.DATABASE_URL);
const cache = createCacheService({
  redisUrl: env.REDIS_URL,
  isProduction: env.NODE_ENV === 'production',
  logger,
});
const authService = createAuthService({
  db,
  sessionTtlSeconds: env.SESSION_TTL_SECONDS,
});
const storageProvider = createLocalStorageProvider(env.STORAGE_LOCAL_ROOT);
const mediaObserver = createMediaCleanupObserver({
  db,
  storageProvider,
  logger,
});

const roleManagementService = createRoleManagementService(db);
const productService = createProductService(db, { mediaObserver });
const inboundService = createInboundService(db);
const opnameService = createOpnameService(db);
const salesService = createSalesService(db);
const mentoringService = createMentoringService(db);
const profitReportService = createProfitReportService(db);
const exportService = createExportService(db, { storageProvider, logger });
const dashboardService = createDashboardService(db, {
  cache,
  cacheTtlSeconds: env.CACHE_TTL_DASHBOARD_SECONDS,
});
const storefrontService = createStorefrontService(db, {
  mediaObserver,
  cache,
  cacheTtlSeconds: env.CACHE_TTL_DASHBOARD_SECONDS,
});
const backupService = createBackupService({
  db,
  sqlClient: sql,
  databaseUrl: env.DATABASE_URL,
  storageLocalRoot: env.STORAGE_LOCAL_ROOT,
  cache,
  logger,
});

const app = createApiApp({
  corsAllowedOrigins: env.CORS_ALLOWED_ORIGINS,
  logger,
  cache,
  authService,
  roleManagementService,
  productService,
  inboundService,
  opnameService,
  salesService,
  mentoringService,
  profitReportService,
  exportService,
  dashboardService,
  storefrontService,
  backupService,
  storageProvider,
  mediaObserver,
  maxUploadBytes: env.STORAGE_MAX_FILE_SIZE_MB * 1024 * 1024,
  cookieSecure: env.COOKIE_SECURE,
  sessionTtlSeconds: env.SESSION_TTL_SECONDS,
  checkDatabaseReady: async () => {
    await sql`SELECT 1`;
    return true;
  },
});

const server = serve(
  {
    fetch: app.fetch,
    hostname: env.API_HOST,
    port: env.API_PORT,
  },
  (info) => {
    logger.info({ host: info.address, port: info.port }, 'POS Sawit API server listening');
    void exportService.recoverAndStartBackgroundWorkers().catch((err) => {
      logger.error({ err }, 'Failed to start export background workers');
    });
    backupService.startBackgroundScheduler();
  },
);

let shuttingDown = false;
function gracefulShutdown(signal: 'SIGINT' | 'SIGTERM'): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down POS Sawit API server gracefully');
  exportService.stopBackgroundWorkers();
  backupService.stopBackgroundScheduler();

  const forceTimer = setTimeout(() => {
    logger.error('API shutdown timed out, forcing exit');
    process.exit(1);
  }, 15_000);
  forceTimer.unref();

  server.close(() => {
    void Promise.allSettled([cache.close(), sql.end({ timeout: 5 })]).finally(() => {
      clearTimeout(forceTimer);
      process.exit(0);
    });
  });
}

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => gracefulShutdown(sig));
}
