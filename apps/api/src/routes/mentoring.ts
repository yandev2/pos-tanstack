import {
  ERROR_CODE,
  mentoringListQuerySchema,
  PERMISSION,
  updateMentoringRecordSchema,
} from '@repo/contracts';
import type { MentoringServiceContract } from '@repo/core';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { requirePermission, type ApiEnv } from '../middleware/auth.js';

const uuidParamSchema = z.string().uuid('ID pendampingan tidak valid');
const INVALID_JSON = Symbol('INVALID_JSON');

async function parseJsonBody(c: Context<ApiEnv>): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return INVALID_JSON;
  }
}

export function createMentoringRoutes(mentoringService?: MentoringServiceContract) {
  const router = new Hono<ApiEnv>();

  const notConfigured = (c: Context<ApiEnv>) =>
    c.json(
      { code: ERROR_CODE.InternalError, message: 'Layanan pendampingan belum dikonfigurasi.' },
      500,
    );

  router.get('/', requirePermission(PERMISSION.MentoringView), async (c) => {
    if (!mentoringService) return notConfigured(c);
    const parsed = mentoringListQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter filter pendampingan tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const result = await mentoringService.listRecords(parsed.data);
    return c.json(result, 200);
  });

  router.get('/:id', requirePermission(PERMISSION.MentoringView), async (c) => {
    if (!mentoringService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'ID pendampingan tidak valid.' },
        400,
      );
    }

    const item = await mentoringService.getRecordById(idCheck.data);
    return c.json({ item }, 200);
  });

  router.patch('/:id', requirePermission(PERMISSION.MentoringManage), async (c) => {
    if (!mentoringService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'ID pendampingan tidak valid.' },
        400,
      );
    }

    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }

    const parsed = updateMentoringRecordSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data pembaruan pendampingan tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    const item = await mentoringService.updateRecord(idCheck.data, parsed.data, user.id);
    return c.json({ item }, 200);
  });

  return router;
}
