import { ERROR_CODE } from '@repo/contracts';
import {
  DASHBOARD_CACHE_VERSION_KEY,
  DomainError,
  PUBLIC_STOREFRONT_CACHE_VERSION_KEY,
  sanitizePublicErrorMessage,
  type AppCacheContract,
  type AuthServiceContract,
  type BackupServiceContract,
  type DashboardServiceContract,
  type ExportServiceContract,
  type InboundServiceContract,
  type MediaCleanupObserver,
  type MentoringServiceContract,
  type OpnameServiceContract,
  type ProductServiceContract,
  type ProfitReportServiceContract,
  type RoleManagementServiceContract,
  type SalesServiceContract,
  type StorefrontServiceContract,
} from '@repo/core';
import { createLogger, type AppLogger } from '@repo/logger';
import type { StorageProvider } from '@repo/storage';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { createSessionMiddleware, type ApiEnv } from './middleware/auth.js';
import { createAuthRoutes } from './routes/auth.js';
import { createBackupRoutes } from './routes/backups.js';
import { createCmsRoutes } from './routes/cms.js';
import { createDashboardRoutes } from './routes/dashboard.js';
import { createInventoryRoutes } from './routes/inventory.js';
import { createMentoringRoutes } from './routes/mentoring.js';
import { createProductRoutes } from './routes/products.js';
import { createPublicStorefrontRoutes } from './routes/public-storefront.js';
import { createReportsRoutes } from './routes/reports.js';
import { createAdminManagementRoutes } from './routes/roles.js';
import { createSalesRoutes } from './routes/sales.js';

export interface CreateAppOptions {
  readonly corsAllowedOrigins: readonly string[];
  readonly logger?: AppLogger;
  readonly cache?: AppCacheContract;
  readonly authService?: AuthServiceContract;
  readonly roleManagementService?: RoleManagementServiceContract;
  readonly productService?: ProductServiceContract;
  readonly inboundService?: InboundServiceContract;
  readonly opnameService?: OpnameServiceContract;
  readonly salesService?: SalesServiceContract;
  readonly mentoringService?: MentoringServiceContract;
  readonly profitReportService?: ProfitReportServiceContract;
  readonly exportService?: ExportServiceContract;
  readonly dashboardService?: DashboardServiceContract;
  readonly storefrontService?: StorefrontServiceContract;
  readonly backupService?: BackupServiceContract;
  readonly storageProvider?: StorageProvider;
  readonly mediaObserver?: MediaCleanupObserver;
  readonly maxUploadBytes?: number;
  readonly cookieSecure?: boolean;
  readonly sessionTtlSeconds?: number;
  readonly reviewGetMaxPerMinute?: number;
  readonly reviewPostMaxPerMinute?: number;
  readonly checkDatabaseReady?: () => Promise<boolean>;
}

export function createApiApp(options: CreateAppOptions) {
  const logger = options.logger ?? createLogger({ service: 'api' });
  const app = new Hono<ApiEnv>();

  app.use(
    '*',
    cors({
      origin: [...options.corsAllowedOrigins],
      credentials: true,
    }),
  );

  app.use('*', createSessionMiddleware(options.authService));

  if (options.cache) {
    const cache = options.cache;
    app.use('/api/*', async (c, next) => {
      await next();
      const method = c.req.method;
      if (method !== 'GET' && method !== 'HEAD' && c.res.status < 400) {
        const path = c.req.path;
        if (
          path.startsWith('/api/sales') ||
          path.startsWith('/api/inventory') ||
          path.startsWith('/api/products') ||
          path.startsWith('/api/mentoring') ||
          path.startsWith('/api/cms/reviews') ||
          path.startsWith('/api/public/reviews')
        ) {
          await cache.bumpVersion(DASHBOARD_CACHE_VERSION_KEY);
        }
        if (
          path.startsWith('/api/sales') ||
          path.startsWith('/api/inventory') ||
          path.startsWith('/api/products') ||
          path.startsWith('/api/cms')
        ) {
          await cache.bumpVersion(PUBLIC_STOREFRONT_CACHE_VERSION_KEY);
        }
      }
    });
  }

  app.get('/health/live', (c) => {
    return c.json(
      {
        status: 'ok',
        service: 'pos-sawit-api',
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
      200,
    );
  });

  app.get('/health/ready', async (c) => {
    let databaseOk = true;
    if (options.checkDatabaseReady) {
      try {
        databaseOk = await options.checkDatabaseReady();
      } catch {
        databaseOk = false;
      }
    }

    const cacheEngine = options.cache ? options.cache.getEngineName() : 'memory';
    const payload = {
      status: databaseOk ? 'ok' : 'degraded',
      service: 'pos-sawit-api',
      database: databaseOk ? 'connected' : 'disconnected',
      cache: cacheEngine,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };

    c.header('Cache-Control', 'no-store');
    return c.json(payload, databaseOk ? 200 : 503);
  });

  app.route(
    '/api/auth',
    createAuthRoutes({
      authService: options.authService,
      cookieSecure: options.cookieSecure ?? false,
      sessionTtlSeconds: options.sessionTtlSeconds ?? 604800,
    }),
  );

  app.route('/api/admin', createAdminManagementRoutes(options.roleManagementService));
  app.route(
    '/api/products',
    createProductRoutes(options.productService, {
      ...(options.storageProvider ? { storageProvider: options.storageProvider } : {}),
      ...(options.mediaObserver ? { mediaObserver: options.mediaObserver } : {}),
      ...(options.maxUploadBytes ? { maxUploadBytes: options.maxUploadBytes } : {}),
    }),
  );
  app.route(
    '/api/inventory',
    createInventoryRoutes({
      inboundService: options.inboundService,
      opnameService: options.opnameService,
    }),
  );
  app.route('/api/sales', createSalesRoutes(options.salesService));
  app.route('/api/mentoring', createMentoringRoutes(options.mentoringService));
  app.route(
    '/api/reports',
    createReportsRoutes(options.profitReportService, options.exportService),
  );
  app.route('/api/backups', createBackupRoutes(options.backupService));
  app.route('/api/dashboard', createDashboardRoutes(options.dashboardService));
  app.route(
    '/api/public',
    createPublicStorefrontRoutes(options.storefrontService, options.storageProvider, {
      ...(options.reviewGetMaxPerMinute !== undefined
        ? { reviewGetMaxPerMinute: options.reviewGetMaxPerMinute }
        : {}),
      ...(options.reviewPostMaxPerMinute !== undefined
        ? { reviewPostMaxPerMinute: options.reviewPostMaxPerMinute }
        : {}),
    }),
  );
  app.route(
    '/api/cms',
    createCmsRoutes(options.storefrontService, {
      ...(options.storageProvider ? { storageProvider: options.storageProvider } : {}),
      ...(options.mediaObserver ? { mediaObserver: options.mediaObserver } : {}),
      ...(options.maxUploadBytes ? { maxUploadBytes: options.maxUploadBytes } : {}),
    }),
  );

  app.onError((err, c) => {
    if (err instanceof DomainError) {
      return c.json(
        {
          code: err.code,
          message: sanitizePublicErrorMessage(err.message, 'Permintaan tidak dapat diproses.'),
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
        err.statusCode,
      );
    }

    logger.error({ err }, 'Unhandled API error');
    return c.json(
      {
        code: ERROR_CODE.InternalError,
        message: 'Terjadi kesalahan internal pada server.',
      },
      500,
    );
  });

  return app;
}
