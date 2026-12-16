import crypto from 'node:crypto';
import { createReadStream, createWriteStream, type ReadStream, type WriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ERROR_CODE } from '@repo/contracts';
import { DomainError } from '../common/errors.js';

const DANGEROUS_EXTENSIONS = new Set([
  '.env',
  '.htaccess',
  '.php',
  '.phtml',
  '.phar',
  '.sh',
  '.bash',
  '.bat',
  '.cmd',
  '.ps1',
  '.exe',
  '.dll',
  '.msi',
  '.js',
  '.mjs',
  '.cjs',
  '.svg',
  '.html',
  '.htm',
  '.xhtml',
]);

/**
 * Proteksi Anti-Zip-Slip & Anti-Dangerous-File untuk arsip backup/restore ZIP.
 */
export function assertSafeArchiveEntry(entryName: string): void {
  if (!entryName || entryName.includes('\0')) {
    throw new DomainError(ERROR_CODE.ValidationError, 400, 'Nama entri arsip tidak valid.');
  }
  if (/^[a-zA-Z]:/.test(entryName) || entryName.startsWith('/') || entryName.startsWith('\\')) {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      `Path absolut terdeteksi di arsip: ${entryName}`,
    );
  }

  const normalized = entryName.replace(/\\/g, '/');
  if (normalized.split('/').some((seg) => seg === '..')) {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      `Zip-Slip path traversal terdeteksi: ${entryName}`,
    );
  }

  const baseName = path.posix.basename(normalized).toLowerCase();
  if (baseName === '.env' || baseName === '.htaccess' || baseName.startsWith('.env.')) {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      `Berkas konfigurasi terlarang di arsip: ${entryName}`,
    );
  }

  const parts = baseName.split('.');
  if (parts.length > 1) {
    for (let i = 1; i < parts.length; i++) {
      const ext = `.${parts[i]}`;
      if (DANGEROUS_EXTENSIONS.has(ext)) {
        throw new DomainError(
          ERROR_CODE.ValidationError,
          400,
          `Ekstensi berbahaya terdeteksi di arsip: ${entryName}`,
        );
      }
    }
  }
}

export function resolveBackupFilePath(backupsDir: string, fileName: string): string {
  assertSafeArchiveEntry(fileName);
  if (
    fileName.includes('/') ||
    fileName.includes('\\') ||
    !fileName.toLowerCase().endsWith('.zip')
  ) {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      'Nama berkas backup tidak valid (wajib .zip tanpa path).',
    );
  }
  const root = path.resolve(backupsDir);
  const full = path.resolve(root, fileName);
  if (!full.startsWith(`${root}${path.sep}`)) {
    throw new DomainError(ERROR_CODE.ValidationError, 400, 'Path berkas backup tidak valid.');
  }
  return full;
}

export function resolveRestoredStoragePath(storageRootDir: string, relPath: string): string {
  assertSafeArchiveEntry(relPath);
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized === 'backups' || normalized.startsWith('backups/')) {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      `Entri storage terlarang di arsip backup: ${relPath}`,
    );
  }
  const root = path.resolve(storageRootDir);
  const full = path.resolve(root, normalized);
  if (!full.startsWith(`${root}${path.sep}`)) {
    throw new DomainError(ERROR_CODE.ValidationError, 400, 'Path ekstraksi storage tidak valid.');
  }
  return full;
}

export async function listBackupZipFiles(
  backupsDir: string,
): Promise<Array<{ name: string; sizeBytes: number; mtimeMs: number; mtimeIso: string }>> {
  const root = path.resolve(backupsDir);
  await fs.mkdir(root, { recursive: true });
  let entries: string[];
  try {
    entries = await fs.readdir(root);
  } catch {
    return [];
  }

  const results: Array<{ name: string; sizeBytes: number; mtimeMs: number; mtimeIso: string }> = [];
  for (const name of entries) {
    if (!name.toLowerCase().endsWith('.zip')) continue;
    const full = path.join(root, name);
    try {
      const st = await fs.stat(full);
      if (!st.isFile()) continue;
      results.push({
        name,
        sizeBytes: st.size,
        mtimeMs: st.mtimeMs,
        mtimeIso: st.mtime.toISOString(),
      });
    } catch {
      // Abaikan entri yang terhapus paralel
    }
  }
  return results;
}

export async function pruneBackupZipFiles(
  backupsDir: string,
  options: { readonly cutoffMs: number; readonly keepFileName?: string },
): Promise<number> {
  const files = await listBackupZipFiles(backupsDir);
  let pruned = 0;
  for (const f of files) {
    if (options.keepFileName && f.name === options.keepFileName) continue;
    if (f.mtimeMs < options.cutoffMs) {
      await deleteBackupFile(backupsDir, f.name).catch(() => undefined);
      pruned += 1;
    }
  }
  return pruned;
}

export async function statBackupFile(
  backupsDir: string,
  fileName: string,
): Promise<{ sizeBytes: number; mtimeMs: number; mtimeIso: string; absPath: string }> {
  const absPath = resolveBackupFilePath(backupsDir, fileName);
  const st = await fs.stat(absPath);
  return {
    sizeBytes: st.size,
    mtimeMs: st.mtimeMs,
    mtimeIso: st.mtime.toISOString(),
    absPath,
  };
}

export function openBackupReadStream(
  backupsDir: string,
  fileName: string,
  options?: { start?: number; end?: number },
): ReadStream {
  const absPath = resolveBackupFilePath(backupsDir, fileName);
  return createReadStream(absPath, options);
}

export async function deleteBackupFile(backupsDir: string, fileName: string): Promise<void> {
  const absPath = resolveBackupFilePath(backupsDir, fileName);
  await fs.rm(absPath, { force: true });
}

export async function moveFileToBackupsDir(
  sourceAbsPath: string,
  backupsDir: string,
  fileName: string,
): Promise<{ sizeBytes: number; absPath: string }> {
  const absPath = resolveBackupFilePath(backupsDir, fileName);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  try {
    await fs.rename(sourceAbsPath, absPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EXDEV') {
      await fs.copyFile(sourceAbsPath, absPath);
      await fs.rm(sourceAbsPath, { force: true }).catch(() => undefined);
    } else {
      throw err;
    }
  }
  const st = await fs.stat(absPath);
  return { sizeBytes: st.size, absPath };
}

export async function writeRestoredStorageFileFromStream(
  storageRootDir: string,
  relPath: string,
  source: Readable,
): Promise<{ sizeBytes: number; absPath: string }> {
  const absPath = resolveRestoredStoragePath(storageRootDir, relPath);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  const tempPath = `${absPath}.part-${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  try {
    await pipeline(source, createWriteStream(tempPath));
    await fs.rename(tempPath, absPath);
    const st = await fs.stat(absPath);
    return { sizeBytes: st.size, absPath };
  } catch (err) {
    await fs.rm(tempPath, { force: true }).catch(() => undefined);
    throw err;
  }
}

export async function getBackupDiskCapacity(backupsDir: string): Promise<{
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usedPct: number;
}> {
  const root = path.resolve(backupsDir);
  await fs.mkdir(root, { recursive: true });
  try {
    const info = await fs.statfs(root);
    const totalBytes = Number(info.blocks) * Number(info.bsize);
    const freeBytes = Number(info.bavail) * Number(info.bsize);
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    const usedPct = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0;
    return { totalBytes, freeBytes, usedBytes, usedPct };
  } catch {
    return { totalBytes: 0, freeBytes: 0, usedBytes: 0, usedPct: 0 };
  }
}

export async function withTempWorkspace<T>(
  prefix: string,
  fn: (ws: { readonly dir: string }) => Promise<T>,
): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  try {
    return await fn({ dir });
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function readFileHeaderBytes(absPath: string, length: number): Promise<Buffer> {
  const fh = await fs.open(absPath, 'r');
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await fh.read(buf, 0, length, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

export function openLocalWriteStream(absPath: string, encoding?: BufferEncoding): WriteStream {
  return createWriteStream(absPath, encoding ? { encoding } : undefined);
}

export async function readLocalUtf8File(absPath: string): Promise<string> {
  return fs.readFile(absPath, 'utf8');
}

export async function computeFileSha256Streaming(absPath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  await new Promise<void>((resolvePromise, rejectPromise) => {
    const stream = createReadStream(absPath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', rejectPromise);
    stream.on('end', resolvePromise);
  });
  return hash.digest('hex');
}

export async function ensureBackupUploadStagingRoot(backupsDir: string): Promise<string> {
  const root = path.join(path.resolve(backupsDir), '.uploads');
  await fs.mkdir(root, { recursive: true });
  return root;
}

export async function cleanupStaleBackupUploadDirs(
  backupsDir: string,
  maxAgeMs = 6 * 60 * 60 * 1000,
): Promise<number> {
  const root = path.join(path.resolve(backupsDir), '.uploads');
  let entries: string[];
  try {
    entries = await fs.readdir(root);
  } catch {
    return 0;
  }
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  for (const name of entries) {
    const dirPath = path.join(root, name);
    try {
      const st = await fs.stat(dirPath);
      if (st.mtimeMs < cutoff) {
        await fs.rm(dirPath, { recursive: true, force: true });
        removed += 1;
      }
    } catch {
      // Abaikan entri yang terhapus paralel
    }
  }
  return removed;
}

export async function createBackupUploadSessionFiles(
  backupsDir: string,
  uploadId: string,
  metaJson: string,
): Promise<string> {
  const root = await ensureBackupUploadStagingRoot(backupsDir);
  const sessionDir = path.join(root, uploadId);
  await fs.mkdir(path.join(sessionDir, 'received'), { recursive: true });
  await fs.writeFile(path.join(sessionDir, 'meta.json'), metaJson, 'utf8');
  const partHandle = await fs.open(path.join(sessionDir, 'archive.part'), 'w');
  await partHandle.close();
  return sessionDir;
}

export async function readBackupUploadSessionMetaJson(
  backupsDir: string,
  uploadId: string,
): Promise<{ sessionDir: string; partPath: string; rawMeta: string } | null> {
  const root = await ensureBackupUploadStagingRoot(backupsDir);
  const sessionDir = path.join(root, uploadId);
  const partPath = path.join(sessionDir, 'archive.part');
  try {
    const rawMeta = await fs.readFile(path.join(sessionDir, 'meta.json'), 'utf8');
    return { sessionDir, partPath, rawMeta };
  } catch {
    return null;
  }
}

export async function writeBackupUploadChunkAtOffset(
  sessionDir: string,
  chunkIndex: number,
  offset: number,
  chunkBuffer: Buffer,
): Promise<void> {
  const partPath = path.join(sessionDir, 'archive.part');
  const fh = await fs.open(partPath, 'r+');
  try {
    await fh.write(chunkBuffer, 0, chunkBuffer.byteLength, offset);
  } finally {
    await fh.close();
  }
  await fs.writeFile(path.join(sessionDir, 'received', String(chunkIndex)), '1', 'utf8');
}

export async function inspectBackupUploadSessionState(sessionDir: string): Promise<{
  receivedChunkNames: string[];
  partSizeBytes: number;
  partPath: string;
}> {
  const partPath = path.join(sessionDir, 'archive.part');
  const [receivedChunkNames, st] = await Promise.all([
    fs.readdir(path.join(sessionDir, 'received')),
    fs.stat(partPath),
  ]);
  return {
    receivedChunkNames,
    partSizeBytes: st.size,
    partPath,
  };
}

export async function removeBackupUploadSessionDir(sessionDir: string): Promise<void> {
  await fs.rm(sessionDir, { recursive: true, force: true }).catch(() => undefined);
}
