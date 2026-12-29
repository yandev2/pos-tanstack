import {
  BATCH_AGE_STATUS,
  PERMISSION,
  PRODUCT_TYPE,
  USER_ROLE,
  type AuthUser,
} from '@repo/contracts';
import type {
  AuthServiceContract,
  InboundServiceContract,
  OpnameServiceContract,
  ProductListItem,
  ProductServiceContract,
} from '@repo/core';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../app.js';

function createRoleAuth(): AuthServiceContract {
  const map: Record<string, AuthUser> = {
    'pimpinan-token': {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Pimpinan',
      email: 'pimpinan@pos-sawit.test',
      phone: null,
      role: USER_ROLE.Pimpinan,
      permissions: [
        PERMISSION.ProductsView,
        PERMISSION.ProductsViewCost,
        PERMISSION.ProductsManage,
        PERMISSION.InboundView,
        PERMISSION.InboundCreate,
        PERMISSION.OpnameView,
        PERMISSION.OpnameCreate,
      ],
    },
    'kasir-token': {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Kasir',
      email: 'kasir@pos-sawit.test',
      phone: null,
      role: USER_ROLE.Kasir,
      permissions: [PERMISSION.ProductsView, PERMISSION.InboundCreate],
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

function createFakeProductService(): ProductServiceContract {
  return {
    async listProducts(_q, opts): Promise<readonly ProductListItem[]> {
      return [
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          sku: 'PUPUK-01',
          slug: 'pupuk-npk',
          name: 'Pupuk NPK',
          productType: PRODUCT_TYPE.Pupuk,
          baseUnit: 'Sak',
          retailUnitName: null,
          retailConversionFactor: null,
          maxAgeMonths: null,
          stockQty: '20.000',
          minStock: '5.000',
          lastPurchasePrice: opts.includeCost ? '10000.00' : null,
          sellingPrice: '15000.00',
          unitProfit: opts.includeCost ? '5000.00' : null,
          activeBatchCount: 1,
          minPurchasePrice: opts.includeCost ? '10000.00' : null,
          maxPurchasePrice: opts.includeCost ? '10000.00' : null,
          minSellingPrice: '15000.00',
          maxSellingPrice: '15000.00',
          activeBatches: [
            {
              id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
              batchCode: 'PUPUK-B01',
              sourceType: 'EXTERNAL',
              supplierName: 'CV Tani',
              receivedAt: '2026-12-01',
              plantedAt: null,
              remainingQty: '20.000',
              unitCost: opts.includeCost ? '10000.00' : null,
              sellingPrice: '15000.00',
              currentAgeMonths: null,
              ageStatus: BATCH_AGE_STATUS.NotApplicable,
            },
          ],
          compareAtPrice: null,
          badgeLabel: null,
          shortDescription: null,
          descriptionHtml: null,
          specificationsHtml: null,
          careInstructionsHtml: null,
          highlights: [],
          videoUrl: null,
          imageUrl: null,
          secondaryImageUrl: null,
          showOnWeb: true,
          isFeatured: true,
          hasMentoringBenefit: false,
          mentoringDurationMonths: 0,
          mentoringMinQty: '1.000',
          isActive: true,
        },
      ];
    },
    async getProductWithBatches() {
      throw new Error('Unused');
    },
    async createProduct() {
      throw new Error('Unused');
    },
    async updateProduct() {
      throw new Error('Unused');
    },
    async listStockMovements() {
      return [];
    },
    async listVoidItems() {
      return {
        items: [],
        summary: {
          totalVoidItems: 0,
          totalQtyVoided: '0.000',
          totalRestoredQty: '0.000',
          totalDamagedQty: '0.000',
          totalVoidAmount: '0.00',
          totalLossAmount: '0.00',
        },
      };
    },
    async listOverAgeAlerts() {
      return [];
    },
  };
}

function createFakeInboundService(): InboundServiceContract {
  return {
    async listInbound() {
      return [];
    },
    async createStockInbound() {
      throw new Error('Unused');
    },
  };
}

function createFakeOpnameService(): OpnameServiceContract {
  return {
    async listOpnames() {
      return [];
    },
    async createStockOpname() {
      throw new Error('Unused');
    },
  };
}

describe('@repo/api products, inbound & opname RBAC', () => {
  it('redacts purchase price & unitProfit when user lacks products:view_cost', async () => {
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createRoleAuth(),
      productService: createFakeProductService(),
    });

    const kasirRes = await app.request('/api/products', {
      headers: { cookie: 'pos_session=kasir-token' },
    });
    expect(kasirRes.status).toBe(200);
    const kasirBody = (await kasirRes.json()) as { items: ProductListItem[] };
    expect(kasirBody.items[0]?.lastPurchasePrice).toBeNull();
    expect(kasirBody.items[0]?.unitProfit).toBeNull();

    const pimpinanRes = await app.request('/api/products', {
      headers: { cookie: 'pos_session=pimpinan-token' },
    });
    expect(pimpinanRes.status).toBe(200);
    const pimpinanBody = (await pimpinanRes.json()) as { items: ProductListItem[] };
    expect(pimpinanBody.items[0]?.lastPurchasePrice).toBe('10000.00');
    expect(pimpinanBody.items[0]?.unitProfit).toBe('5000.00');
  });

  it('rejects opname creation when dynamic permission opname:create is missing', async () => {
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createRoleAuth(),
      inboundService: createFakeInboundService(),
      opnameService: createFakeOpnameService(),
    });

    const kasirOpnameRes = await app.request('/api/inventory/opname', {
      method: 'POST',
      headers: {
        cookie: 'pos_session=kasir-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    expect(kasirOpnameRes.status).toBe(403);
  });

  it('forwards productId, supplierType, and date range filters on GET /api/inventory/inbound', async () => {
    const listInboundSpy = vi.fn().mockResolvedValue([]);
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createRoleAuth(),
      inboundService: {
        listInbound: listInboundSpy,
        async createStockInbound() {
          throw new Error('Unused');
        },
      },
    });

    const prodId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const okRes = await app.request(
      `/api/inventory/inbound?supplierType=EXTERNAL&productId=${prodId}&startDate=2026-12-01&endDate=2026-12-31`,
      { headers: { cookie: 'pos_session=pimpinan-token' } },
    );
    expect(okRes.status).toBe(200);
    expect(listInboundSpy).toHaveBeenCalledWith({
      includeCost: true,
      supplierType: 'EXTERNAL',
      productId: prodId,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      limit: 50,
      offset: 0,
    });

    const badRes = await app.request('/api/inventory/inbound?productId=not-a-uuid', {
      headers: { cookie: 'pos_session=pimpinan-token' },
    });
    expect(badRes.status).toBe(400);
  });

  it('forwards reason, productId, and date range filters on GET /api/inventory/opname', async () => {
    const listOpnamesSpy = vi.fn().mockResolvedValue([]);
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createRoleAuth(),
      opnameService: {
        listOpnames: listOpnamesSpy,
        async createStockOpname() {
          throw new Error('Unused');
        },
      },
    });

    const prodId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const okRes = await app.request(
      `/api/inventory/opname?reason=OVER_AGE_CULL&productId=${prodId}&startDate=2026-12-01&endDate=2026-12-31`,
      { headers: { cookie: 'pos_session=pimpinan-token' } },
    );
    expect(okRes.status).toBe(200);
    expect(listOpnamesSpy).toHaveBeenCalledWith({
      includeCost: true,
      reason: 'OVER_AGE_CULL',
      productId: prodId,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      limit: 50,
      offset: 0,
    });

    const badRes = await app.request('/api/inventory/opname?startDate=invalid-date', {
      headers: { cookie: 'pos_session=pimpinan-token' },
    });
    expect(badRes.status).toBe(400);
  });
});
