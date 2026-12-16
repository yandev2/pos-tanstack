import {
  EXPORT_JOB_STATUS,
  EXPORT_MODULE,
  PERMISSION,
  USER_ROLE,
  type AuthUser,
} from '@repo/contracts';
import type { AuthServiceContract, ExportServiceContract } from '@repo/core';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../app.js';

function createAuth(role: 'superadmin' | 'kasir'): AuthServiceContract {
  const user: AuthUser = {
    id: '11111111-1111-4111-8111-111111111111',
    name: role === 'superadmin' ? 'Superadmin' : 'Kasir',
    email: `${role}@pos-sawit.test`,
    phone: null,
    role: role === 'superadmin' ? USER_ROLE.Superadmin : USER_ROLE.Kasir,
    permissions: role === 'superadmin' ? Object.values(PERMISSION) : [PERMISSION.PosCreateSale],
  };
  return {
    async login() {
      throw new Error('Unused');
    },
    async authenticateByToken(token) {
      return token === 'valid-token' ? user : null;
    },
    async logoutByToken() {
      return;
    },
  };
}

describe('@repo/api reports export endpoints', () => {
  it('enforces reports:export permission, enqueues multi-sheet job, and streams xlsx download', async () => {
    const jobId = '55555555-5555-4555-8555-555555555555';
    const mockExportService: ExportServiceContract = {
      listExportJobs: vi.fn().mockResolvedValue([
        {
          id: jobId,
          jobNumber: 'EXP-202612-0001',
          modules: [EXPORT_MODULE.Products, EXPORT_MODULE.Sales],
          includeAllModules: false,
          dateFrom: '2026-12-01',
          dateTo: '2026-12-15',
          status: EXPORT_JOB_STATUS.Completed,
          totalRows: 12,
          fileName: 'rekap-laporan-20261215-exp-202612-0001.xlsx',
          fileSizeBytes: 1024,
          errorMessage: null,
          createdByName: 'Superadmin',
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
          expiredAt: null,
          createdAt: new Date().toISOString(),
        },
      ]),
      enqueueExportJob: vi.fn().mockResolvedValue({
        id: jobId,
        jobNumber: 'EXP-202612-0001',
        modules: [EXPORT_MODULE.Products, EXPORT_MODULE.Sales],
        includeAllModules: false,
        dateFrom: '2026-12-01',
        dateTo: '2026-12-15',
        status: EXPORT_JOB_STATUS.Queued,
        totalRows: 0,
        fileName: 'rekap-laporan-20261215-exp-202612-0001.xlsx',
        fileSizeBytes: null,
        errorMessage: null,
        createdByName: 'Superadmin',
        startedAt: null,
        completedAt: null,
        expiresAt: null,
        expiredAt: null,
        createdAt: new Date().toISOString(),
      }),
      downloadExportFile: vi.fn().mockResolvedValue({
        fileName: 'rekap-laporan-20261215-exp-202612-0001.xlsx',
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        body: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      }),
      deleteExportJob: vi.fn().mockResolvedValue(undefined),
      purgeExpiredExports: vi.fn().mockResolvedValue(0),
      recoverAndStartBackgroundWorkers: vi.fn().mockResolvedValue(undefined),
      stopBackgroundWorkers: vi.fn(),
    };

    const kasirApp = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createAuth('kasir'),
      exportService: mockExportService,
    });
    const forbiddenRes = await kasirApp.request('/api/reports/exports', {
      headers: { cookie: 'pos_session=valid-token' },
    });
    expect(forbiddenRes.status).toBe(403);

    const adminApp = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createAuth('superadmin'),
      exportService: mockExportService,
    });

    const badDateRes = await adminApp.request('/api/reports/exports', {
      method: 'POST',
      headers: {
        cookie: 'pos_session=valid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        modules: [EXPORT_MODULE.Products],
        dateFrom: '2026-12-20',
        dateTo: '2026-12-10',
      }),
    });
    expect(badDateRes.status).toBe(400);

    const enqueueRes = await adminApp.request('/api/reports/exports', {
      method: 'POST',
      headers: {
        cookie: 'pos_session=valid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        modules: [EXPORT_MODULE.Products, EXPORT_MODULE.Sales],
        dateFrom: '2026-12-01',
        dateTo: '2026-12-15',
      }),
    });
    expect(enqueueRes.status).toBe(202);
    const enqueueBody = (await enqueueRes.json()) as { item: { status: string } };
    expect(enqueueBody.item.status).toBe(EXPORT_JOB_STATUS.Queued);

    const listRes = await adminApp.request('/api/reports/exports', {
      headers: { cookie: 'pos_session=valid-token' },
    });
    expect(listRes.status).toBe(200);

    const dlRes = await adminApp.request(`/api/reports/exports/${jobId}/download`, {
      headers: { cookie: 'pos_session=valid-token' },
    });
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('content-disposition')).toContain('attachment; filename=');
    expect(dlRes.headers.get('cache-control')).toBe('private, no-store');
  });
});
