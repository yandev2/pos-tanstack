import { PERMISSION, USER_ROLE, type AuthUser } from '@repo/contracts';
import type { AuthServiceContract, MentoringServiceContract } from '@repo/core';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../app.js';

function createMentoringAuth(): AuthServiceContract {
  const map: Record<string, AuthUser> = {
    'kasir-view-only': {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Kasir',
      email: 'kasir@pos-sawit.test',
      phone: null,
      role: USER_ROLE.Kasir,
      permissions: [PERMISSION.MentoringView],
    },
    'pimpinan-manage': {
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Pimpinan',
      email: 'pimpinan@pos-sawit.test',
      phone: null,
      role: USER_ROLE.Pimpinan,
      permissions: [PERMISSION.MentoringView, PERMISSION.MentoringManage],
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

function createFakeMentoringService(): MentoringServiceContract {
  return {
    async listRecords() {
      return {
        items: [],
        summary: {
          activeCount: 1,
          inactiveCount: 1,
          expiringSoonCount: 0,
          expiredCount: 1,
          cancelledCount: 0,
          totalCount: 2,
        },
      };
    },
    async getRecordById() {
      throw new Error('Unused');
    },
    async updateRecord(id, input) {
      return {
        id,
        mentoringNumber: 'PDM-202612-0001',
        saleId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        invoiceNumber: 'INV-202612-0001',
        saleItemId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        productId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        productNameSnapshot: 'Bibit Sawit DxP',
        unitSnapshot: 'Pokok',
        qtyPurchased: '150.000',
        minQtySnapshot: '100.000',
        durationMonthsSnapshot: 12,
        customerName: 'Pak Budi',
        customerPhone: input.customerPhone ?? null,
        customerAddress: input.customerAddress ?? null,
        startDate: '2026-12-14',
        endDate: '2027-12-14',
        storedStatus: input.status ?? 'ACTIVE',
        effectiveStatus: input.status ?? 'ACTIVE',
        isRunning: (input.status ?? 'ACTIVE') === 'ACTIVE',
        remainingDays: 365,
        notes: input.notes ?? null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    },
  };
}

describe('@repo/api mentoring routes', () => {
  it('enforces mentoring:view and mentoring:manage permissions accurately', async () => {
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createMentoringAuth(),
      mentoringService: createFakeMentoringService(),
    });

    const listRes = await app.request('/api/mentoring?bucket=active', {
      headers: { cookie: 'pos_session=kasir-view-only' },
    });
    expect(listRes.status).toBe(200);

    const kasirPatchRes = await app.request('/api/mentoring/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', {
      method: 'PATCH',
      headers: {
        cookie: 'pos_session=kasir-view-only',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ notes: 'Kunjungan 1' }),
    });
    expect(kasirPatchRes.status).toBe(403);

    const pimpinanPatchRes = await app.request(
      '/api/mentoring/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      {
        method: 'PATCH',
        headers: {
          cookie: 'pos_session=pimpinan-manage',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ notes: 'Sudah survei kebun', customerPhone: '628123456789' }),
      },
    );
    expect(pimpinanPatchRes.status).toBe(200);
  });
});
