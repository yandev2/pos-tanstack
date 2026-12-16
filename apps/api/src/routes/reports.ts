import {
  createExportJobSchema,
  ERROR_CODE,
  PERMISSION,
  profitReportQuerySchema,
} from '@repo/contracts';
import type { ExportServiceContract, ProfitReportServiceContract } from '@repo/core';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { requirePermission, type ApiEnv } from '../middleware/auth.js';

const uuidParamSchema = z.string().uuid('ID export tidak valid');

export function createReportsRoutes(
  profitReportService?: ProfitReportServiceContract,
  exportService?: ExportServiceContract,
) {
  const router = new Hono<ApiEnv>();

  const notConfigured = (c: Context<ApiEnv>) =>
    c.json(
      { code: ERROR_CODE.InternalError, message: 'Layanan rekap keuntungan belum dikonfigurasi.' },
      500,
    );

  const exportNotConfigured = (c: Context<ApiEnv>) =>
    c.json(
      { code: ERROR_CODE.InternalError, message: 'Layanan export laporan belum dikonfigurasi.' },
      500,
    );

  router.get('/profit', requirePermission(PERMISSION.ProfitReportView), async (c) => {
    if (!profitReportService) return notConfigured(c);
    const parsed = profitReportQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter filter laporan keuntungan tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const report = await profitReportService.getProfitReport(parsed.data);
    return c.json({ report }, 200);
  });

  router.get('/exports', requirePermission(PERMISSION.ReportsExport), async (c) => {
    if (!exportService) return exportNotConfigured(c);
    const items = await exportService.listExportJobs(50);
    return c.json({ items }, 200);
  });

  router.post('/exports', requirePermission(PERMISSION.ReportsExport), async (c) => {
    if (!exportService) return exportNotConfigured(c);
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = createExportJobSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter export laporan tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);
    const item = await exportService.enqueueExportJob(parsed.data, {
      id: user.id,
      name: user.name,
      permissions: user.permissions,
    });
    return c.json({ item }, 202);
  });

  router.get('/exports/:id/download', requirePermission(PERMISSION.ReportsExport), async (c) => {
    if (!exportService) return exportNotConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID export tidak valid.' }, 400);
    }
    const file = await exportService.downloadExportFile(idCheck.data);
    const safeName = file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const bodyCopy = new Uint8Array(file.body.byteLength);
    bodyCopy.set(file.body);
    return new Response(bodyCopy.buffer, {
      status: 200,
      headers: {
        'content-type': file.contentType,
        'content-disposition': `attachment; filename="${safeName}"`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  });

  router.delete('/exports/:id', requirePermission(PERMISSION.ReportsExport), async (c) => {
    if (!exportService) return exportNotConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID export tidak valid.' }, 400);
    }
    await exportService.deleteExportJob(idCheck.data);
    return c.json({ ok: true }, 200);
  });

  return router;
}
