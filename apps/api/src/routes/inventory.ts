import {
  createStockInboundSchema,
  createStockOpnameSchema,
  ERROR_CODE,
  inboundListQuerySchema,
  opnameListQuerySchema,
  PERMISSION,
} from '@repo/contracts';
import type { InboundServiceContract, OpnameServiceContract } from '@repo/core';
import { Hono, type Context } from 'hono';
import { requirePermission, userHasPermission, type ApiEnv } from '../middleware/auth.js';

const INVALID_JSON = Symbol('INVALID_JSON');

async function parseJsonBody(c: Context<ApiEnv>): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return INVALID_JSON;
  }
}

export function createInventoryRoutes(options: {
  readonly inboundService?: InboundServiceContract | undefined;
  readonly opnameService?: OpnameServiceContract | undefined;
}) {
  const { inboundService, opnameService } = options;
  const router = new Hono<ApiEnv>();

  const notConfigured = (c: Context<ApiEnv>) =>
    c.json(
      { code: ERROR_CODE.InternalError, message: 'Layanan inventori belum dikonfigurasi.' },
      500,
    );

  // Barang Masuk (Internal / External + teks pemasok bebas)
  router.get('/inbound', requirePermission(PERMISSION.InboundView), async (c) => {
    if (!inboundService) return notConfigured(c);
    const parsed = inboundListQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter filter barang masuk tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const includeCost = userHasPermission(c.get('user'), PERMISSION.ProductsViewCost);
    const items = await inboundService.listInbound({
      includeCost,
      ...(parsed.data.supplierType ? { supplierType: parsed.data.supplierType } : {}),
      ...(parsed.data.productId ? { productId: parsed.data.productId } : {}),
      ...(parsed.data.startDate ? { startDate: parsed.data.startDate } : {}),
      ...(parsed.data.endDate ? { endDate: parsed.data.endDate } : {}),
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    });
    return c.json({ items }, 200);
  });

  router.post('/inbound', requirePermission(PERMISSION.InboundCreate), async (c) => {
    if (!inboundService) return notConfigured(c);
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = createStockInboundSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data barang masuk tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    const result = await inboundService.createStockInbound(parsed.data, user.id);
    return c.json({ item: result }, 201);
  });

  // Opname Stok
  router.get('/opname', requirePermission(PERMISSION.OpnameView), async (c) => {
    if (!opnameService) return notConfigured(c);
    const parsed = opnameListQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter filter opname stok tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }
    const includeCost = userHasPermission(c.get('user'), PERMISSION.ProductsViewCost);
    const items = await opnameService.listOpnames({
      includeCost,
      ...(parsed.data.reason ? { reason: parsed.data.reason } : {}),
      ...(parsed.data.productId ? { productId: parsed.data.productId } : {}),
      ...(parsed.data.startDate ? { startDate: parsed.data.startDate } : {}),
      ...(parsed.data.endDate ? { endDate: parsed.data.endDate } : {}),
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    });
    return c.json({ items }, 200);
  });

  router.post('/opname', requirePermission(PERMISSION.OpnameCreate), async (c) => {
    if (!opnameService) return notConfigured(c);
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = createStockOpnameSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data opname stok tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    const result = await opnameService.createStockOpname(parsed.data, user.id);
    return c.json({ item: result }, 201);
  });

  return router;
}
