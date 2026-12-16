import { cmsItems, cmsSettings, products, type DbClient } from '@repo/db';
import type { AppLogger } from '@repo/logger';
import { sanitizeStorageKey, type StorageProvider } from '@repo/storage';
import { eq, or } from 'drizzle-orm';

export const PUBLIC_MEDIA_PREFIX = '/api/public/media/';

/**
 * Extracts and validates the storage key for URLs served from our managed media endpoint.
 * Returns null for external URLs, empty values, or unsafe paths.
 */
export function extractManagedMediaKey(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let pathname = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      return null;
    }
  }

  const withoutQuery = pathname.split('?')[0]?.split('#')[0] ?? '';
  if (!withoutQuery.startsWith(PUBLIC_MEDIA_PREFIX)) {
    return null;
  }

  const rawKey = withoutQuery.slice(PUBLIC_MEDIA_PREFIX.length);
  try {
    return sanitizeStorageKey(rawKey);
  } catch {
    return null;
  }
}

export async function isMediaKeyReferencedInDb(db: DbClient, storageKey: string): Promise<boolean> {
  const canonicalUrl = `${PUBLIC_MEDIA_PREFIX}${storageKey}`;

  const [prodRows, itemRows, settingsRows] = await Promise.all([
    db
      .select({ id: products.id })
      .from(products)
      .where(or(eq(products.imageUrl, canonicalUrl), eq(products.secondaryImageUrl, canonicalUrl)))
      .limit(1),
    db
      .select({ id: cmsItems.id })
      .from(cmsItems)
      .where(eq(cmsItems.imageUrl, canonicalUrl))
      .limit(1),
    db
      .select({ id: cmsSettings.id })
      .from(cmsSettings)
      .where(
        or(
          eq(cmsSettings.logoUrl, canonicalUrl),
          eq(cmsSettings.heroImageUrl, canonicalUrl),
          eq(cmsSettings.heroBackgroundImageUrl, canonicalUrl),
          eq(cmsSettings.aboutImageUrl, canonicalUrl),
          eq(cmsSettings.catalogBannerImageUrl, canonicalUrl),
          eq(cmsSettings.sidebarPromoImageUrl, canonicalUrl),
          eq(cmsSettings.bottomCtaImageUrl, canonicalUrl),
        ),
      )
      .limit(1),
  ]);

  return prodRows.length > 0 || itemRows.length > 0 || settingsRows.length > 0;
}

export interface MediaCleanupObserver {
  onUrlsReplaced(
    beforeUrls: readonly (string | null | undefined)[],
    afterUrls: readonly (string | null | undefined)[],
  ): Promise<void>;
  onEntityDeleted(deletedUrls: readonly (string | null | undefined)[]): Promise<void>;
  deleteUnreferencedMediaUrl(
    url: string | null | undefined,
  ): Promise<{ readonly deleted: boolean; readonly key: string | null }>;
}

function collectManagedKeys(urls: readonly (string | null | undefined)[]): Set<string> {
  const keys = new Set<string>();
  for (const url of urls) {
    const key = extractManagedMediaKey(url);
    if (key) keys.add(key);
  }
  return keys;
}

export function createMediaCleanupObserver(params: {
  readonly db: DbClient;
  readonly storageProvider: StorageProvider;
  readonly logger?: AppLogger;
  readonly isKeyReferenced?: (storageKey: string) => Promise<boolean>;
}): MediaCleanupObserver {
  const { db, storageProvider, logger, isKeyReferenced } = params;

  async function deleteKeyIfUnreferenced(key: string): Promise<boolean> {
    try {
      const stillReferenced = isKeyReferenced
        ? await isKeyReferenced(key)
        : await isMediaKeyReferencedInDb(db, key);
      if (stillReferenced) {
        return false;
      }
      await storageProvider.delete(key);
      logger?.info({ storageKey: key }, 'Deleted orphaned uploaded media object');
      return true;
    } catch (err) {
      logger?.warn({ err, storageKey: key }, 'Failed to cleanup orphaned media object');
      return false;
    }
  }

  return {
    async onUrlsReplaced(beforeUrls, afterUrls) {
      const beforeKeys = collectManagedKeys(beforeUrls);
      if (beforeKeys.size === 0) return;
      const afterKeys = collectManagedKeys(afterUrls);

      const candidates = Array.from(beforeKeys).filter((key) => !afterKeys.has(key));
      if (candidates.length === 0) return;

      await Promise.all(candidates.map((key) => deleteKeyIfUnreferenced(key)));
    },

    async onEntityDeleted(deletedUrls) {
      const deletedKeys = collectManagedKeys(deletedUrls);
      if (deletedKeys.size === 0) return;

      await Promise.all(Array.from(deletedKeys).map((key) => deleteKeyIfUnreferenced(key)));
    },

    async deleteUnreferencedMediaUrl(url) {
      const key = extractManagedMediaKey(url);
      if (!key) {
        return { deleted: false, key: null };
      }
      const deleted = await deleteKeyIfUnreferenced(key);
      return { deleted, key };
    },
  };
}
