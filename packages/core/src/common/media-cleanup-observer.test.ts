import type { DbClient } from '@repo/db';
import type { StorageProvider } from '@repo/storage';
import { describe, expect, it, vi } from 'vitest';
import { createMediaCleanupObserver, extractManagedMediaKey } from './media-cleanup-observer.js';

const unusedDb = {} as DbClient;

describe('extractManagedMediaKey', () => {
  it('extracts valid storage keys from relative and absolute managed URLs', () => {
    expect(extractManagedMediaKey('/api/public/media/products/product-123.png')).toBe(
      'products/product-123.png',
    );
    expect(
      extractManagedMediaKey('https://toko.sawit.test/api/public/media/cms/banner-1.webp?v=2'),
    ).toBe('cms/banner-1.webp');
  });

  it('returns null for blank, external, or traversal URLs', () => {
    expect(extractManagedMediaKey(null)).toBeNull();
    expect(extractManagedMediaKey('')).toBeNull();
    expect(extractManagedMediaKey('https://youtube.com/watch?v=123')).toBeNull();
    expect(extractManagedMediaKey('/api/public/media/../../etc/passwd')).toBeNull();
  });
});

describe('createMediaCleanupObserver', () => {
  it('deletes removed or replaced managed keys when not referenced in DB', async () => {
    const deleteSpy = vi.fn().mockResolvedValue(undefined);
    const storageProvider: StorageProvider = {
      put: vi.fn(),
      delete: deleteSpy,
    };
    const observer = createMediaCleanupObserver({
      db: unusedDb,
      storageProvider,
      isKeyReferenced: async () => false,
    });

    // Replaces img-1 with img-3, keeps img-2 even though moved to another slot
    await observer.onUrlsReplaced(
      ['/api/public/media/products/img-1.png', '/api/public/media/products/img-2.png'],
      ['/api/public/media/products/img-2.png', '/api/public/media/products/img-3.png'],
    );

    expect(deleteSpy).toHaveBeenCalledTimes(1);
    expect(deleteSpy).toHaveBeenCalledWith('products/img-1.png');
  });

  it('skips physical deletion when the key is still referenced in DB', async () => {
    const deleteSpy = vi.fn().mockResolvedValue(undefined);
    const storageProvider: StorageProvider = {
      put: vi.fn(),
      delete: deleteSpy,
    };
    const referencedKeys = new Set(['cms/shared-banner.jpg']);
    const observer = createMediaCleanupObserver({
      db: unusedDb,
      storageProvider,
      isKeyReferenced: async (key) => referencedKeys.has(key),
    });

    await observer.onEntityDeleted([
      '/api/public/media/cms/shared-banner.jpg',
      '/api/public/media/cms/unique-card.jpg',
    ]);

    expect(deleteSpy).toHaveBeenCalledTimes(1);
    expect(deleteSpy).toHaveBeenCalledWith('cms/unique-card.jpg');
  });
});
