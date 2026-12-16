import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createLocalStorageProvider,
  detectSafeImageType,
  sanitizeStorageKey,
  type StorageProvider,
  type StoredObjectMeta,
} from './index.js';

describe('@repo/storage', () => {
  it('supports strongly typed StorageProvider implementations', async () => {
    const memory = new Map<string, StoredObjectMeta>();
    const provider: StorageProvider = {
      async put({ key, body, contentType }) {
        const meta: StoredObjectMeta = {
          key,
          contentType,
          sizeBytes: body.byteLength,
        };
        memory.set(key, meta);
        return meta;
      },
      async delete(key) {
        memory.delete(key);
      },
    };

    const meta = await provider.put({
      key: 'products/sawit-1.webp',
      body: new Uint8Array([1, 2, 3]),
      contentType: 'image/webp',
    });

    expect(meta.sizeBytes).toBe(3);
    await provider.delete(meta.key);
    expect(memory.size).toBe(0);
  });

  it('stores, reads, and deletes files safely under local root and blocks traversal', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pos-storage-'));
    try {
      const provider = createLocalStorageProvider(dir);
      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
      expect(detectSafeImageType(pngBytes)?.ext).toBe('png');
      expect(detectSafeImageType(new Uint8Array([0x3c, 0x73, 0x76, 0x67]))).toBeNull();

      await provider.put({
        key: 'cms/banner-test.png',
        body: pngBytes,
        contentType: 'image/png',
      });
      const fetched = await provider.get('cms/banner-test.png');
      expect(fetched?.contentType).toBe('image/png');
      expect(fetched?.sizeBytes).toBe(pngBytes.byteLength);

      expect(() => sanitizeStorageKey('../etc/passwd')).toThrow('INVALID_STORAGE_KEY');
      await provider.delete('cms/banner-test.png');
      expect(await provider.get('cms/banner-test.png')).toBeNull();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
