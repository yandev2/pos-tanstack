import { randomUUID } from 'node:crypto';
import {
  createProductSchema,
  deleteMediaUrlSchema,
  ERROR_CODE,
  PERMISSION,
  productListQuerySchema,
  updateProductSchema,
} from '@repo/contracts';
import {
  extractManagedMediaKey,
  type MediaCleanupObserver,
  type ProductServiceContract,
} from '@repo/core';
import { detectSafeImageType, type StorageProvider } from '@repo/storage';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { requirePermission, userHasPermission, type ApiEnv } from '../middleware/auth.js';

const uuidParamSchema = z.string().uuid('ID produk tidak valid');
const INVALID_JSON = Symbol('INVALID_JSON');

async function parseJsonBody(c: Context<ApiEnv>): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return INVALID_JSON;
  }
}

export function createProductRoutes(
  productService?: ProductServiceContract,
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
    c.json({ code: ERROR_CODE.InternalError, message: 'Layanan produk belum dikonfigurasi.' }, 500);

  router.post('/upload', requirePermission(PERMISSION.ProductsManage), async (c) => {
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
        { code: ERROR_CODE.ValidationError, message: 'File foto produk wajib dipilih.' },
        400,
      );
    }
    if (uploaded.size <= 0) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'File foto produk tidak boleh kosong.' },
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

    const bytes = new Uint8Array(await uploaded.arrayBuffer());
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

    const key = `products/product-${randomUUID()}.${detected.ext}`;
    const stored = await storageProvider.put({
      key,
      body: bytes,
      contentType: detected.mimeType,
    });
    return c.json(
      {
        key: stored.key,
        url: `/api/public/media/${stored.key}`,
        sizeBytes: stored.sizeBytes,
        contentType: stored.contentType,
      },
      201,
    );
  });

  router.delete('/media', requirePermission(PERMISSION.ProductsManage), async (c) => {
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
      if (key && key.startsWith('products/')) {
        await storageProvider.delete(key);
        return c.json({ ok: true, deleted: true }, 200);
      }
    }
    return c.json({ ok: true, deleted: false }, 200);
  });

  router.get('/alerts/over-age', requirePermission(PERMISSION.ProductsView), async (c) => {
    if (!productService) return notConfigured(c);
    const items = await productService.listOverAgeAlerts();
    return c.json({ items }, 200);
  });

  router.get('/', requirePermission(PERMISSION.ProductsView), async (c) => {
    if (!productService) return notConfigured(c);
    const parsed = productListQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter filter produk tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const includeCost = userHasPermission(c.get('user'), PERMISSION.ProductsViewCost);
    const items = await productService.listProducts(parsed.data, { includeCost });
    return c.json({ items }, 200);
  });

  router.get('/:id', requirePermission(PERMISSION.ProductsView), async (c) => {
    if (!productService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID produk tidak valid.' }, 400);
    }

    const includeCost = userHasPermission(c.get('user'), PERMISSION.ProductsViewCost);
    const item = await productService.getProductWithBatches(idCheck.data, { includeCost });
    return c.json({ item }, 200);
  });

  router.get('/:id/movements', requirePermission(PERMISSION.ProductsView), async (c) => {
    if (!productService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID produk tidak valid.' }, 400);
    }

    const rawLimit = Number(c.req.query('limit') ?? '100');
    const limit = Number.isFinite(rawLimit) ? rawLimit : 100;
    const items = await productService.listStockMovements(idCheck.data, limit);
    return c.json({ items }, 200);
  });

  router.get('/:id/voids', requirePermission(PERMISSION.ProductsView), async (c) => {
    if (!productService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID produk tidak valid.' }, 400);
    }

    const rawLimit = Number(c.req.query('limit') ?? '50');
    const limit = Number.isFinite(rawLimit) ? rawLimit : 50;
    const includeCost =
      userHasPermission(c.get('user'), PERMISSION.ProductsViewCost) ||
      userHasPermission(c.get('user'), PERMISSION.ProfitReportView);
    const result = await productService.listVoidItems(idCheck.data, { includeCost, limit });
    return c.json(result, 200);
  });

  router.post('/', requirePermission(PERMISSION.ProductsManage), async (c) => {
    if (!productService) return notConfigured(c);
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = createProductSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data produk tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const user = c.get('user');
    const item = await productService.createProduct(parsed.data, user?.id ?? null);
    return c.json({ item }, 201);
  });

  router.patch('/:id', requirePermission(PERMISSION.ProductsManage), async (c) => {
    if (!productService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID produk tidak valid.' }, 400);
    }

    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = updateProductSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data pembaruan produk tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const item = await productService.updateProduct(idCheck.data, parsed.data);
    return c.json({ item }, 200);
  });

  return router;
}
