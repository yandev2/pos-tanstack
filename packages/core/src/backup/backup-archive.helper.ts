import fs from 'node:fs/promises';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ERROR_CODE } from '@repo/contracts';
import yauzl, { type Entry, type ZipFile } from 'yauzl';
import { DomainError } from '../common/errors.js';
import {
  assertSafeArchiveEntry,
  openLocalWriteStream,
  readFileHeaderBytes,
  writeRestoredStorageFileFromStream,
} from './backup-storage.js';

export interface ValidatedBackupArchiveInfo {
  readonly entryCount: number;
  readonly storageFileCount: number;
  readonly totalUncompressedBytes: number;
  readonly hasDatabaseSql: boolean;
  readonly hasStorageEntries: boolean;
  readonly inferredMode: 'db_only' | 'full';
  readonly manifest: Record<string, unknown> | null;
}

const ZIP_LOCAL_HEADER_SIG = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const ZIP_EMPTY_ARCHIVE_SIG = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const MAX_MANIFEST_BYTES = 256 * 1024; // 256 KB
const MAX_ARCHIVE_ENTRIES = 200_000;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 50 * 1024 * 1024 * 1024; // 50 GB anti Zip-Bomb

function openZipFile(absPath: string): Promise<ZipFile> {
  return new Promise((resolvePromise, rejectPromise) => {
    yauzl.open(absPath, { lazyEntries: true, autoClose: false }, (err, zipFile) => {
      if (err || !zipFile) {
        rejectPromise(err ?? new Error('Gagal membuka berkas ZIP.'));
        return;
      }
      resolvePromise(zipFile);
    });
  });
}

function openEntryReadStream(zipFile: ZipFile, entry: Entry): Promise<Readable> {
  return new Promise((resolvePromise, rejectPromise) => {
    zipFile.openReadStream(entry, (err, stream) => {
      if (err || !stream) {
        rejectPromise(err ?? new Error(`Gagal membaca entri ZIP: ${entry.fileName}`));
        return;
      }
      resolvePromise(stream);
    });
  });
}

async function readStreamToBuffer(stream: Readable, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += buf.byteLength;
    if (total > maxBytes) {
      throw new DomainError(
        ERROR_CODE.ValidationError,
        400,
        'Ukuran metadata manifest.json terlalu besar.',
      );
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function isSymlinkEntry(entry: Entry): boolean {
  // Unix mode berada di 16-bit teratas externalFileAttributes; 0o120000 = S_IFLNK
  const unixMode = (entry.externalFileAttributes >>> 16) & 0o170000;
  return unixMode === 0o120000;
}

function isStorageArchiveEntry(normalized: string): boolean {
  if (!normalized.startsWith('storage/')) return false;
  const rel = normalized.slice('storage/'.length);
  if (!rel || rel === 'backups' || rel.startsWith('backups/')) {
    return false;
  }
  return true;
}

/**
 * Validasi awal 4 byte signature ZIP (PK..) tanpa membaca seluruh berkas ke RAM.
 */
export async function assertZipMagicHeader(absPath: string): Promise<void> {
  const header = await readFileHeaderBytes(absPath, 4);
  if (
    header.byteLength < 4 ||
    (!header.equals(ZIP_LOCAL_HEADER_SIG) && !header.equals(ZIP_EMPTY_ARCHIVE_SIG))
  ) {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      'Berkas bukan arsip ZIP yang valid (signature PK tidak cocok).',
    );
  }
}

/**
 * Inspeksi seluruh entri arsip ZIP secara streaming (membaca Central Directory saja, 0% beban RAM).
 * Memastikan:
 * - Signature ZIP valid
 * - Tidak ada symlink berbahaya
 * - Seluruh entri lolos `assertSafeArchiveEntry` (anti Zip-Slip / traversal / ekstensi berbahaya)
 * - Wajib memiliki tepat 1 `database.sql`
 */
export async function validateBackupZipFileStreaming(
  absZipPath: string,
): Promise<ValidatedBackupArchiveInfo> {
  await assertZipMagicHeader(absZipPath);

  let zipFile: ZipFile;
  try {
    zipFile = await openZipFile(absZipPath);
  } catch {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      'Berkas arsip backup ZIP rusak atau tidak dapat dibaca.',
    );
  }

  let entryCount = 0;
  let storageFileCount = 0;
  let totalUncompressedBytes = 0;
  let databaseSqlCount = 0;
  let hasStorageEntries = false;
  let manifest: Record<string, unknown> | null = null;

  try {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      zipFile.on('error', (err) => rejectPromise(err));
      zipFile.on('end', () => resolvePromise());
      zipFile.on('entry', (entry: Entry) => {
        void (async () => {
          try {
            if (isSymlinkEntry(entry)) {
              throw new DomainError(
                ERROR_CODE.ValidationError,
                400,
                `Entri symlink terlarang terdeteksi di dalam arsip backup: ${entry.fileName}`,
              );
            }

            const normalized = entry.fileName.replace(/\\/g, '/');
            if (normalized.endsWith('/')) {
              zipFile.readEntry();
              return;
            }

            assertSafeArchiveEntry(normalized);
            entryCount += 1;
            if (entryCount > MAX_ARCHIVE_ENTRIES) {
              throw new DomainError(
                ERROR_CODE.ValidationError,
                400,
                `Jumlah berkas di dalam arsip melebihi batas aman (${MAX_ARCHIVE_ENTRIES} entri).`,
              );
            }

            totalUncompressedBytes += Math.max(0, entry.uncompressedSize);
            if (totalUncompressedBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
              throw new DomainError(
                ERROR_CODE.ValidationError,
                400,
                'Ukuran total isi arsip setelah diekstrak melebihi batas aman 50 GB (indikasi Zip-Bomb).',
              );
            }

            if (normalized === 'database.sql') {
              databaseSqlCount += 1;
              if (databaseSqlCount > 1) {
                throw new DomainError(
                  ERROR_CODE.ValidationError,
                  400,
                  'Arsip backup memuat entri database.sql ganda yang tidak valid.',
                );
              }
            } else if (isStorageArchiveEntry(normalized)) {
              hasStorageEntries = true;
              storageFileCount += 1;
            } else if (
              normalized === 'manifest.json' &&
              entry.uncompressedSize <= MAX_MANIFEST_BYTES
            ) {
              try {
                const stream = await openEntryReadStream(zipFile, entry);
                const buf = await readStreamToBuffer(stream, MAX_MANIFEST_BYTES);
                const parsed = JSON.parse(buf.toString('utf8')) as unknown;
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                  manifest = parsed as Record<string, unknown>;
                }
              } catch {
                // Abaikan manifest tidak standar selama database.sql valid
              }
            }

            zipFile.readEntry();
          } catch (err) {
            rejectPromise(err);
          }
        })();
      });

      zipFile.readEntry();
    });
  } catch (err) {
    if (err instanceof DomainError) throw err;
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      'Berkas arsip backup ZIP rusak atau tidak valid.',
    );
  } finally {
    zipFile.close();
  }

  if (databaseSqlCount === 0) {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      'Arsip backup tidak memiliki database.sql yang valid.',
    );
  }

  const manifestMode = manifest?.['mode'];
  const inferredMode: 'db_only' | 'full' =
    manifestMode === 'full' || hasStorageEntries ? 'full' : 'db_only';

  return {
    entryCount,
    storageFileCount,
    totalUncompressedBytes,
    hasDatabaseSql: true,
    hasStorageEntries,
    inferredMode,
    manifest,
  };
}

export interface ForeignKeyEdge {
  readonly childTable: string;
  readonly parentTable: string;
}

/**
 * Mengurutkan daftar tabel secara topologis (tabel parent terlebih dahulu sebelum tabel child)
 * berdasarkan relasi Foreign Key agar restore data berjalan aman tanpa perlu hak superuser
 * (`SET session_replication_role = replica`).
 */
export function sortTablesTopologically(
  tables: readonly string[],
  fkEdges: readonly ForeignKeyEdge[],
): string[] {
  const tableSet = new Set(tables);
  const inDegree = new Map<string, number>();
  const childrenByParent = new Map<string, Set<string>>();

  for (const t of tables) {
    inDegree.set(t, 0);
    childrenByParent.set(t, new Set());
  }

  for (const edge of fkEdges) {
    if (
      edge.childTable === edge.parentTable ||
      !tableSet.has(edge.childTable) ||
      !tableSet.has(edge.parentTable)
    ) {
      continue;
    }
    const children = childrenByParent.get(edge.parentTable);
    if (children && !children.has(edge.childTable)) {
      children.add(edge.childTable);
      inDegree.set(edge.childTable, (inDegree.get(edge.childTable) ?? 0) + 1);
    }
  }

  const queue: string[] = [...tables]
    .filter((t) => (inDegree.get(t) ?? 0) === 0)
    .sort((a, b) => a.localeCompare(b));
  const ordered: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    ordered.push(current);

    const children = [...(childrenByParent.get(current) ?? [])].sort((a, b) => a.localeCompare(b));
    for (const child of children) {
      const nextDeg = (inDegree.get(child) ?? 1) - 1;
      inDegree.set(child, nextDeg);
      if (nextDeg === 0) {
        queue.push(child);
      }
    }
    queue.sort((a, b) => a.localeCompare(b));
  }

  // Pengaman bila ada siklus FK tak terduga: tambahkan sisa tabel secara alfabetis
  if (ordered.length < tables.length) {
    const seen = new Set(ordered);
    for (const t of [...tables].sort((a, b) => a.localeCompare(b))) {
      if (!seen.has(t)) ordered.push(t);
    }
  }

  return ordered;
}

/**
 * Membersihkan perintah khusus superuser (`SET session_replication_role`) dari native SQL data dump
 * dan mengurutkan ulang blok `INSERT INTO "<table>"` mengikuti urutan topologis FK (parent -> child)
 * dengan tetap menjaga nilai string multi-baris secara utuh.
 */
export function sanitizeAndReorderNativeSql(
  rawSql: string,
  orderedTables: readonly string[],
): string {
  const lines = rawSql.replace(/\r\n/g, '\n').split('\n');
  const headerLines: string[] = [];
  const footerLines: string[] = [];
  const insertsByTable = new Map<string, string[]>();
  const encounteredOrder: string[] = [];

  let activeTable: string | null = null;
  let activeBuffer: string[] = [];
  let inFooter = false;

  const flushActiveInsert = () => {
    if (!activeTable || activeBuffer.length === 0) {
      activeTable = null;
      activeBuffer = [];
      return;
    }
    let list = insertsByTable.get(activeTable);
    if (!list) {
      list = [];
      insertsByTable.set(activeTable, list);
      encounteredOrder.push(activeTable);
    }
    list.push(activeBuffer.join('\n'));
    activeTable = null;
    activeBuffer = [];
  };

  for (const line of lines) {
    if (/^\s*SET\s+session_replication_role\s*=/i.test(line)) {
      flushActiveInsert();
      continue;
    }

    const insertMatch = /^INSERT\s+INTO\s+"([^"]+)"\s*\(/i.exec(line);
    if (insertMatch) {
      flushActiveInsert();
      activeTable = insertMatch[1] ?? null;
      activeBuffer = [line];
      continue;
    }

    if (/^\s*SELECT\s+setval\(/i.test(line)) {
      flushActiveInsert();
      inFooter = true;
      footerLines.push(line);
      continue;
    }

    if (activeTable) {
      if (line === '' && activeBuffer[activeBuffer.length - 1]?.trimEnd().endsWith(');')) {
        flushActiveInsert();
        continue;
      }
      activeBuffer.push(line);
      continue;
    }

    if (inFooter) {
      footerLines.push(line);
    } else {
      headerLines.push(line);
    }
  }
  flushActiveInsert();

  const finalTableOrder: string[] = [];
  const placed = new Set<string>();
  for (const t of orderedTables) {
    if (insertsByTable.has(t) && !placed.has(t)) {
      finalTableOrder.push(t);
      placed.add(t);
    }
  }
  for (const t of encounteredOrder) {
    if (!placed.has(t)) {
      finalTableOrder.push(t);
      placed.add(t);
    }
  }

  const sections: string[] = [];
  const trimmedHeader = headerLines.join('\n').trim();
  if (trimmedHeader.length > 0) {
    sections.push(trimmedHeader);
  }
  for (const t of finalTableOrder) {
    const stmts = insertsByTable.get(t);
    if (stmts && stmts.length > 0) {
      sections.push(stmts.join('\n'));
    }
  }
  const trimmedFooter = footerLines.join('\n').trim();
  if (trimmedFooter.length > 0) {
    sections.push(trimmedFooter);
  }

  return `${sections.join('\n\n')}\n`;
}

function createCrossVersionPgDumpSanitizerTransform(): Transform {
  let remainder = '';
  return new Transform({
    transform(chunk, _encoding, callback) {
      const text = remainder + (Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk));
      const parts = text.split('\n');
      remainder = parts.pop() ?? '';
      const filtered = parts.filter(
        (line) =>
          !/^\s*\\(?:restrict|unrestrict)\b/i.test(line) &&
          !/^\s*SET\s+transaction_timeout\s*=/i.test(line) &&
          !/^\s*SET\s+session_replication_role\s*=/i.test(line),
      );
      if (filtered.length > 0) {
        this.push(`${filtered.join('\n')}\n`);
      }
      callback();
    },
    flush(callback) {
      if (
        remainder.length > 0 &&
        !/^\s*\\(?:restrict|unrestrict)\b/i.test(remainder) &&
        !/^\s*SET\s+transaction_timeout\s*=/i.test(remainder) &&
        !/^\s*SET\s+session_replication_role\s*=/i.test(remainder)
      ) {
        this.push(remainder);
      }
      callback();
    },
  });
}

/**
 * Mengekstrak `database.sql` dari arsip ZIP secara streaming ke berkas SQL tujuan di disk.
 * - Jika dump mengandung `CREATE TABLE` (hasil `pg_dump`), otomatis menyisipkan reset schema atomik
 *   serta membersihkan direktif lintas-versi (`\restrict`, `SET transaction_timeout`).
 * - Jika dump berupa native SQL data dump, otomatis membersihkan `SET session_replication_role`
 *   dan mengurutkan ulang blok `INSERT` sesuai urutan topologis FK agar aman untuk non-superuser.
 */
export async function extractBackupDatabaseSqlStreaming(
  absZipPath: string,
  destSqlPath: string,
  options?: { readonly orderedTables?: readonly string[] },
): Promise<{ readonly hasDdlSchema: boolean }> {
  const detectHasDdl = async (): Promise<boolean> => {
    const zipFile = await openZipFile(absZipPath);
    try {
      return await new Promise<boolean>((resolvePromise, rejectPromise) => {
        zipFile.on('error', (err) => rejectPromise(err));
        zipFile.on('end', () => resolvePromise(false));
        zipFile.on('entry', (entry: Entry) => {
          const normalized = entry.fileName.replace(/\\/g, '/');
          if (normalized !== 'database.sql') {
            zipFile.readEntry();
            return;
          }
          void (async () => {
            try {
              const stream = await openEntryReadStream(zipFile, entry);
              let sample = '';
              for await (const chunk of stream) {
                sample += (
                  Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
                ).toString('utf8');
                if (sample.length >= 65_536) {
                  stream.destroy();
                  break;
                }
              }
              resolvePromise(/\bCREATE\s+TABLE\b/i.test(sample));
            } catch (err) {
              rejectPromise(err);
            }
          })();
        });
        zipFile.readEntry();
      });
    } finally {
      zipFile.close();
    }
  };

  const hasDdlSchema = await detectHasDdl();

  const zipFile = await openZipFile(absZipPath);
  try {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      let found = false;
      zipFile.on('error', (err) => rejectPromise(err));
      zipFile.on('end', () => {
        if (!found) {
          rejectPromise(
            new DomainError(
              ERROR_CODE.ValidationError,
              400,
              'Arsip backup tidak memiliki database.sql yang valid.',
            ),
          );
        }
      });
      zipFile.on('entry', (entry: Entry) => {
        const normalized = entry.fileName.replace(/\\/g, '/');
        if (normalized !== 'database.sql') {
          zipFile.readEntry();
          return;
        }
        found = true;
        void (async () => {
          try {
            const readStream = await openEntryReadStream(zipFile, entry);
            const out = openLocalWriteStream(destSqlPath, 'utf8');
            if (hasDdlSchema) {
              out.write('DROP SCHEMA IF EXISTS public CASCADE;\nCREATE SCHEMA public;\n');
              await pipeline(readStream, createCrossVersionPgDumpSanitizerTransform(), out);
            } else {
              await pipeline(readStream, out);
            }
            resolvePromise();
          } catch (err) {
            rejectPromise(err);
          }
        })();
      });
      zipFile.readEntry();
    });
  } finally {
    zipFile.close();
  }

  if (!hasDdlSchema) {
    const rawSql = await fs.readFile(destSqlPath, 'utf8');
    if (
      /SET\s+session_replication_role\s*=/i.test(rawSql) ||
      (options?.orderedTables && options.orderedTables.length > 0)
    ) {
      const sanitized = sanitizeAndReorderNativeSql(rawSql, options?.orderedTables ?? []);
      await fs.writeFile(destSqlPath, sanitized, 'utf8');
    }
  }

  return { hasDdlSchema };
}

/**
 * Mengekstrak entri `storage/*` dari arsip ZIP secara streaming satu per satu ke `storageRootDir`
 * tanpa memuat seluruh arsip ke RAM (menolak ekstraksi ke `backups/`).
 */
export async function extractBackupStorageEntriesStreaming(
  absZipPath: string,
  storageRootDir: string,
  totalStorageFiles: number,
  onProgress?: (extracted: number, total: number) => Promise<void> | void,
): Promise<number> {
  if (totalStorageFiles <= 0) return 0;

  const zipFile = await openZipFile(absZipPath);
  let extracted = 0;

  try {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      zipFile.on('error', (err) => rejectPromise(err));
      zipFile.on('end', () => resolvePromise());
      zipFile.on('entry', (entry: Entry) => {
        void (async () => {
          try {
            const normalized = entry.fileName.replace(/\\/g, '/');
            if (normalized.endsWith('/')) {
              zipFile.readEntry();
              return;
            }

            if (isStorageArchiveEntry(normalized)) {
              assertSafeArchiveEntry(normalized);
              const relPath = normalized.slice('storage/'.length);
              if (relPath) {
                const stream = await openEntryReadStream(zipFile, entry);
                await writeRestoredStorageFileFromStream(storageRootDir, relPath, stream);
                extracted += 1;
                if (onProgress && (extracted % 10 === 0 || extracted === totalStorageFiles)) {
                  await onProgress(extracted, totalStorageFiles);
                }
              }
            }

            zipFile.readEntry();
          } catch (err) {
            rejectPromise(err);
          }
        })();
      });
      zipFile.readEntry();
    });
  } finally {
    zipFile.close();
  }

  return extracted;
}

/**
 * Menormalkan nama berkas backup unggahan eksternal agar selalu aman (`[A-Za-z0-9._-]+.zip`),
 * mempertahankan indikator mode (`-full-` atau `-db_only-`), dan menghindari tabrakan nama.
 */
export function buildSafeUploadedBackupFileName(
  rawFileName: string,
  inferredMode: 'db_only' | 'full',
): string {
  const base = path.basename(rawFileName.replace(/\\/g, '/')).replace(/\.zip$/i, '');
  const sanitized = base
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 80);

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const modeSegment = inferredMode === 'full' ? 'full' : 'db_only';
  const core = sanitized || 'external';
  return `backup-pos-${modeSegment}-upload-${core}-${stamp}.zip`;
}
