import { randomUUID } from 'node:crypto';
import {
  adminReviewListQuerySchema,
  createAdminProductReviewSchema,
  createCmsItemSchema,
  createCmsMenuSchema,
  createCmsPageSchema,
  deleteMediaUrlSchema,
  ERROR_CODE,
  moderateProductReviewSchema,
  PERMISSION,
  setReviewHomeFeaturedSchema,
  updateCmsItemSchema,
  updateCmsMenuSchema,
  updateCmsPageSchema,
  updateCmsSettingsSchema,
} from '@repo/contracts';
import {
  extractManagedMediaKey,
  type MediaCleanupObserver,
  type StorefrontServiceContract,
} from '@repo/core';
import { detectSafeImageType, type StorageProvider } from '@repo/storage';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { requirePermission, type ApiEnv } from '../middleware/auth.js';

const uuidParamSchema = z.string().uuid('ID item CMS tidak valid');
const INVALID_JSON = Symbol('INVALID_JSON');

async function parseJsonBody(c: Context<ApiEnv>): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return INVALID_JSON;
  }
}

export function createCmsRoutes(
  storefrontService?: StorefrontServiceContract,
  options?: {
    readonly storageProvider?: StorageProvider;
    readonly mediaObserver?: MediaCleanupObserver;
    readonly maxUploadBytes?: number;
  },
) {
  const storageProvider = options?.storageProvider;
  const mediaObserver = options?.mediaObserver;
  const maxUploadBytes = options?.maxUploadBytes ?? 5 * 1024 * 1024;
  const router = new Hono<ApiEnv>();

  const notConfigured = (c: Context<ApiEnv>) =>
    c.json({ code: ERROR_CODE.InternalError, message: 'Layanan CMS belum dikonfigurasi.' }, 500);

  async function handleImageUpload(c: Context<ApiEnv>, defaultFolder = 'banner') {
    if (!storageProvider) {
      return c.json(
        { code: ERROR_CODE.InternalError, message: 'Penyimpanan file belum dikonfigurasi.' },
        500,
      );
    }

    const body = await c.req.parseBody();
    const rawFile = body['file'];
    const uploaded = Array.isArray(rawFile) ? rawFile[0] : rawFile;
    if (!(uploaded instanceof Blob)) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'File gambar wajib dipilih.' },
        400,
      );
    }

    if (uploaded.size <= 0) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'File gambar tidak boleh kosong.' },
        400,
      );
    }

    if (uploaded.size > maxUploadBytes) {
      const maxMb = (maxUploadBytes / (1024 * 1024)).toFixed(0);
      const actualMb = (uploaded.size / (1024 * 1024)).toFixed(1);
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: `Ukuran file (${actualMb} MB) terlalu besar. Maksimal ${maxMb} MB.`,
        },
        400,
      );
    }

    const buffer = await uploaded.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const detected = detectSafeImageType(bytes);
    if (!detected) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Format gambar tidak didukung. Gunakan PNG, JPG/JPEG, atau WebP.',
        },
        400,
      );
    }

    const rawFolder = typeof body['folder'] === 'string' ? body['folder'] : defaultFolder;
    const safeFolder =
      rawFolder
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '')
        .slice(0, 32) || defaultFolder;

    const key = `cms/${safeFolder}-${randomUUID()}.${detected.ext}`;
    const meta = await storageProvider.put({
      key,
      body: bytes,
      contentType: detected.mimeType,
    });

    return c.json(
      {
        url: `/api/public/media/${meta.key}`,
        meta,
      },
      201,
    );
  }

  router.get('/settings', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const item = await storefrontService.getCmsSettings();
    return c.json({ item }, 200);
  });

  router.put('/settings', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = updateCmsSettingsSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data pengaturan CMS tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    const item = await storefrontService.updateCmsSettings(parsed.data, user.id);
    return c.json({ item }, 200);
  });

  router.post('/banner', requirePermission(PERMISSION.CmsManage), (c) =>
    handleImageUpload(c, 'banner'),
  );
  router.post('/upload', requirePermission(PERMISSION.CmsManage), (c) =>
    handleImageUpload(c, 'media'),
  );

  router.delete('/media', requirePermission(PERMISSION.CmsManage), async (c) => {
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = deleteMediaUrlSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'URL media tidak valid.' }, 400);
    }

    if (mediaObserver) {
      const result = await mediaObserver.deleteUnreferencedMediaUrl(parsed.data.url);
      return c.json({ ok: true, deleted: result.deleted }, 200);
    }

    if (storageProvider) {
      const key = extractManagedMediaKey(parsed.data.url);
      if (key && key.startsWith('cms/')) {
        await storageProvider.delete(key);
        return c.json({ ok: true, deleted: true }, 200);
      }
    }
    return c.json({ ok: true, deleted: false }, 200);
  });

  // CMS Modular Items (PILLAR, ADVANTAGE, TESTIMONIAL, FAQ)
  router.get('/items', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const items = await storefrontService.listCmsItems();
    return c.json({ items }, 200);
  });

  router.post('/items', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = createCmsItemSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data item CMS tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const item = await storefrontService.createCmsItem(parsed.data);
    return c.json({ item }, 201);
  });

  router.patch('/items/:id', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID item CMS tidak valid.' }, 400);
    }
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = updateCmsItemSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data pembaruan item CMS tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const item = await storefrontService.updateCmsItem(idCheck.data, parsed.data);
    return c.json({ item }, 200);
  });

  router.delete('/items/:id', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID item CMS tidak valid.' }, 400);
    }
    await storefrontService.deleteCmsItem(idCheck.data);
    return c.json({ ok: true }, 200);
  });

  // CMS Navigation Menus (HEADER, FOOTER_MENU, FOOTER_INFO)
  router.get('/menus', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const items = await storefrontService.listCmsMenus();
    return c.json({ items }, 200);
  });

  router.post('/menus', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = createCmsMenuSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data menu navigasi tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const item = await storefrontService.createCmsMenu(parsed.data);
    return c.json({ item }, 201);
  });

  router.patch('/menus/:id', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID menu tidak valid.' }, 400);
    }
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = updateCmsMenuSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data pembaruan menu tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const item = await storefrontService.updateCmsMenu(idCheck.data, parsed.data);
    return c.json({ item }, 200);
  });

  router.delete('/menus/:id', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID menu tidak valid.' }, 400);
    }
    await storefrontService.deleteCmsMenu(idCheck.data);
    return c.json({ ok: true }, 200);
  });

  // CMS Static Info Pages (/informasi/:slug)
  router.get('/pages', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const items = await storefrontService.listCmsPages();
    return c.json({ items }, 200);
  });

  router.post('/pages', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = createCmsPageSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data halaman informasi tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);
    const item = await storefrontService.createCmsPage(parsed.data, user.id);
    return c.json({ item }, 201);
  });

  router.patch('/pages/:id', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID halaman tidak valid.' }, 400);
    }
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = updateCmsPageSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data pembaruan halaman tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);
    const item = await storefrontService.updateCmsPage(idCheck.data, parsed.data, user.id);
    return c.json({ item }, 200);
  });

  router.delete('/pages/:id', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID halaman tidak valid.' }, 400);
    }
    await storefrontService.deleteCmsPage(idCheck.data);
    return c.json({ ok: true }, 200);
  });

  // ── Moderasi Ulasan Produk ───────────────────────────────────────────────
  router.get('/reviews/pending-count', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const pendingCount = await storefrontService.getPendingReviewsCount();
    return c.json({ pendingCount }, 200);
  });

  router.get('/reviews', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const parsed = adminReviewListQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter filter ulasan tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const items = await storefrontService.listAdminReviews(parsed.data);
    return c.json({ items }, 200);
  });

  router.post('/reviews', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = createAdminProductReviewSchema.safeParse(raw);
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
    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);
    const item = await storefrontService.createAdminReview(parsed.data, user.id);
    return c.json({ item }, 201);
  });

  router.patch('/reviews/:id/moderate', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID ulasan tidak valid.' }, 400);
    }
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = moderateProductReviewSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Status moderasi ulasan tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);
    const item = await storefrontService.moderateReview(idCheck.data, parsed.data, user.id);
    return c.json({ item }, 200);
  });

  router.patch('/reviews/:id/home-featured', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID ulasan tidak valid.' }, 400);
    }
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = setReviewHomeFeaturedSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data status tampilan beranda tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);
    const item = await storefrontService.setReviewHomeFeatured(idCheck.data, parsed.data, user.id);
    return c.json({ item }, 200);
  });

  router.delete('/reviews/:id', requirePermission(PERMISSION.CmsManage), async (c) => {
    if (!storefrontService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID ulasan tidak valid.' }, 400);
    }
    await storefrontService.deleteReview(idCheck.data);
    return c.json({ ok: true }, 200);
  });

  return router;
}
