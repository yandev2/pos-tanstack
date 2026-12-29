import { ERROR_CODE, PERMISSION, USER_ROLE, type AuthUser } from '@repo/contracts';
import { DomainError, type AuthServiceContract, type SalesServiceContract } from '@repo/core';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../app.js';

function createRoleAuth(): AuthServiceContract {
  const map: Record<string, AuthUser> = {
    'super-token': {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Superadmin',
      email: 'superadmin@pos-sawit.test',
      phone: null,
      role: USER_ROLE.Superadmin,
      permissions: Object.values(PERMISSION),
    },
    'pimpinan-token': {
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Pimpinan',
      email: 'pimpinan@pos-sawit.test',
      phone: null,
      role: USER_ROLE.Pimpinan,
      permissions: [PERMISSION.SalesView, PERMISSION.SalesVoid, PERMISSION.ProfitReportView],
    },
    'kasir-token': {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Kasir',
      email: 'kasir@pos-sawit.test',
      phone: null,
      role: USER_ROLE.Kasir,
      permissions: [PERMISSION.PosCreateSale, PERMISSION.SalesView],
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

function createFakeSalesService(): SalesServiceContract {
  return {
    async listSales() {
      return [];
    },
    async getSaleDetail() {
      throw new Error('Unused');
    },
    async createSale() {
      throw new Error('Unused');
    },
    async voidSale() {
      throw new Error('Unused');
    },
    async extendReviewToken() {
      return {
        token: 'extended-token-1234',
        status: 'ACTIVE',
        expiresAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
        submittedAt: null,
        reviewedProductsCount: 1,
        totalReviewableProductsCount: 3,
      };
    },
    async listSaleVoidItems() {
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
  };
}

describe('@repo/api sales & dynamic RBAC', () => {
  it('blocks kasir from void and blocks pimpinan when pos:create_sale is disabled', async () => {
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createRoleAuth(),
      salesService: createFakeSalesService(),
    });

    const pimpinanPosRes = await app.request('/api/sales', {
      method: 'POST',
      headers: {
        cookie: 'pos_session=pimpinan-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    expect(pimpinanPosRes.status).toBe(403);

    const kasirVoidRes = await app.request('/api/sales/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/void', {
      method: 'POST',
      headers: {
        cookie: 'pos_session=kasir-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ reason: 'Salah input' }),
    });
    expect(kasirVoidRes.status).toBe(403);
  });

  it('rejects role permission management for non-superadmin (403)', async () => {
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createRoleAuth(),
    });

    const res = await app.request('/api/admin/roles', {
      headers: { cookie: 'pos_session=pimpinan-token' },
    });
    expect(res.status).toBe(403);
  });

  it('allows sales:view role to query /api/sales/voids and validates partial void payload', async () => {
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createRoleAuth(),
      salesService: createFakeSalesService(),
    });

    const voidsRes = await app.request('/api/sales/voids', {
      headers: { cookie: 'pos_session=kasir-token' },
    });
    expect(voidsRes.status).toBe(200);

    const badVoidRes = await app.request('/api/sales/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/void', {
      method: 'POST',
      headers: {
        cookie: 'pos_session=pimpinan-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        reason: 'Barang rusak',
        items: [
          {
            saleItemId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            qty: 0,
            condition: 'DAMAGED',
          },
        ],
      }),
    });
    expect(badVoidRes.status).toBe(400);
  });

  it('returns HTTP 422 INSUFFICIENT_STOCK with clear error payload when batch stock is exceeded', async () => {
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createRoleAuth(),
      salesService: {
        ...createFakeSalesService(),
        async createSale() {
          throw new DomainError(
            ERROR_CODE.InsufficientStock,
            422,
            'Stok batch PUPUK-01 tersisa 5, tidak mencukupi untuk qty 20.',
          );
        },
      },
    });

    const res = await app.request('/api/sales', {
      method: 'POST',
      headers: {
        cookie: 'pos_session=kasir-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        saleDate: '2026-12-15',
        customerName: 'Pelanggan Umum',
        paymentMethod: 'CASH',
        items: [
          {
            productId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            qty: 20,
            preferredBatchId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          },
        ],
      }),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as { code: string; message: string };
    expect(body.code).toBe(ERROR_CODE.InsufficientStock);
    expect(body.message).toContain('PUPUK-01');
  });

  it('allows sales:view or cms:manage to extend review token and validates extraDays', async () => {
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createRoleAuth(),
      salesService: createFakeSalesService(),
    });

    const kasirRes = await app.request(
      '/api/sales/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/review-token/extend',
      {
        method: 'POST',
        headers: {
          cookie: 'pos_session=kasir-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ extraDays: 14, regenerateToken: false }),
      },
    );
    expect(kasirRes.status).toBe(200);
    const kasirBody = (await kasirRes.json()) as {
      item: { token: string; reviewedProductsCount: number; totalReviewableProductsCount: number };
    };
    expect(kasirBody.item.token).toBe('extended-token-1234');
    expect(kasirBody.item.reviewedProductsCount).toBe(1);
    expect(kasirBody.item.totalReviewableProductsCount).toBe(3);

    const invalidDaysRes = await app.request(
      '/api/sales/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/review-token/extend',
      {
        method: 'POST',
        headers: {
          cookie: 'pos_session=super-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ extraDays: 365 }),
      },
    );
    expect(invalidDaysRes.status).toBe(400);
  });
});
