import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, posix, resolve, sep } from 'node:path';

export interface StoredObjectMeta {
  readonly key: string;
  readonly contentType: string;
  readonly sizeBytes: number;
}

export interface StoredObjectData extends StoredObjectMeta {
  readonly body: Uint8Array;
}

export interface StorageProvider {
  put(params: {
    readonly key: string;
    readonly body: Uint8Array;
    readonly contentType: string;
  }): Promise<StoredObjectMeta>;
  get?(key: string): Promise<StoredObjectData | null>;
  delete(key: string): Promise<void>;
}

const SAFE_KEY_REGEX = /^[a-zA-Z0-9._/-]+$/;

export function sanitizeStorageKey(rawKey: string): string {
  const normalized = posix.normalize(rawKey.trim().replace(/\\/g, '/')).replace(/^\/+/, '');
  if (
    !normalized ||
    normalized === '.' ||
    normalized.includes('..') ||
    normalized.includes('\0') ||
    !SAFE_KEY_REGEX.test(normalized)
  ) {
    throw new Error('INVALID_STORAGE_KEY');
  }
  return normalized;
}

const EXT_CONTENT_TYPE_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function inferContentTypeFromKey(key: string): string {
  const ext = key.split('.').pop()?.toLowerCase() ?? '';
  return EXT_CONTENT_TYPE_MAP[ext] ?? 'application/octet-stream';
}

export interface DetectedImageType {
  readonly mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly ext: 'jpg' | 'png' | 'webp';
}

/**
 * Validates raster image magic bytes strictly (JPEG, PNG, WebP) to prevent
 * MIME spoofing and active script uploads such as SVG/HTML.
 */
export function detectSafeImageType(bytes: Uint8Array): DetectedImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  return null;
}

export function createLocalStorageProvider(rootDir: string): Required<StorageProvider> {
  const resolvedRoot = resolve(rootDir);

  function resolveSafePath(rawKey: string): { readonly key: string; readonly fullPath: string } {
    const key = sanitizeStorageKey(rawKey);
    const fullPath = resolve(resolvedRoot, key);
    if (fullPath !== resolvedRoot && !fullPath.startsWith(`${resolvedRoot}${sep}`)) {
      throw new Error('INVALID_STORAGE_KEY');
    }
    return { key, fullPath };
  }

  return {
    async put({ key: rawKey, body, contentType }) {
      const { key, fullPath } = resolveSafePath(rawKey);
      await mkdir(dirname(fullPath), { recursive: true });
      await writeFile(fullPath, body);
      return {
        key,
        contentType,
        sizeBytes: body.byteLength,
      };
    },

    async get(rawKey) {
      const { key, fullPath } = resolveSafePath(rawKey);
      try {
        const buffer = await readFile(fullPath);
        const body = new Uint8Array(buffer);
        return {
          key,
          body,
          contentType: inferContentTypeFromKey(key),
          sizeBytes: body.byteLength,
        };
      } catch (err) {
        const nodeErr = err as NodeJS.ErrnoException;
        if (nodeErr?.code === 'ENOENT') {
          return null;
        }
        throw err;
      }
    },

    async delete(rawKey) {
      const { fullPath } = resolveSafePath(rawKey);
      await rm(fullPath, { force: true });
    },
  };
}
