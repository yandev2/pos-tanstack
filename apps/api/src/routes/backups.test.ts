import type { ReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { PERMISSION, USER_ROLE, type AuthUser } from '@repo/contracts';
import type { AuthServiceContract, BackupServiceContract } from '@repo/core';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../app.js';

function createAuth(role: 'superadmin' | 'kasir' | 'restore_only'): AuthServiceContract {
  const permissions =
    role === 'superadmin'
      ? Object.values(PERMISSION)
      : role === 'restore_only'
        ? [PERMISSION.BackupRestore]
        : [PERMISSION.PosCreateSale];

  const user: AuthUser = {
    id: '11111111-1111-4111-8111-111111111111',
    name: role === 'superadmin' ? 'Superadmin' : 'Staff',
    email: `${role}@pos-sawit.test`,
    phone: null,
    role: role === 'superadmin' ? USER_ROLE.Superadmin : USER_ROLE.Kasir,
    permissions,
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

function createMockBackupService(): BackupServiceContract {
  const sampleZip = Buffer.from('PK\x03\x04sample-zip-payload-bytes-0123456789');
  const defaultSchedule = {
    enabled: true,
    frequency: 'daily' as const,
    timeWib: '02:30',
    mode: 'db_only' as const,
    retentionDays: 14,
  };
  const defaultJobStatus = {
    status: 'idle' as const,
    type: null,
    progress: 0,
    stage: '',
    updatedAt: '2026-12-16T02:30:00.000Z',
  };
  const sampleArchive = {
    fileName: 'backup-pos-db_only-20261216-023000.zip',
    sizeBytes: sampleZip.length,
    createdAt: '2026-12-16T02:30:00.000Z',
    mode: 'db_only',
  };

  return {
    getBackupsOverview: vi.fn().mockResolvedValue({
      archives: [sampleArchive],
      schedule: defaultSchedule,
      jobStatus: defaultJobStatus,
      lastScheduledRun: null,
    }),
    getBackupSchedule: vi.fn().mockResolvedValue(defaultSchedule),
    updateBackupSchedule: vi.fn().mockImplementation(async (input) => input),
    getBackupJobStatus: vi.fn().mockResolvedValue(defaultJobStatus),
    getLastScheduledBackupRun: vi.fn().mockResolvedValue(null),
    listBackups: vi.fn().mockResolvedValue([sampleArchive]),
    createBackupArchive: vi.fn().mockResolvedValue({
      queued: true as const,
      mode: 'full' as const,
      message: 'Backup sistem dijadwalkan di background queue.',
    }),
    executeBackupArchiveJob: vi.fn().mockResolvedValue({
      fileName: sampleArchive.fileName,
      mode: 'db_only' as const,
      dumpTool: 'pg_dump' as const,
      sizeBytes: sampleZip.length,
      createdAt: sampleArchive.createdAt,
    }),
    downloadBackupArchiveStream: vi.fn().mockResolvedValue({
      fileName: sampleArchive.fileName,
      sizeBytes: sampleZip.length,
      openStream: (range?: { start?: number; end?: number }) => {
        const start = range?.start ?? 0;
        const end = range?.end ?? sampleZip.length - 1;
        const slice = range ? sampleZip.subarray(start, end + 1) : sampleZip;
        return Readable.from(slice) as unknown as ReadStream;
      },
    }),
    initBackupChunkedUpload: vi.fn().mockResolvedValue({
      uploadId: 'upl-123',
      chunkSizeBytes: 5 * 1024 * 1024,
      totalChunks: 1,
      maxRetriesPerChunk: 3,
    }),
    receiveBackupUploadChunk: vi.fn().mockResolvedValue({
      uploadId: 'upl-123',
      chunkIndex: 0,
      receivedBytes: 16,
    }),
    completeBackupChunkedUpload: vi.fn().mockResolvedValue({
      fileName: 'backup-pos-full-upload-ext-20261216-023000.zip',
      sizeBytes: 1024,
      mode: 'full' as const,
      entryCount: 4,
      storageFileCount: 2,
    }),
    abortBackupChunkedUpload: vi.fn().mockResolvedValue({
      aborted: true as const,
      uploadId: 'upl-123',
    }),
    deleteBackupArchive: vi.fn().mockResolvedValue(undefined),
    restoreBackupArchive: vi.fn().mockResolvedValue({
      queued: true as const,
      fileName: sampleArchive.fileName,
      message: 'Permintaan restore atomik telah dijadwalkan di background queue.',
    }),
    executeRestoreArchiveJob: vi.fn().mockResolvedValue({
      restored: true as const,
      fileName: sampleArchive.fileName,
    }),
    runScheduledBackupEvaluation: vi.fn().mockResolvedValue({ skipped: true, reason: 'disabled' }),
    startBackgroundScheduler: vi.fn(),
    stopBackgroundScheduler: vi.fn(),
  };
}

describe('@repo/api backup & restore endpoints', () => {
  it('enforces RBAC on backup overview, creation, and restore endpoints', async () => {
    const backupService = createMockBackupService();

    const kasirApp = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createAuth('kasir'),
      backupService,
    });

    const unauth = await kasirApp.request('/api/backups');
    expect(unauth.status).toBe(401);

    const kasirOverview = await kasirApp.request('/api/backups', {
      headers: { cookie: 'pos_session=valid-token' },
    });
    expect(kasirOverview.status).toBe(403);

    const restoreOnlyApp = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createAuth('restore_only'),
      backupService,
    });

    const restoreOverview = await restoreOnlyApp.request('/api/backups', {
      headers: { cookie: 'pos_session=valid-token' },
    });
    expect(restoreOverview.status).toBe(200);

    const restoreCreateForbidden = await restoreOnlyApp.request('/api/backups', {
      method: 'POST',
      headers: {
        cookie: 'pos_session=valid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ mode: 'db_only' }),
    });
    expect(restoreCreateForbidden.status).toBe(403);
  });

  it('supports manual backup, schedule update, chunked upload, range download (206), restore, and delete', async () => {
    const backupService = createMockBackupService();
    const adminApp = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createAuth('superadmin'),
      backupService,
    });
    const cookieHeader = { cookie: 'pos_session=valid-token' };

    const overviewRes = await adminApp.request('/api/backups', { headers: cookieHeader });
    expect(overviewRes.status).toBe(200);

    const createRes = await adminApp.request('/api/backups', {
      method: 'POST',
      headers: { ...cookieHeader, 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'full' }),
    });
    expect(createRes.status).toBe(201);

    const badScheduleRes = await adminApp.request('/api/backups/schedule', {
      method: 'PATCH',
      headers: { ...cookieHeader, 'content-type': 'application/json' },
      body: JSON.stringify({
        enabled: true,
        frequency: 'daily',
        timeWib: '99:99',
        mode: 'db_only',
        retentionDays: 14,
      }),
    });
    expect(badScheduleRes.status).toBe(400);

    const goodScheduleRes = await adminApp.request('/api/backups/schedule', {
      method: 'PATCH',
      headers: { ...cookieHeader, 'content-type': 'application/json' },
      body: JSON.stringify({
        enabled: true,
        frequency: 'weekly',
        timeWib: '03:15',
        mode: 'full',
        retentionDays: 30,
      }),
    });
    expect(goodScheduleRes.status).toBe(200);

    const initRes = await adminApp.request('/api/backups/upload/init', {
      method: 'POST',
      headers: { ...cookieHeader, 'content-type': 'application/json' },
      body: JSON.stringify({
        fileName: 'external.zip',
        totalSizeBytes: 16,
        chunkSizeBytes: 5 * 1024 * 1024,
        totalChunks: 1,
      }),
    });
    expect(initRes.status).toBe(201);

    const chunkRes = await adminApp.request('/api/backups/upload/upl-123/chunk/0', {
      method: 'PUT',
      headers: { ...cookieHeader, 'content-type': 'application/octet-stream' },
      body: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
    });
    expect(chunkRes.status).toBe(200);

    const completeRes = await adminApp.request('/api/backups/upload/upl-123/complete', {
      method: 'POST',
      headers: cookieHeader,
    });
    expect(completeRes.status).toBe(201);

    const fullDl = await adminApp.request(
      '/api/backups/backup-pos-db_only-20261216-023000.zip/download',
      { headers: cookieHeader },
    );
    expect(fullDl.status).toBe(200);
    expect(fullDl.headers.get('accept-ranges')).toBe('bytes');

    const rangeDl = await adminApp.request(
      '/api/backups/backup-pos-db_only-20261216-023000.zip/download',
      { headers: { ...cookieHeader, range: 'bytes=0-9' } },
    );
    expect(rangeDl.status).toBe(206);
    expect(rangeDl.headers.get('content-range')).toMatch(/^bytes 0-9\/\d+$/);
    expect((await rangeDl.arrayBuffer()).byteLength).toBe(10);

    const restoreRes = await adminApp.request('/api/backups/restore', {
      method: 'POST',
      headers: { ...cookieHeader, 'content-type': 'application/json' },
      body: JSON.stringify({
        fileName: 'backup-pos-db_only-20261216-023000.zip',
        currentPassword: 'supersecretpassword',
      }),
    });
    expect(restoreRes.status).toBe(200);

    const deleteRes = await adminApp.request(
      '/api/backups/backup-pos-db_only-20261216-023000.zip',
      { method: 'DELETE', headers: cookieHeader },
    );
    expect(deleteRes.status).toBe(200);
  });
});
