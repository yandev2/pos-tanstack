import { PERMISSION, USER_ROLE, type AuthUser } from '@repo/contracts';
import type { AuthServiceContract, DashboardServiceContract, DashboardSummary } from '@repo/core';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../app.js';

function createDashboardAuth(): AuthServiceContract {
  const map: Record<string, AuthUser> = {
    'kasir-token': {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Kasir',
      email: 'kasir@pos-sawit.test',
      phone: null,
      role: USER_ROLE.Kasir,
      permissions: [PERMISSION.DashboardViewBasic, PERMISSION.MentoringView],
    },
    'pimpinan-token': {
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Pimpinan',
      email: 'pimpinan@pos-sawit.test',
      phone: null,
      role: USER_ROLE.Pimpinan,
      permissions: [
        PERMISSION.DashboardViewBasic,
        PERMISSION.DashboardViewProfit,
        PERMISSION.MentoringView,
      ],
    },
  };
  return {
    async login() {
      throw new Error('Unused');
    },
    async authenticateByToken(token) {
      return map[token] ?? null;
    },
    async logoutByToken() {
      return;
    },
  };
}

function createFakeDashboardService(): {
  service: DashboardServiceContract;
  spy: ReturnType<typeof vi.fn>;
} {
  const spy = vi.fn();
  const sample: DashboardSummary = {
    period: {
      preset: '7d',
      startDate: '2026-12-09',
      endDate: '2026-12-15',
      previousStartDate: '2026-12-02',
      previousEndDate: '2026-12-08',
      dayCount: 7,
      todayDate: '2026-12-15',
      productType: null,
    },
    cacheHit: false,
    cacheEngine: 'memory',
    kpis: {
      periodRevenue: '100000.00',
      previousPeriodRevenue: '80000.00',
      revenueGrowthPercent: 25,
      periodTxCount: 2,
      avgOrderValue: '50000.00',
      periodCost: null,
      periodProfit: null,
      previousPeriodProfit: null,
      profitMarginPercent: null,
      inventorySellValue: '500000.00',
      inventoryBuyValue: null,
      totalProductsCount: 2,
      periodInboundTotal: null,
      periodInboundCount: 1,
      inboundInternalCount: 1,
      inboundExternalCount: 0,
      periodLossTotal: null,
      periodOpnameLoss: null,
      periodVoidLoss: null,
      periodDamagedQty: '0.000',
      lowStockCount: 0,
      overAgeBatchCount: 0,
      activeMentoringCount: 1,
      expiringSoonMentoringCount: 0,
      pendingReviewsCount: null,
    },
    salesTrend: [],
    categoryBreakdown: [],
    paymentBreakdown: [],
    topProductsByQty: [],
    topProductsByProfit: [],
    seedlingAgeDistribution: {
      totalStockQty: '0.000',
      youngQty: '0.000',
      readyQty: '0.000',
      nearOverAgeQty: '0.000',
      overAgeQty: '0.000',
    },
    overAgeBatches: [],
    lowStockItems: [],
    mentoringExpiringSoon: [],
    recentActivities: [],
  };

  return {
    spy,
    service: {
      async getSummary(query, opts) {
        spy(query, opts);
        return {
          ...sample,
          period: { ...sample.period, preset: query.preset },
          kpis: {
            ...sample.kpis,
            periodProfit: opts.includeProfit ? '40000.00' : null,
          },
        };
      },
    },
  };
}

describe('@repo/api dashboard summary & RBAC', () => {
  it('passes query preset & RBAC flags and masks profit for kasir', async () => {
    const { service, spy } = createFakeDashboardService();
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createDashboardAuth(),
      dashboardService: service,
    });

    const kasirRes = await app.request('/api/dashboard/summary?preset=7d', {
      headers: { cookie: 'pos_session=kasir-token' },
    });
    expect(kasirRes.status).toBe(200);
    const kasirJson = (await kasirRes.json()) as { summary: DashboardSummary };
    expect(kasirJson.summary.kpis.periodProfit).toBeNull();
    expect(spy).toHaveBeenCalledWith(
      { preset: '7d' },
      { includeProfit: false, includeMentoring: true, includePendingReviews: false },
    );

    const pimpinanRes = await app.request('/api/dashboard/summary?preset=30d', {
      headers: { cookie: 'pos_session=pimpinan-token' },
    });
    expect(pimpinanRes.status).toBe(200);
    const pimpinanJson = (await pimpinanRes.json()) as { summary: DashboardSummary };
    expect(pimpinanJson.summary.kpis.periodProfit).toBe('40000.00');
  });
});
