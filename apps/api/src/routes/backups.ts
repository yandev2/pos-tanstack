import { Readable } from 'node:stream';
import {
  backupScheduleSchema,
  createBackupSchema,
  ERROR_CODE,
  initBackupUploadSchema,
  PERMISSION,
  restoreBackupSchema,
} from '@repo/contracts';
import type { BackupActorContext, BackupServiceContract } from '@repo/core';
import { Hono, type Context } from 'hono';
import {
  requireAuth,
  requirePermission,
  userHasPermission,
  type ApiEnv,
} from '../middleware/auth.js';

function getRequestIp(c: Context<ApiEnv>): string | null {
  const fwd = c.req.header('x-forwarded-for');
  if (fwd && fwd.trim().length > 0) {
    return fwd.split(',')[0]?.trim() ?? null;
  }
  return c.req.header('x-real-ip')?.trim() ?? null;
}

function getBackupActor(c: Context<ApiEnv>): BackupActorContext | null {
  const user = c.get('user');
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    ipAddress: getRequestIp(c),
  };
}

export function createBackupRoutes(backupService?: BackupServiceContract) {
  const router = new Hono<ApiEnv>();

  const notConfigured = (c: Context<ApiEnv>) =>
    c.json(
      { code: ERROR_CODE.InternalError, message: 'Layanan backup sistem belum dikonfigurasi.' },
      500,
    );

  // GET /api/backups — daftar arsip, jadwal, status progres job, & riwayat terakhir
  router.get('/', requireAuth, async (c) => {
    const user = c.get('user');
    if (
      !userHasPermission(user, PERMISSION.BackupManage) &&
      !userHasPermission(user, PERMISSION.BackupRestore)
    ) {
      return c.json(
        {
          code: ERROR_CODE.Forbidden,
          message: 'Anda tidak memiliki izin melihat daftar arsip backup.',
        },
        403,
      );
    }
    if (!backupService) return notConfigured(c);
    const data = await backupService.getBackupsOverview();
    return c.json(data, 200);
  });

  // POST /api/backups — buat backup manual (db_only | full) di background
  router.post('/', requirePermission(PERMISSION.BackupManage), async (c) => {
    if (!backupService) return notConfigured(c);
    const actor = getBackupActor(c);
    if (!actor) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = createBackupSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter pembuatan backup tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const created = await backupService.createBackupArchive(parsed.data, actor);
    return c.json(created, 201);
  });

  // PATCH /api/backups/schedule — simpan jadwal backup otomatis WIB
  router.patch('/schedule', requirePermission(PERMISSION.BackupManage), async (c) => {
    if (!backupService) return notConfigured(c);
    const actor = getBackupActor(c);
    if (!actor) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = backupScheduleSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Konfigurasi jadwal backup tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const updated = await backupService.updateBackupSchedule(parsed.data, actor);
    return c.json(updated, 200);
  });

  // POST /api/backups/upload/init — mulai sesi resumable chunked upload (5 MB/chunk, maks 10 GB)
  router.post('/upload/init', requirePermission(PERMISSION.BackupManage), async (c) => {
    if (!backupService) return notConfigured(c);
    const actor = getBackupActor(c);
    if (!actor) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = initBackupUploadSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter sesi unggah backup tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const session = await backupService.initBackupChunkedUpload(parsed.data, actor);
    return c.json(session, 201);
  });

  // PUT /api/backups/upload/:uploadId/chunk/:index — terima 1 chunk binary
  router.put(
    '/upload/:uploadId/chunk/:index',
    requirePermission(PERMISSION.BackupManage),
    async (c) => {
      if (!backupService) return notConfigured(c);
      const actor = getBackupActor(c);
      if (!actor) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

      const uploadId = c.req.param('uploadId');
      const chunkIndex = Number(c.req.param('index'));
      const rawBuf = Buffer.from(await c.req.arrayBuffer());
      const result = await backupService.receiveBackupUploadChunk(
        uploadId,
        chunkIndex,
        rawBuf,
        actor,
      );
      return c.json(result, 200);
    },
  );

  // POST /api/backups/upload/:uploadId/complete — verifikasi streaming ZIP & finalisasi
  router.post(
    '/upload/:uploadId/complete',
    requirePermission(PERMISSION.BackupManage),
    async (c) => {
      if (!backupService) return notConfigured(c);
      const actor = getBackupActor(c);
      if (!actor) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

      const uploadId = c.req.param('uploadId');
      const completed = await backupService.completeBackupChunkedUpload(uploadId, actor);
      return c.json(completed, 201);
    },
  );

  // DELETE /api/backups/upload/:uploadId — batalkan sesi unggah & bersihkan staging
  router.delete('/upload/:uploadId', requirePermission(PERMISSION.BackupManage), async (c) => {
    if (!backupService) return notConfigured(c);
    const actor = getBackupActor(c);
    if (!actor) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    const uploadId = c.req.param('uploadId');
    const aborted = await backupService.abortBackupChunkedUpload(uploadId, actor);
    return c.json(aborted, 200);
  });

  // POST /api/backups/restore — verifikasi password + restore atomik
  router.post('/restore', requirePermission(PERMISSION.BackupRestore), async (c) => {
    if (!backupService) return notConfigured(c);
    const actor = getBackupActor(c);
    if (!actor) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = restoreBackupSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter restore backup tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const res = await backupService.restoreBackupArchive(parsed.data, actor);
    return c.json(res, 200);
  });

  // GET /api/backups/:fileName/download — streaming ZIP download dengan dukungan HTTP Range (206)
  router.get('/:fileName/download', requirePermission(PERMISSION.BackupManage), async (c) => {
    if (!backupService) return notConfigured(c);
    const file = await backupService.downloadBackupArchiveStream(c.req.param('fileName'));
    const total = file.sizeBytes;
    const rangeHeader = c.req.header('range');

    const baseHeaders: Record<string, string> = {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${file.fileName}"`,
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    };

    if (rangeHeader) {
      const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (m) {
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
        if (
          Number.isInteger(start) &&
          Number.isInteger(end) &&
          start >= 0 &&
          end >= start &&
          start < total
        ) {
          const chunkLen = end - start + 1;
          const nodeStream = file.openStream({ start, end });
          const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
          return new Response(webStream, {
            status: 206,
            headers: {
              ...baseHeaders,
              'Content-Range': `bytes ${start}-${end}/${total}`,
              'Content-Length': String(chunkLen),
            },
          });
        }
      }
    }

    const nodeStream = file.openStream();
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return new Response(webStream, {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Length': String(total),
      },
    });
  });

  // DELETE /api/backups/:fileName — hapus arsip permanen
  router.delete('/:fileName', requirePermission(PERMISSION.BackupManage), async (c) => {
    if (!backupService) return notConfigured(c);
    const actor = getBackupActor(c);
    if (!actor) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    await backupService.deleteBackupArchive(c.req.param('fileName'), actor);
    return c.json({ deleted: true }, 200);
  });

  return router;
}
