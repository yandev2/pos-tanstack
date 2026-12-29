import {
  createPosSaleSchema,
  ERROR_CODE,
  extendReviewTokenSchema,
  PERMISSION,
  saleListQuerySchema,
  voidListQuerySchema,
  voidSaleSchema,
} from '@repo/contracts';
import type { SalesServiceContract } from '@repo/core';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  requireAnyPermission,
  requirePermission,
  userHasPermission,
  type ApiEnv,
} from '../middleware/auth.js';

const uuidParamSchema = z.string().uuid('ID nota tidak valid');
const INVALID_JSON = Symbol('INVALID_JSON');

async function parseJsonBody(c: Context<ApiEnv>): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return INVALID_JSON;
  }
}

export function createSalesRoutes(salesService?: SalesServiceContract) {
  const router = new Hono<ApiEnv>();

  const notConfigured = (c: Context<ApiEnv>) =>
    c.json(
      { code: ERROR_CODE.InternalError, message: 'Layanan penjualan belum dikonfigurasi.' },
      500,
    );

  router.get('/', requirePermission(PERMISSION.SalesView), async (c) => {
    if (!salesService) return notConfigured(c);
    const parsed = saleListQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter filter penjualan tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const includeProfit = userHasPermission(c.get('user'), PERMISSION.ProfitReportView);
    const items = await salesService.listSales(parsed.data, { includeProfit });
    return c.json({ items }, 200);
  });

  router.get('/voids', requirePermission(PERMISSION.SalesView), async (c) => {
    if (!salesService) return notConfigured(c);
    const parsed = voidListQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter filter riwayat void tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const user = c.get('user');
    const includeProfit =
      userHasPermission(user, PERMISSION.ProfitReportView) ||
      userHasPermission(user, PERMISSION.ProductsViewCost);
    const result = await salesService.listSaleVoidItems(parsed.data, { includeProfit });
    return c.json(result, 200);
  });

  router.get('/:id', requirePermission(PERMISSION.SalesView), async (c) => {
    if (!salesService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID nota tidak valid.' }, 400);
    }

    const includeProfit = userHasPermission(c.get('user'), PERMISSION.ProfitReportView);
    const item = await salesService.getSaleDetail(idCheck.data, { includeProfit });
    return c.json({ item }, 200);
  });

  router.post('/', requirePermission(PERMISSION.PosCreateSale), async (c) => {
    if (!salesService) return notConfigured(c);
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = createPosSaleSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data transaksi POS tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    const includeProfit = userHasPermission(user, PERMISSION.ProfitReportView);
    const result = await salesService.createSale(parsed.data, user.id, { includeProfit });
    return c.json({ item: result }, 201);
  });

  router.post('/:id/void', requirePermission(PERMISSION.SalesVoid), async (c) => {
    if (!salesService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID nota tidak valid.' }, 400);
    }

    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = voidSaleSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data pembatalan nota tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    const includeProfit = userHasPermission(user, PERMISSION.ProfitReportView);
    const result = await salesService.voidSale(idCheck.data, parsed.data, user.id, {
      includeProfit,
    });
    return c.json({ item: result }, 200);
  });

  router.post(
    '/:id/review-token/extend',
    requireAnyPermission([PERMISSION.SalesView, PERMISSION.CmsManage]),
    async (c) => {
      if (!salesService) return notConfigured(c);
      const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
      if (!idCheck.success) {
        return c.json({ code: ERROR_CODE.ValidationError, message: 'ID nota tidak valid.' }, 400);
      }

      const raw = await parseJsonBody(c);
      if (raw === INVALID_JSON) {
        return c.json(
          { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
          400,
        );
      }

      const parsed = extendReviewTokenSchema.safeParse(raw);
      if (!parsed.success) {
        return c.json(
          {
            code: ERROR_CODE.ValidationError,
            message: 'Parameter perpanjangan tautan ulasan tidak valid.',
            details: parsed.error.flatten().fieldErrors,
          },
          400,
        );
      }

      const user = c.get('user');
      if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

      const item = await salesService.extendReviewToken(idCheck.data, parsed.data, user.id);
      return c.json({ item }, 200);
    },
  );

  return router;
}
