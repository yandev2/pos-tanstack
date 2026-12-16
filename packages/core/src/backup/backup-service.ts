import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import type { ReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  backupScheduleSchema,
  ERROR_CODE,
  type BackupArchiveItem,
  type BackupScheduleConfig,
  type CreateBackupInput,
  type InitBackupUploadInput,
  type RestoreBackupInput,
  type ScheduledBackupLastRun,
  type SystemBackupJobStatus,
  type UploadedBackupResult,
} from '@repo/contracts';
import { auditLogs, sessions, systemKvSettings, users, type DbClient } from '@repo/db';
import { getChildProcessBaseEnv } from '@repo/env/server';
import type { AppLogger } from '@repo/logger';
import { ZipArchive } from 'archiver';
import { and, eq, gte, isNull } from 'drizzle-orm';
import { verifyPassword } from '../auth/password.js';
import type { AppCacheContract } from '../cache/cache-service.js';
import { DomainError } from '../common/errors.js';
import { DASHBOARD_CACHE_VERSION_KEY } from '../dashboard/dashboard-service.js';
import { PUBLIC_STOREFRONT_CACHE_VERSION_KEY } from '../storefront/storefront-service.js';
import {
  buildSafeUploadedBackupFileName,
  extractBackupDatabaseSqlStreaming,
  extractBackupStorageEntriesStreaming,
  sortTablesTopologically,
  validateBackupZipFileStreaming,
} from './backup-archive.helper.js';
import {
  assertSafeArchiveEntry,
  cleanupStaleBackupUploadDirs,
  computeFileSha256Streaming,
  createBackupUploadSessionFiles,
  deleteBackupFile,
  getBackupDiskCapacity,
  inspectBackupUploadSessionState,
  listBackupZipFiles,
  moveFileToBackupsDir,
  openBackupReadStream,
  openLocalWriteStream,
  pruneBackupZipFiles,
  readBackupUploadSessionMetaJson,
  removeBackupUploadSessionDir,
  statBackupFile,
  withTempWorkspace,
  writeBackupUploadChunkAtOffset,
} from './backup-storage.js';

const execFileAsync = promisify(execFile);

const BACKUP_SCHEDULE_SETTING_KEY = 'system_backup_schedule';
const BACKUP_LAST_RUN_SETTING_KEY = 'system_backup_schedule_last_run';
const BACKUP_JOB_STATUS_KEY = 'system_backup_job_status';
const BACKUP_SCHEDULE_WINDOW_MINUTES = 15;
const STALE_BACKUP_JOB_MS = 30 * 60 * 1000; // 30 menit — auto-recover bila proses mati mendadak
const SCHEDULE_POLL_INTERVAL_MS = 5 * 60 * 1000; // 5 menit (identik dengan cron */5 WIB DMS)
const UPLOAD_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISK_HEADROOM_MULTIPLIER = 2.2;

export interface BackupActorContext {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly ipAddress: string | null;
}

export interface BackupScheduleEvaluation {
  readonly shouldRun: boolean;
  readonly reason?:
    | 'disabled'
    | 'invalid_time'
    | 'not_scheduled_day'
    | 'outside_schedule_window'
    | 'already_ran_for_slot';
  readonly slotKey?: string;
  readonly runDateWib?: string;
  readonly currentWib: string;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getJakartaClockParts(date: Date): {
  dateIso: string;
  dayOfWeek: number;
  hour: number;
  minute: number;
  totalMinutes: number;
  displayWib: string;
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const year = read('year');
  const month = read('month');
  const day = read('day');
  const weekday = read('weekday');
  const hour = Number(read('hour')) % 24;
  const minute = Number(read('minute'));
  const dateIso = `${year}-${month}-${day}`;
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');

  return {
    dateIso,
    dayOfWeek: WEEKDAY_MAP[weekday] ?? 0,
    hour,
    minute,
    totalMinutes: hour * 60 + minute,
    displayWib: `${dateIso} ${hh}:${mm} WIB`,
  };
}

/**
 * Pure evaluator jadwal backup otomatis berbasis zona waktu WIB (Asia/Jakarta).
 * Mendukung frekuensi `daily` / `weekly` (Minggu), presisi menit `HH:mm`,
 * jendela toleransi 15 menit (termasuk lintas tengah malam 23:55 -> 00:00),
 * serta idempotensi per slot agar tidak pernah berjalan ganda.
 */
export function evaluateBackupScheduleDue(
  schedule: BackupScheduleConfig,
  now: Date,
  lastRun: ScheduledBackupLastRun | null,
): BackupScheduleEvaluation {
  const nowParts = getJakartaClockParts(now);

  if (!schedule.enabled) {
    return { shouldRun: false, reason: 'disabled', currentWib: nowParts.displayWib };
  }

  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(schedule.timeWib);
  if (!timeMatch) {
    return { shouldRun: false, reason: 'invalid_time', currentWib: nowParts.displayWib };
  }

  const targetMinutes = Number(timeMatch[1]) * 60 + Number(timeMatch[2]);

  const candidates: Array<{ dateIso: string; dayOfWeek: number; diffMinutes: number }> = [
    {
      dateIso: nowParts.dateIso,
      dayOfWeek: nowParts.dayOfWeek,
      diffMinutes: nowParts.totalMinutes - targetMinutes,
    },
  ];

  if (nowParts.totalMinutes < BACKUP_SCHEDULE_WINDOW_MINUTES) {
    const prevParts = getJakartaClockParts(new Date(now.getTime() - 24 * 60 * 60 * 1000));
    candidates.push({
      dateIso: prevParts.dateIso,
      dayOfWeek: prevParts.dayOfWeek,
      diffMinutes: nowParts.totalMinutes + 24 * 60 - targetMinutes,
    });
  }

  let matchedWrongDay = false;

  for (const candidate of candidates) {
    const inWindow =
      candidate.diffMinutes >= 0 && candidate.diffMinutes < BACKUP_SCHEDULE_WINDOW_MINUTES;
    if (!inWindow) continue;

    if (schedule.frequency === 'weekly' && candidate.dayOfWeek !== 0) {
      matchedWrongDay = true;
      continue;
    }

    const slotKey = `${candidate.dateIso}|${schedule.frequency}|${schedule.timeWib}`;
    if (lastRun?.slotKey === slotKey) {
      return {
        shouldRun: false,
        reason: 'already_ran_for_slot',
        slotKey,
        runDateWib: candidate.dateIso,
        currentWib: nowParts.displayWib,
      };
    }

    return {
      shouldRun: true,
      slotKey,
      runDateWib: candidate.dateIso,
      currentWib: nowParts.displayWib,
    };
  }

  if (matchedWrongDay || (schedule.frequency === 'weekly' && nowParts.dayOfWeek !== 0)) {
    return { shouldRun: false, reason: 'not_scheduled_day', currentWib: nowParts.displayWib };
  }

  return { shouldRun: false, reason: 'outside_schedule_window', currentWib: nowParts.displayWib };
}

function formatLocalDateIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function escapeSqlLiteral(val: unknown, dataType?: string): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  if (Buffer.isBuffer(val) || val instanceof Uint8Array) {
    return `'\\x${Buffer.from(val).toString('hex')}'::bytea`;
  }
  if (val instanceof Date) {
    if (dataType === 'date') {
      return `'${formatLocalDateIso(val)}'::date`;
    }
    return `'${val.toISOString().replace(/'/g, "''")}'::timestamptz`;
  }
  if (dataType === 'json' || dataType === 'jsonb') {
    const jsonStr = typeof val === 'string' ? val : JSON.stringify(val);
    return `'${jsonStr.replace(/'/g, "''")}'::${dataType}`;
  }
  if (Array.isArray(val)) {
    const items = val.map((item) => {
      if (item === null || item === undefined) return 'NULL';
      return `"${String(item).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    });
    return `'{${items.join(',')}}'::text[]`;
  }
  if (typeof val === 'object') {
    return `'${JSON.stringify(val).replace(/'/g, "''")}'::jsonb`;
  }
  return `'${String(val).replace(/'/g, "''")}'`;
}

async function writeLineToStream(
  stream: ReturnType<typeof openLocalWriteStream>,
  line: string,
): Promise<void> {
  if (!stream.write(line)) {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      stream.once('drain', resolvePromise);
      stream.once('error', rejectPromise);
    });
  }
}

function formatGigabytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildPgCliEnv(databaseUrl: string): NodeJS.ProcessEnv {
  const dbUrl = new URL(databaseUrl);
  return {
    ...getChildProcessBaseEnv(),
    PGHOST: dbUrl.hostname,
    PGPORT: dbUrl.port || '5432',
    PGUSER: decodeURIComponent(dbUrl.username),
    PGPASSWORD: decodeURIComponent(dbUrl.password),
    PGDATABASE: dbUrl.pathname.replace(/^\//, ''),
  };
}

interface BackupUploadSessionMeta {
  readonly uploadId: string;
  readonly actorId: string;
  readonly fileName: string;
  readonly totalSizeBytes: number;
  readonly chunkSizeBytes: number;
  readonly totalChunks: number;
  readonly createdAt: string;
}

export interface BackupSqlTransaction {
  file(path: string): PromiseLike<unknown>;
}

export interface BackupSqlClient {
  unsafe<T extends readonly unknown[] = readonly Record<string, unknown>[]>(
    query: string,
  ): PromiseLike<T>;
  begin<T>(cb: (tx: BackupSqlTransaction) => Promise<T>): Promise<T>;
}

export interface BackupServiceOptions {
  readonly db: DbClient;
  readonly sqlClient: BackupSqlClient;
  readonly databaseUrl: string;
  readonly storageLocalRoot: string;
  readonly backupsDir?: string;
  readonly cache?: AppCacheContract;
  readonly logger?: AppLogger;
}

export interface BackupServiceContract {
  getBackupsOverview(): Promise<{
    readonly archives: BackupArchiveItem[];
    readonly schedule: BackupScheduleConfig;
    readonly jobStatus: SystemBackupJobStatus;
    readonly lastScheduledRun: ScheduledBackupLastRun | null;
  }>;
  getBackupSchedule(): Promise<BackupScheduleConfig>;
  updateBackupSchedule(
    input: BackupScheduleConfig,
    actor: BackupActorContext,
  ): Promise<BackupScheduleConfig>;
  getBackupJobStatus(): Promise<SystemBackupJobStatus>;
  getLastScheduledBackupRun(): Promise<ScheduledBackupLastRun | null>;
  listBackups(): Promise<BackupArchiveItem[]>;
  createBackupArchive(
    input: CreateBackupInput,
    actor: BackupActorContext | null,
  ): Promise<{
    readonly queued: true;
    readonly mode: 'db_only' | 'full';
    readonly message: string;
  }>;
  executeBackupArchiveJob(
    mode: 'db_only' | 'full',
    actor: BackupActorContext | null,
  ): Promise<{
    readonly fileName: string;
    readonly mode: 'db_only' | 'full';
    readonly dumpTool: 'pg_dump' | 'pg_native_dump';
    readonly sizeBytes: number;
    readonly createdAt: string;
  }>;
  downloadBackupArchiveStream(fileName: string): Promise<{
    readonly fileName: string;
    readonly sizeBytes: number;
    readonly openStream: (range?: { start?: number; end?: number }) => ReadStream;
  }>;
  initBackupChunkedUpload(
    input: InitBackupUploadInput,
    actor: BackupActorContext,
  ): Promise<{
    readonly uploadId: string;
    readonly chunkSizeBytes: number;
    readonly totalChunks: number;
    readonly maxRetriesPerChunk: number;
  }>;
  receiveBackupUploadChunk(
    uploadId: string,
    chunkIndex: number,
    chunkBuffer: Buffer,
    actor: BackupActorContext,
  ): Promise<{
    readonly uploadId: string;
    readonly chunkIndex: number;
    readonly receivedBytes: number;
  }>;
  completeBackupChunkedUpload(
    uploadId: string,
    actor: BackupActorContext,
  ): Promise<UploadedBackupResult>;
  abortBackupChunkedUpload(
    uploadId: string,
    actor: BackupActorContext,
  ): Promise<{ readonly aborted: true; readonly uploadId: string }>;
  deleteBackupArchive(fileName: string, actor: BackupActorContext): Promise<void>;
  restoreBackupArchive(
    input: RestoreBackupInput,
    actor: BackupActorContext,
  ): Promise<{ readonly queued: true; readonly fileName: string; readonly message: string }>;
  executeRestoreArchiveJob(
    fileName: string,
    actor: BackupActorContext,
  ): Promise<{ readonly restored: true; readonly fileName: string }>;
  runScheduledBackupEvaluation(): Promise<Record<string, unknown>>;
  startBackgroundScheduler(): void;
  stopBackgroundScheduler(): void;
}

export function createBackupService(options: BackupServiceOptions): BackupServiceContract {
  const { db, sqlClient, databaseUrl, cache, logger } = options;
  const storageRootDir = path.resolve(options.storageLocalRoot);
  const backupsDir = path.resolve(options.backupsDir ?? path.join(storageRootDir, 'backups'));

  let activeJobInProcess = false;
  let schedulerTimer: ReturnType<typeof setInterval> | null = null;

  async function findSettingRowByKey(key: string) {
    const rows = await db
      .select()
      .from(systemKvSettings)
      .where(eq(systemKvSettings.key, key))
      .limit(1);
    return rows[0] ?? null;
  }

  async function upsertSettingValue(params: {
    readonly key: string;
    readonly value: string;
    readonly displayName: string;
    readonly group?: string;
    readonly type?: string;
  }): Promise<void> {
    await db
      .insert(systemKvSettings)
      .values({
        key: params.key,
        value: params.value,
        displayName: params.displayName,
        group: params.group ?? 'backup',
        type: params.type ?? 'json',
      })
      .onConflictDoUpdate({
        target: systemKvSettings.key,
        set: {
          value: params.value,
          updatedAt: new Date(),
        },
      });
  }

  async function recordBackupAudit(params: {
    readonly action: string;
    readonly entityId: string;
    readonly actor: BackupActorContext | null;
    readonly beforeJson?: unknown;
    readonly afterJson?: unknown;
  }): Promise<void> {
    try {
      await db.insert(auditLogs).values({
        userId: params.actor?.id ?? null,
        action: params.action,
        entityType: 'system_backup',
        entityId: params.entityId.slice(0, 64),
        beforeJson: params.beforeJson ?? null,
        afterJson: params.afterJson ?? null,
        ipAddress: params.actor?.ipAddress ?? null,
      });
    } catch (err) {
      logger?.warn({ err, action: params.action }, 'Gagal mencatat audit log backup');
    }
  }

  async function getBackupJobStatus(): Promise<SystemBackupJobStatus> {
    const row = await findSettingRowByKey(BACKUP_JOB_STATUS_KEY);
    if (row?.value) {
      try {
        const parsed = JSON.parse(row.value) as SystemBackupJobStatus;
        if (parsed.status === 'processing') {
          const updatedMs = Date.parse(parsed.updatedAt);
          if (!Number.isNaN(updatedMs) && Date.now() - updatedMs > STALE_BACKUP_JOB_MS) {
            return {
              ...parsed,
              status: 'failed',
              progress: 100,
              stage: 'Proses sebelumnya terhenti tak terduga (> 30 menit tanpa pembaruan).',
              error:
                parsed.error ??
                'Kunci proses otomatis dilepaskan karena melewati batas 30 menit tanpa respons.',
            };
          }
        }
        return parsed;
      } catch {
        // fallback ke idle
      }
    }
    return {
      status: 'idle',
      type: null,
      progress: 0,
      stage: '',
      updatedAt: new Date().toISOString(),
    };
  }

  async function setBackupJobStatus(next: SystemBackupJobStatus): Promise<void> {
    await upsertSettingValue({
      key: BACKUP_JOB_STATUS_KEY,
      value: JSON.stringify(next),
      group: 'backup',
      displayName: 'Status Progres Backup & Restore',
      type: 'json',
    });
  }

  async function getBackupSchedule(): Promise<BackupScheduleConfig> {
    const row = await findSettingRowByKey(BACKUP_SCHEDULE_SETTING_KEY);
    if (row?.value) {
      try {
        return backupScheduleSchema.parse(JSON.parse(row.value));
      } catch {
        // fallback default
      }
    }
    return {
      enabled: false,
      frequency: 'daily',
      timeWib: '02:30',
      mode: 'db_only',
      retentionDays: 14,
    };
  }

  async function updateBackupSchedule(
    input: BackupScheduleConfig,
    actor: BackupActorContext,
  ): Promise<BackupScheduleConfig> {
    const before = await getBackupSchedule();
    await upsertSettingValue({
      key: BACKUP_SCHEDULE_SETTING_KEY,
      value: JSON.stringify(input),
      group: 'backup',
      displayName: 'Jadwal Backup Otomatis Sistem',
      type: 'json',
    });

    await recordBackupAudit({
      action: 'BACKUP_SCHEDULE_UPDATED',
      entityId: BACKUP_SCHEDULE_SETTING_KEY,
      actor,
      beforeJson: before,
      afterJson: input,
    });

    return input;
  }

  async function getLastScheduledBackupRun(): Promise<ScheduledBackupLastRun | null> {
    const row = await findSettingRowByKey(BACKUP_LAST_RUN_SETTING_KEY);
    if (!row?.value) return null;
    try {
      const parsed = JSON.parse(row.value) as Partial<ScheduledBackupLastRun>;
      if (
        typeof parsed.slotKey === 'string' &&
        typeof parsed.runDateWib === 'string' &&
        typeof parsed.executedAt === 'string' &&
        typeof parsed.fileName === 'string' &&
        (parsed.mode === 'db_only' || parsed.mode === 'full')
      ) {
        return parsed as ScheduledBackupLastRun;
      }
      return null;
    } catch {
      return null;
    }
  }

  async function setLastScheduledBackupRun(data: ScheduledBackupLastRun): Promise<void> {
    await upsertSettingValue({
      key: BACKUP_LAST_RUN_SETTING_KEY,
      value: JSON.stringify(data),
      group: 'backup',
      displayName: 'Riwayat Eksekusi Backup Terjadwal Terakhir',
      type: 'json',
    });
  }

  async function listBackups(): Promise<BackupArchiveItem[]> {
    const files = await listBackupZipFiles(backupsDir);
    const items: BackupArchiveItem[] = files.map((f) => ({
      fileName: f.name,
      sizeBytes: f.sizeBytes,
      createdAt: f.mtimeIso,
      mode: f.name.includes('-full-') ? 'full' : 'db_only',
    }));
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return items;
  }

  async function getTopologicalPublicTables(): Promise<string[]> {
    const tablesRows = await sqlClient.unsafe<Array<{ tablename: string }>>(
      `SELECT tablename FROM pg_tables
       WHERE schemaname = 'public'
         AND tablename NOT IN ('__drizzle_migrations', 'sessions')
       ORDER BY tablename`,
    );
    const rawTables = tablesRows.map((r: { tablename: string }) => r.tablename);
    const fkRows = await sqlClient.unsafe<Array<{ child_table: string; parent_table: string }>>(
      `SELECT DISTINCT
         child.relname AS child_table,
         parent.relname AS parent_table
       FROM pg_constraint con
       JOIN pg_class child ON child.oid = con.conrelid
       JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
       JOIN pg_class parent ON parent.oid = con.confrelid
       JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
       WHERE con.contype = 'f'
         AND child_ns.nspname = 'public'
         AND parent_ns.nspname = 'public'
         AND child.relname <> parent.relname`,
    );
    return sortTablesTopologically(
      rawTables,
      fkRows.map((r) => ({ childTable: r.child_table, parentTable: r.parent_table })),
    );
  }

  async function generateDatabaseDumpToFile(destSqlPath: string): Promise<{
    readonly tool: 'pg_dump' | 'pg_native_dump';
  }> {
    try {
      const pgEnv = buildPgCliEnv(databaseUrl);
      await execFileAsync(
        'pg_dump',
        [
          '--no-owner',
          '--no-privileges',
          '--clean',
          '--if-exists',
          '--exclude-table-data=sessions',
          '-f',
          destSqlPath,
        ],
        { env: pgEnv, maxBuffer: 8 * 1024 * 1024, timeout: 10 * 60_000 },
      );
      return { tool: 'pg_dump' };
    } catch (dumpErr) {
      const errCode = (dumpErr as NodeJS.ErrnoException)?.code;
      const errMsg = dumpErr instanceof Error ? dumpErr.message : '';
      const isBinaryMissing = errCode === 'ENOENT' || errMsg.includes('ENOENT');
      if (!isBinaryMissing) {
        const sanitized = errMsg.replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, 'postgresql://***');
        throw new Error(`pg_dump gagal membuat dump database: ${sanitized}`, { cause: dumpErr });
      }

      // Fallback real SQL data dump streaming ke disk ketika binary pg_dump tidak tersedia di PATH
      // Menggunakan urutan topologis Foreign Key (parent -> child) sehingga aman di-restore oleh non-superuser.
      const out = openLocalWriteStream(destSqlPath, 'utf8');
      try {
        const tableNames = await getTopologicalPublicTables();

        const colMetaRows = await sqlClient.unsafe<
          Array<{
            table_name: string;
            column_name: string;
            data_type: string;
            column_default: string | null;
          }>
        >(
          `SELECT table_name, column_name, data_type, column_default
           FROM information_schema.columns
           WHERE table_schema = 'public'
           ORDER BY table_name, ordinal_position`,
        );

        const colTypesByTable = new Map<string, Map<string, string>>();
        const serialCols: Array<{ tableName: string; colName: string }> = [];
        for (const cm of colMetaRows) {
          if (!tableNames.includes(cm.table_name)) continue;
          let map = colTypesByTable.get(cm.table_name);
          if (!map) {
            map = new Map();
            colTypesByTable.set(cm.table_name, map);
          }
          map.set(cm.column_name, cm.data_type);
          if (cm.column_default && cm.column_default.includes('nextval(')) {
            serialCols.push({ tableName: cm.table_name, colName: cm.column_name });
          }
        }

        await writeLineToStream(
          out,
          `-- POS Sawit & Pupuk Native SQL Data Dump (FK Topological Order)\n-- Generated at ${new Date().toISOString()}\n\n`,
        );

        // SATU TRUNCATE sekaligus di awal agar CASCADE parent tidak menghapus child yang sudah di-INSERT
        if (tableNames.length > 0) {
          const quotedAll = tableNames.map((t: string) => `"${t.replace(/"/g, '""')}"`).join(', ');
          await writeLineToStream(out, `TRUNCATE TABLE ${quotedAll} RESTART IDENTITY CASCADE;\n\n`);
        }

        for (const tablename of tableNames) {
          const quotedTable = `"${tablename.replace(/"/g, '""')}"`;
          const colTypes = colTypesByTable.get(tablename);
          const rows = await sqlClient.unsafe<Array<Record<string, unknown>>>(
            `SELECT * FROM ${quotedTable}`,
          );
          if (rows.length > 0) {
            const firstRow = rows[0];
            if (!firstRow) continue;
            const cols = Object.keys(firstRow);
            const colList = cols.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ');
            for (const row of rows) {
              const vals = cols.map((c) => escapeSqlLiteral(row[c], colTypes?.get(c))).join(', ');
              await writeLineToStream(
                out,
                `INSERT INTO ${quotedTable} (${colList}) VALUES (${vals});\n`,
              );
            }
            await writeLineToStream(out, '\n');
          }
        }

        for (const sc of serialCols) {
          const qt = `"${sc.tableName.replace(/"/g, '""')}"`;
          const qc = `"${sc.colName.replace(/"/g, '""')}"`;
          await writeLineToStream(
            out,
            `SELECT setval(pg_get_serial_sequence('${qt}', '${sc.colName.replace(/'/g, "''")}'), COALESCE((SELECT MAX(${qc}) FROM ${qt}), 1), (SELECT COUNT(*) > 0 FROM ${qt}));\n`,
          );
        }

        await new Promise<void>((resolvePromise, rejectPromise) => {
          out.end(() => resolvePromise());
          out.once('error', rejectPromise);
        });
        return { tool: 'pg_native_dump' };
      } catch (err) {
        out.destroy();
        throw err;
      }
    }
  }

  async function executeBackupArchiveJob(
    mode: 'db_only' | 'full',
    actor: BackupActorContext | null,
  ): Promise<{
    readonly fileName: string;
    readonly mode: 'db_only' | 'full';
    readonly dumpTool: 'pg_dump' | 'pg_native_dump';
    readonly sizeBytes: number;
    readonly createdAt: string;
  }> {
    activeJobInProcess = true;
    try {
      await setBackupJobStatus({
        status: 'processing',
        type: 'backup',
        progress: 30,
        stage: 'Melakukan dump database PostgreSQL ke disk sementara...',
        updatedAt: new Date().toISOString(),
      });

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const fileName = `backup-pos-${mode}-${timestamp}.zip`;
      const createdAt = new Date().toISOString();

      const result = await withTempWorkspace('pos-sawit-backup-', async (ws) => {
        const sqlPath = path.join(ws.dir, 'database.sql');
        const dump = await generateDatabaseDumpToFile(sqlPath);
        const sqlSha = await computeFileSha256Streaming(sqlPath);

        await setBackupJobStatus({
          status: 'processing',
          type: 'backup',
          progress: 65,
          stage:
            mode === 'full'
              ? 'Mengemas arsip database & storage secara streaming...'
              : 'Mengemas arsip database secara streaming...',
          updatedAt: new Date().toISOString(),
        });

        const manifest = {
          app: 'POS Sawit & Pupuk',
          mode,
          dumpTool: dump.tool,
          createdAt,
          createdBy: actor?.email ?? 'scheduler',
          databaseSqlSha256: sqlSha,
        };

        const tempZipPath = path.join(ws.dir, `${fileName}.part`);
        await new Promise<void>((resolvePromise, rejectPromise) => {
          const outStream = openLocalWriteStream(tempZipPath);
          const archive = new ZipArchive({ zlib: { level: 6 } });
          outStream.on('close', resolvePromise);
          outStream.on('error', rejectPromise);
          archive.on('error', rejectPromise);
          archive.pipe(outStream);

          archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' });
          archive.file(sqlPath, { name: 'database.sql' });

          if (mode === 'full') {
            void fs
              .readdir(storageRootDir, { withFileTypes: true })
              .then((entries) => {
                for (const entry of entries) {
                  // Hindari rekursi: jangan pernah mengarsipkan folder `backups` ke dalam backup baru
                  if (entry.name === 'backups' || entry.name.startsWith('.')) continue;
                  const abs = path.join(storageRootDir, entry.name);
                  if (entry.isDirectory()) {
                    archive.directory(abs, `storage/${entry.name}`);
                  } else if (entry.isFile()) {
                    archive.file(abs, { name: `storage/${entry.name}` });
                  }
                }
                void archive.finalize();
              })
              .catch(() => {
                void archive.finalize();
              });
          } else {
            void archive.finalize();
          }
        });

        const moved = await moveFileToBackupsDir(tempZipPath, backupsDir, fileName);
        return {
          dumpTool: dump.tool,
          sizeBytes: moved.sizeBytes,
        };
      });

      await recordBackupAudit({
        action: 'BACKUP_CREATED',
        entityId: fileName,
        actor,
        afterJson: {
          fileName,
          mode,
          sizeBytes: result.sizeBytes,
          dumpTool: result.dumpTool,
        },
      });

      await setBackupJobStatus({
        status: 'completed',
        type: 'backup',
        progress: 100,
        stage: `Backup selesai: ${fileName}`,
        fileName,
        updatedAt: new Date().toISOString(),
      });

      return {
        fileName,
        mode,
        dumpTool: result.dumpTool,
        sizeBytes: result.sizeBytes,
        createdAt,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan backup.';
      await setBackupJobStatus({
        status: 'failed',
        type: 'backup',
        progress: 100,
        stage: 'Backup gagal diproses.',
        error: msg,
        updatedAt: new Date().toISOString(),
      }).catch(() => undefined);
      logger?.error({ err, mode }, 'Eksekusi backup gagal');
      throw err;
    } finally {
      activeJobInProcess = false;
    }
  }

  async function createBackupArchive(
    input: CreateBackupInput,
    actor: BackupActorContext | null,
  ): Promise<{
    readonly queued: true;
    readonly mode: 'db_only' | 'full';
    readonly message: string;
  }> {
    const currentJob = await getBackupJobStatus();
    if (activeJobInProcess || currentJob.status === 'processing') {
      throw new DomainError(
        ERROR_CODE.Conflict,
        409,
        `Proses ${currentJob.type === 'restore' ? 'restore' : 'backup'} masih berjalan di background. Tunggu hingga selesai.`,
      );
    }

    activeJobInProcess = true;
    await setBackupJobStatus({
      status: 'processing',
      type: 'backup',
      progress: 10,
      stage: 'Menyiapkan antrean backup...',
      updatedAt: new Date().toISOString(),
    });

    setImmediate(() => {
      void executeBackupArchiveJob(input.mode, actor).catch((err) => {
        logger?.error({ err }, 'Gagal menjalankan background backup');
      });
    });

    return {
      queued: true,
      mode: input.mode,
      message: 'Backup dijadwalkan di background queue.',
    };
  }

  async function downloadBackupArchiveStream(fileName: string) {
    assertSafeArchiveEntry(fileName);
    try {
      const st = await statBackupFile(backupsDir, fileName);
      return {
        fileName,
        sizeBytes: st.sizeBytes,
        openStream: (range?: { start?: number; end?: number }) =>
          openBackupReadStream(backupsDir, fileName, range),
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Berkas arsip backup tidak ditemukan.');
      }
      throw err;
    }
  }

  async function loadUploadSessionMeta(
    uploadId: string,
    actorId: string,
  ): Promise<{ sessionDir: string; meta: BackupUploadSessionMeta }> {
    if (!UPLOAD_ID_RE.test(uploadId)) {
      throw new DomainError(ERROR_CODE.ValidationError, 400, 'ID sesi unggah backup tidak valid.');
    }
    const loaded = await readBackupUploadSessionMetaJson(backupsDir, uploadId);
    if (!loaded) {
      throw new DomainError(
        ERROR_CODE.NotFound,
        404,
        'Sesi unggah backup tidak ditemukan atau sudah kedaluwarsa.',
      );
    }

    const meta = JSON.parse(loaded.rawMeta) as BackupUploadSessionMeta;
    if (meta.actorId !== actorId) {
      throw new DomainError(
        ERROR_CODE.Forbidden,
        403,
        'Anda tidak berwenang mengakses sesi unggah backup ini.',
      );
    }
    return { sessionDir: loaded.sessionDir, meta };
  }

  async function initBackupChunkedUpload(input: InitBackupUploadInput, actor: BackupActorContext) {
    const expectedChunks = Math.ceil(input.totalSizeBytes / input.chunkSizeBytes);
    if (input.totalChunks !== expectedChunks) {
      throw new DomainError(
        ERROR_CODE.ValidationError,
        400,
        `Jumlah chunk tidak sesuai ukuran berkas (diharapkan ${expectedChunks}, diterima ${input.totalChunks}).`,
      );
    }

    const capacity = await getBackupDiskCapacity(backupsDir);
    const requiredFreeBytes = Math.ceil(input.totalSizeBytes * DISK_HEADROOM_MULTIPLIER);
    if (capacity.freeBytes > 0 && capacity.freeBytes < requiredFreeBytes) {
      throw new DomainError(
        ERROR_CODE.ValidationError,
        400,
        `Ruang disk server tidak mencukupi. Tersisa ${formatGigabytes(capacity.freeBytes)}, dibutuhkan minimal ${formatGigabytes(requiredFreeBytes)} (2,2x ukuran arsip agar aman untuk proses restore).`,
      );
    }

    void cleanupStaleBackupUploadDirs(backupsDir).catch(() => undefined);

    const uploadId = crypto.randomUUID();
    const sessionMeta: BackupUploadSessionMeta = {
      uploadId,
      actorId: actor.id,
      fileName: input.fileName,
      totalSizeBytes: input.totalSizeBytes,
      chunkSizeBytes: input.chunkSizeBytes,
      totalChunks: input.totalChunks,
      createdAt: new Date().toISOString(),
    };

    await createBackupUploadSessionFiles(
      backupsDir,
      uploadId,
      JSON.stringify(sessionMeta, null, 2),
    );

    return {
      uploadId,
      chunkSizeBytes: input.chunkSizeBytes,
      totalChunks: input.totalChunks,
      maxRetriesPerChunk: 3,
    };
  }

  async function receiveBackupUploadChunk(
    uploadId: string,
    chunkIndex: number,
    chunkBuffer: Buffer,
    actor: BackupActorContext,
  ) {
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
      throw new DomainError(ERROR_CODE.ValidationError, 400, 'Indeks chunk tidak valid.');
    }

    const { sessionDir, meta } = await loadUploadSessionMeta(uploadId, actor.id);
    if (chunkIndex >= meta.totalChunks) {
      throw new DomainError(
        ERROR_CODE.ValidationError,
        400,
        `Indeks chunk (${chunkIndex}) melebihi total chunk (${meta.totalChunks}).`,
      );
    }

    const isLastChunk = chunkIndex === meta.totalChunks - 1;
    const expectedLength = isLastChunk
      ? meta.totalSizeBytes - chunkIndex * meta.chunkSizeBytes
      : meta.chunkSizeBytes;

    if (chunkBuffer.byteLength !== expectedLength) {
      throw new DomainError(
        ERROR_CODE.ValidationError,
        400,
        `Ukuran chunk #${chunkIndex} tidak sesuai (diharapkan ${expectedLength} byte, diterima ${chunkBuffer.byteLength} byte).`,
      );
    }

    const offset = chunkIndex * meta.chunkSizeBytes;
    await writeBackupUploadChunkAtOffset(sessionDir, chunkIndex, offset, chunkBuffer);

    return {
      uploadId,
      chunkIndex,
      receivedBytes: chunkBuffer.byteLength,
    };
  }

  async function completeBackupChunkedUpload(
    uploadId: string,
    actor: BackupActorContext,
  ): Promise<UploadedBackupResult> {
    const { sessionDir, meta } = await loadUploadSessionMeta(uploadId, actor.id);

    try {
      const { receivedChunkNames, partSizeBytes, partPath } =
        await inspectBackupUploadSessionState(sessionDir);
      const receivedSet = new Set(receivedChunkNames);
      for (let i = 0; i < meta.totalChunks; i++) {
        if (!receivedSet.has(String(i))) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            `Bagian berkas belum lengkap (chunk #${i + 1} dari ${meta.totalChunks} belum diterima).`,
          );
        }
      }

      if (partSizeBytes !== meta.totalSizeBytes) {
        throw new DomainError(
          ERROR_CODE.ValidationError,
          400,
          `Ukuran berkas hasil penggabungan tidak cocok (${partSizeBytes} vs ${meta.totalSizeBytes} byte).`,
        );
      }

      const validated = await validateBackupZipFileStreaming(partPath);

      const diskCap = await getBackupDiskCapacity(backupsDir);
      if (
        diskCap.freeBytes > 0 &&
        validated.totalUncompressedBytes > Math.floor(diskCap.freeBytes * 0.85)
      ) {
        throw new DomainError(
          ERROR_CODE.ValidationError,
          400,
          `Ukuran isi arsip setelah diekstrak (${formatGigabytes(validated.totalUncompressedBytes)}) terlalu besar dibanding sisa disk server (${formatGigabytes(diskCap.freeBytes)}).`,
        );
      }

      const finalFileName = buildSafeUploadedBackupFileName(meta.fileName, validated.inferredMode);
      const moved = await moveFileToBackupsDir(partPath, backupsDir, finalFileName);

      await recordBackupAudit({
        action: 'BACKUP_UPLOADED',
        entityId: finalFileName,
        actor,
        afterJson: {
          fileName: finalFileName,
          originalFileName: meta.fileName,
          mode: validated.inferredMode,
          sizeBytes: moved.sizeBytes,
          entryCount: validated.entryCount,
          storageFileCount: validated.storageFileCount,
        },
      });

      return {
        fileName: finalFileName,
        sizeBytes: moved.sizeBytes,
        mode: validated.inferredMode,
        entryCount: validated.entryCount,
        storageFileCount: validated.storageFileCount,
      };
    } finally {
      await removeBackupUploadSessionDir(sessionDir);
    }
  }

  async function abortBackupChunkedUpload(uploadId: string, actor: BackupActorContext) {
    const { sessionDir } = await loadUploadSessionMeta(uploadId, actor.id);
    await removeBackupUploadSessionDir(sessionDir);
    return { aborted: true as const, uploadId };
  }

  async function deleteBackupArchive(fileName: string, actor: BackupActorContext): Promise<void> {
    assertSafeArchiveEntry(fileName);
    try {
      await statBackupFile(backupsDir, fileName);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Berkas arsip backup tidak ditemukan.');
      }
      throw err;
    }

    await deleteBackupFile(backupsDir, fileName);
    await recordBackupAudit({
      action: 'BACKUP_DELETED',
      entityId: fileName,
      actor,
      beforeJson: { fileName },
    });
  }

  async function executeRestoreArchiveJob(
    fileName: string,
    actor: BackupActorContext,
  ): Promise<{ readonly restored: true; readonly fileName: string }> {
    activeJobInProcess = true;
    try {
      await setBackupJobStatus({
        status: 'processing',
        type: 'restore',
        progress: 30,
        stage: `Memvalidasi arsip ${fileName} secara streaming...`,
        fileName,
        updatedAt: new Date().toISOString(),
      });

      assertSafeArchiveEntry(fileName);
      const st = await statBackupFile(backupsDir, fileName);
      const archiveInfo = await validateBackupZipFileStreaming(st.absPath);

      // Simpan sesi login aktif agar Superadmin tidak otomatis logout setelah reset schema
      const activeSessionsSnapshot = await db
        .select()
        .from(sessions)
        .where(and(isNull(sessions.revokedAt), gte(sessions.expiresAt, new Date())));

      const pgEnv = buildPgCliEnv(databaseUrl);

      await setBackupJobStatus({
        status: 'processing',
        type: 'restore',
        progress: 45,
        stage: 'Mengekstrak & memulihkan database PostgreSQL secara atomik...',
        fileName,
        updatedAt: new Date().toISOString(),
      });

      await withTempWorkspace('pos-sawit-restore-', async (ws) => {
        try {
          const orderedTables = await getTopologicalPublicTables().catch(() => []);
          const sqlFilePath = path.join(ws.dir, 'database.sql');
          await extractBackupDatabaseSqlStreaming(st.absPath, sqlFilePath, { orderedTables });

          try {
            await execFileAsync('psql', ['-1', '-v', 'ON_ERROR_STOP=1', '-f', sqlFilePath], {
              env: pgEnv,
              timeout: 15 * 60_000,
              maxBuffer: 32 * 1024 * 1024,
            });
          } catch (psqlErr) {
            const code = (psqlErr as NodeJS.ErrnoException)?.code;
            const msg = psqlErr instanceof Error ? psqlErr.message : '';
            if (code === 'ENOENT' || msg.includes('ENOENT')) {
              // Fallback atomik via driver postgres-js ketika binary psql tidak tersedia di PATH
              await sqlClient.begin(async (tx: BackupSqlTransaction) => {
                await tx.file(sqlFilePath);
              });
            } else {
              throw psqlErr;
            }
          }
        } catch (err) {
          const rawDetail =
            err instanceof Error ? err.message : 'Gagal menjalankan restore database';
          const detail = rawDetail.replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, 'postgresql://***');
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            `Restore atomik gagal dan seluruh perubahan di-rollback: ${detail}`,
          );
        }
      });

      // Pastikan tabel sessions & system_kv_settings selalu ada pasca restore (pengaman untuk dump lama)
      try {
        await sqlClient.unsafe(
          `CREATE TABLE IF NOT EXISTS "sessions" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "user_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
            "token_hash" varchar(128) NOT NULL UNIQUE,
            "user_agent" text,
            "ip_address" varchar(64),
            "expires_at" timestamp with time zone NOT NULL,
            "revoked_at" timestamp with time zone,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL
          );`,
        );
      } catch (err: unknown) {
        logger?.warn({ err }, 'Gagal memastikan tabel sessions pasca restore');
      }

      try {
        await sqlClient.unsafe(
          `CREATE TABLE IF NOT EXISTS "system_kv_settings" (
            "key" varchar(100) PRIMARY KEY NOT NULL,
            "value" text NOT NULL,
            "group" varchar(64) DEFAULT 'general' NOT NULL,
            "display_name" varchar(160) DEFAULT '' NOT NULL,
            "type" varchar(32) DEFAULT 'string' NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
          );`,
        );
      } catch (err: unknown) {
        logger?.warn({ err }, 'Gagal memastikan tabel system_kv_settings pasca restore');
      }

      // Pulihkan sesi aktif secara best-effort agar operator tetap login
      if (activeSessionsSnapshot.length > 0) {
        try {
          const restoredUserIds = new Set(
            (await db.select({ id: users.id }).from(users)).map((u) => u.id),
          );
          const validSessions = activeSessionsSnapshot.filter((s) => restoredUserIds.has(s.userId));
          if (validSessions.length > 0) {
            await db.insert(sessions).values(validSessions).onConflictDoNothing();
          }
        } catch (sessionErr) {
          logger?.warn(
            { err: sessionErr },
            'Sesi aktif tidak dapat dipulihkan otomatis pasca restore; pengguna perlu login ulang',
          );
        }
      }

      // Pulihkan berkas fisik storage secara streaming bila arsip merupakan Full Backup
      await setBackupJobStatus({
        status: 'processing',
        type: 'restore',
        progress: 70,
        stage: archiveInfo.hasStorageEntries
          ? `Memulihkan ${archiveInfo.storageFileCount} berkas fisik storage secara streaming...`
          : 'Memeriksa berkas fisik storage...',
        fileName,
        updatedAt: new Date().toISOString(),
      });

      if (archiveInfo.hasStorageEntries) {
        await extractBackupStorageEntriesStreaming(
          st.absPath,
          storageRootDir,
          archiveInfo.storageFileCount,
          async (extracted, total) => {
            const pct = Math.min(95, 70 + Math.round((extracted / Math.max(1, total)) * 25));
            await setBackupJobStatus({
              status: 'processing',
              type: 'restore',
              progress: pct,
              stage: `Memulihkan berkas storage (${extracted}/${total})...`,
              fileName,
              updatedAt: new Date().toISOString(),
            });
          },
        );
      }

      if (cache) {
        await Promise.all([
          cache.bumpVersion(DASHBOARD_CACHE_VERSION_KEY),
          cache.bumpVersion(PUBLIC_STOREFRONT_CACHE_VERSION_KEY),
        ]).catch(() => undefined);
      }

      await recordBackupAudit({
        action: 'BACKUP_RESTORED',
        entityId: fileName,
        actor,
        afterJson: { fileName, storageFileCount: archiveInfo.storageFileCount },
      });

      await setBackupJobStatus({
        status: 'completed',
        type: 'restore',
        progress: 100,
        stage: `Restore selesai dari ${fileName}`,
        fileName,
        updatedAt: new Date().toISOString(),
      });

      return { restored: true, fileName };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan restore.';
      await setBackupJobStatus({
        status: 'failed',
        type: 'restore',
        progress: 100,
        stage: 'Restore gagal diproses.',
        fileName,
        error: msg,
        updatedAt: new Date().toISOString(),
      }).catch(() => undefined);
      logger?.error({ err, fileName }, 'Eksekusi restore gagal');
      throw err;
    } finally {
      activeJobInProcess = false;
    }
  }

  async function restoreBackupArchive(
    input: RestoreBackupInput,
    actor: BackupActorContext,
  ): Promise<{ readonly queued: true; readonly fileName: string; readonly message: string }> {
    const currentJob = await getBackupJobStatus();
    if (activeJobInProcess || currentJob.status === 'processing') {
      throw new DomainError(
        ERROR_CODE.Conflict,
        409,
        `Proses ${currentJob.type === 'backup' ? 'backup' : 'restore'} masih berjalan di background. Tunggu hingga selesai.`,
      );
    }

    // 1. Verifikasi kata sandi akun aktif secara sinkron sebelum masuk antrean
    const userRows = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, actor.id))
      .limit(1);
    const cred = userRows[0];
    if (!cred?.passwordHash) {
      throw new DomainError(
        ERROR_CODE.Unauthorized,
        401,
        'Kredensial akun tidak ditemukan untuk verifikasi kata sandi.',
      );
    }

    const passwordValid = await verifyPassword(input.currentPassword, cred.passwordHash);
    if (!passwordValid) {
      throw new DomainError(
        ERROR_CODE.Unauthorized,
        401,
        'Kata sandi konfirmasi tidak sesuai. Restore dibatalkan.',
      );
    }

    // 2. Pastikan berkas ada & aman sebelum masuk antrean (stat 0 byte RAM)
    assertSafeArchiveEntry(input.fileName);
    try {
      await statBackupFile(backupsDir, input.fileName);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Berkas arsip backup tidak ditemukan.');
      }
      throw err;
    }

    activeJobInProcess = true;
    await setBackupJobStatus({
      status: 'processing',
      type: 'restore',
      progress: 15,
      stage: `Menyiapkan restore ${input.fileName}...`,
      fileName: input.fileName,
      updatedAt: new Date().toISOString(),
    });

    setImmediate(() => {
      void executeRestoreArchiveJob(input.fileName, actor).catch((err) => {
        logger?.error({ err }, 'Gagal menjalankan background restore');
      });
    });

    return {
      queued: true,
      fileName: input.fileName,
      message: 'Restore dijadwalkan di background queue.',
    };
  }

  async function runScheduledBackupEvaluation(): Promise<Record<string, unknown>> {
    const [schedule, lastRun, jobStatus] = await Promise.all([
      getBackupSchedule(),
      getLastScheduledBackupRun(),
      getBackupJobStatus(),
    ]);

    const evaluation = evaluateBackupScheduleDue(schedule, new Date(), lastRun);
    if (!evaluation.shouldRun || !evaluation.slotKey || !evaluation.runDateWib) {
      return {
        skipped: true,
        reason: evaluation.reason ?? 'outside_schedule_window',
        currentWib: evaluation.currentWib,
        schedule: {
          enabled: schedule.enabled,
          frequency: schedule.frequency,
          timeWib: schedule.timeWib,
        },
      };
    }

    if (activeJobInProcess || jobStatus.status === 'processing') {
      return {
        skipped: true,
        reason: 'job_in_progress',
        currentWib: evaluation.currentWib,
      };
    }

    const created = await executeBackupArchiveJob(schedule.mode, null);

    await setLastScheduledBackupRun({
      slotKey: evaluation.slotKey,
      runDateWib: evaluation.runDateWib,
      executedAt: created.createdAt,
      fileName: created.fileName,
      mode: schedule.mode,
    });

    const cutoffMs = Date.now() - schedule.retentionDays * 24 * 60 * 60 * 1000;
    const pruned = await pruneBackupZipFiles(backupsDir, {
      cutoffMs,
      keepFileName: created.fileName,
    });

    return {
      skipped: false,
      slotKey: evaluation.slotKey,
      currentWib: evaluation.currentWib,
      created,
      pruned,
    };
  }

  async function getBackupsOverview() {
    const [archives, schedule, jobStatus, lastScheduledRun] = await Promise.all([
      listBackups(),
      getBackupSchedule(),
      getBackupJobStatus(),
      getLastScheduledBackupRun(),
    ]);
    return { archives, schedule, jobStatus, lastScheduledRun };
  }

  function startBackgroundScheduler(): void {
    if (schedulerTimer) return;
    schedulerTimer = setInterval(() => {
      void runScheduledBackupEvaluation().catch((err) => {
        logger?.error({ err }, 'Evaluasi jadwal backup otomatis gagal');
      });
    }, SCHEDULE_POLL_INTERVAL_MS);
    schedulerTimer.unref?.();
  }

  function stopBackgroundScheduler(): void {
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
  }

  return {
    getBackupsOverview,
    getBackupSchedule,
    updateBackupSchedule,
    getBackupJobStatus,
    getLastScheduledBackupRun,
    listBackups,
    createBackupArchive,
    executeBackupArchiveJob,
    downloadBackupArchiveStream,
    initBackupChunkedUpload,
    receiveBackupUploadChunk,
    completeBackupChunkedUpload,
    abortBackupChunkedUpload,
    deleteBackupArchive,
    restoreBackupArchive,
    executeRestoreArchiveJob,
    runScheduledBackupEvaluation,
    startBackgroundScheduler,
    stopBackgroundScheduler,
  };
}
