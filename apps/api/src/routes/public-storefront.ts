import { createHash } from 'node:crypto';
import {
  ERROR_CODE,
  publicProductListQuerySchema,
  submitTokenReviewsSchema,
} from '@repo/contracts';
import type { StorefrontServiceContract } from '@repo/core';
import { sanitizeStorageKey, type StorageProvider } from '@repo/storage';
import { Hono, type Context } from 'hono';
import type { ApiEnv } from '../middleware/auth.js';

interface CachedMediaEntry {
  readonly body: Uint8Array;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly etag: string;
  readonly expiresAt: number;
}

const MAX_MEDIA_CACHE_BYTES = 32 * 1024 * 1024;
const MAX_MEDIA_ENTRY_BYTES = 5 * 1024 * 1024;
const MEDIA_CACHE_TTL_MS = 10 * 60 * 1000;
const PUBLIC_API_CACHE_CONTROL = 'public, max-age=15, stale-while-revalidate=60';
const PUBLIC_MEDIA_CACHE_CONTROL = 'public, max-age=31536000, immutable';

function computeEtag(body: Uint8Array): string {
  const hash = createHash('sha256').update(body).digest('base64url').slice(0, 22);
  return `"${hash}"`;
}

function matchesIfNoneMatch(headerVal: string | undefined, etag: string): boolean {
  if (!headerVal) return false;
  return headerVal
    .split(',')
    .map((part) => part.trim())
    .some((tag) => tag === '*' || tag === etag || tag === `W/${etag}`);
}

export function createPublicStorefrontRoutes(
  storefrontService?: StorefrontServiceContract,
  storageProvider?: StorageProvider,
) {
  const router = new Hono<ApiEnv>();
  const mediaCache = new Map<string, CachedMediaEntry>();
  let mediaCacheTotalBytes = 0;

  function pruneMediaCache(requiredBytes: number): void {
    const now = Date.now();
    for (const [k, entry] of mediaCache.entries()) {
      if (now > entry.expiresAt) {
        mediaCacheTotalBytes -= entry.sizeBytes;
        mediaCache.delete(k);
      }
    }
    while (mediaCacheTotalBytes + requiredBytes > MAX_MEDIA_CACHE_BYTES && mediaCache.size > 0) {
      const oldestKey = mediaCache.keys().next().value;
      if (oldestKey === undefined) break;
      const entry = mediaCache.get(oldestKey);
      if (entry) mediaCacheTotalBytes -= entry.sizeBytes;
      mediaCache.delete(oldestKey);
    }
  }

  const notConfigured = (c: Context<ApiEnv>) =>
    c.json(
      { code: ERROR_CODE.InternalError, message: 'Layanan etalase belum dikonfigurasi.' },
      500,
    );

  router.get('/layout', async (c) => {
    if (!storefrontService) return notConfigured(c);
    const data = await storefrontService.getPublicLayout();
    c.header('Cache-Control', PUBLIC_API_CACHE_CONTROL);
    return c.json(data, 200);
  });

  router.get('/home', async (c) => {
    if (!storefrontService) return notConfigured(c);
    const data = await storefrontService.getPublicHome();
    c.header('Cache-Control', PUBLIC_API_CACHE_CONTROL);
    return c.json(data, 200);
  });

  router.get('/pages/:slug', async (c) => {
    if (!storefrontService) return notConfigured(c);
    const slug = c.req.param('slug').trim();
    const item = await storefrontService.getPublicPageBySlug(slug);
    c.header('Cache-Control', PUBLIC_API_CACHE_CONTROL);
    return c.json({ item }, 200);
  });

  router.get('/products', async (c) => {
    if (!storefrontService) return notConfigured(c);
    const parsed = publicProductListQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter filter katalog tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const items = await storefrontService.listPublicProducts(parsed.data);
    c.header('Cache-Control', PUBLIC_API_CACHE_CONTROL);
    return c.json({ items }, 200);
  });

  router.get('/products/:slug', async (c) => {
    if (!storefrontService) return notConfigured(c);
    const slug = c.req.param('slug').trim();
    const item = await storefrontService.getPublicProductBySlug(slug);
    c.header('Cache-Control', PUBLIC_API_CACHE_CONTROL);
    return c.json({ item }, 200);
  });

  router.get('/reviews/:token', async (c) => {
    if (!storefrontService) return notConfigured(c);
    const token = c.req.param('token').trim();
    const item = await storefrontService.getReviewFormByToken(token);
    c.header('Cache-Control', 'no-store');
    return c.json({ item }, 200);
  });

  router.post('/reviews/:token', async (c) => {
    if (!storefrontService) return notConfigured(c);
    const token = c.req.param('token').trim();
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = submitTokenReviewsSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data ulasan produk tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const result = await storefrontService.submitReviewsByToken(token, parsed.data);
    return c.json(result, 201);
  });

  router.get('/media/*', async (c) => {
    if (!storageProvider?.get) {
      return c.json({ code: ERROR_CODE.NotFound, message: 'Media tidak ditemukan.' }, 404);
    }
    const prefix = '/api/public/media/';
    const rawKey = c.req.path.startsWith(prefix) ? c.req.path.slice(prefix.length) : '';
    let safeKey: string;
    try {
      safeKey = sanitizeStorageKey(rawKey);
    } catch {
      return c.json({ code: ERROR_CODE.NotFound, message: 'Media tidak ditemukan.' }, 404);
    }

    const now = Date.now();
    let entry = mediaCache.get(safeKey);
    if (entry && now > entry.expiresAt) {
      mediaCacheTotalBytes -= entry.sizeBytes;
      mediaCache.delete(safeKey);
      entry = undefined;
    }

    if (entry) {
      // Refresh LRU insertion order
      mediaCache.delete(safeKey);
      mediaCache.set(safeKey, entry);
    } else {
      const obj = await storageProvider.get(safeKey);
      if (!obj) {
        return c.json({ code: ERROR_CODE.NotFound, message: 'Media tidak ditemukan.' }, 404);
      }

      const freshEntry: CachedMediaEntry = {
        body: obj.body,
        contentType: obj.contentType,
        sizeBytes: obj.sizeBytes,
        etag: computeEtag(obj.body),
        expiresAt: now + MEDIA_CACHE_TTL_MS,
      };

      if (freshEntry.sizeBytes <= MAX_MEDIA_ENTRY_BYTES) {
        pruneMediaCache(freshEntry.sizeBytes);
        mediaCache.set(safeKey, freshEntry);
        mediaCacheTotalBytes += freshEntry.sizeBytes;
      }
      entry = freshEntry;
    }

    if (matchesIfNoneMatch(c.req.header('if-none-match'), entry.etag)) {
      return new Response(null, {
        status: 304,
        headers: {
          etag: entry.etag,
          'cache-control': PUBLIC_MEDIA_CACHE_CONTROL,
          'x-content-type-options': 'nosniff',
        },
      });
    }

    return new Response(new Uint8Array(entry.body), {
      status: 200,
      headers: {
        'content-type': entry.contentType,
        'content-length': String(entry.sizeBytes),
        etag: entry.etag,
        'cache-control': PUBLIC_MEDIA_CACHE_CONTROL,
        'x-content-type-options': 'nosniff',
      },
    });
  });

  return router;
}
