import { dashboardSummaryQuerySchema, ERROR_CODE, PERMISSION } from '@repo/contracts';
import type { DashboardServiceContract } from '@repo/core';
import { Hono } from 'hono';
import { requireAuth, userHasPermission, type ApiEnv } from '../middleware/auth.js';

export function createDashboardRoutes(dashboardService?: DashboardServiceContract) {
  const router = new Hono<ApiEnv>();

  router.get('/summary', requireAuth, async (c) => {
    if (!dashboardService) {
      return c.json(
        { code: ERROR_CODE.InternalError, message: 'Layanan dashboard belum dikonfigurasi.' },
        500,
      );
    }

    const parsed = dashboardSummaryQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Parameter filter dashboard tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const user = c.get('user');
    const includeProfit = userHasPermission(user, PERMISSION.DashboardViewProfit);
    const includeMentoring = userHasPermission(user, PERMISSION.MentoringView);
    const includePendingReviews = userHasPermission(user, PERMISSION.CmsManage);
    const summary = await dashboardService.getSummary(parsed.data, {
      includeProfit,
      includeMentoring,
      includePendingReviews,
    });
    return c.json({ summary }, 200);
  });

  return router;
}
