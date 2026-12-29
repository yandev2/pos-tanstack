import {
  ERROR_CODE,
  PERMISSION,
  REVIEW_COMMENT_MAX_LENGTH,
  REVIEW_DISPLAY_MODE,
  REVIEW_STATUS,
  USER_ROLE,
  type AuthUser,
} from '@repo/contracts';
import type { AuthServiceContract, StorefrontServiceContract } from '@repo/core';
import type { StorageProvider, StoredObjectData, StoredObjectMeta } from '@repo/storage';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../app.js';

function createAuth(role: 'superadmin' | 'kasir' = 'superadmin'): AuthServiceContract {
  const user: AuthUser = {
    id: '11111111-1111-4111-8111-111111111111',
    name: role === 'superadmin' ? 'Superadmin' : 'Kasir',
    email: `${role}@pos-sawit.test`,
    phone: null,
    role: role === 'superadmin' ? USER_ROLE.Superadmin : USER_ROLE.Kasir,
    permissions: role === 'superadmin' ? Object.values(PERMISSION) : [PERMISSION.PosCreateSale],
  };
  return {
    async login() {
      throw new Error('Unused');
    },
    async authenticateByToken(token) {
      return token === 'valid-token' ? user : null;
    },
    async logoutByToken() {
      return;
    },
  };
}

function createMemoryStorage(): Required<StorageProvider> {
  const objects = new Map<string, StoredObjectData>();
  return {
    async put({ key, body, contentType }): Promise<StoredObjectMeta> {
      objects.set(key, { key, body, contentType, sizeBytes: body.byteLength });
      return { key, contentType, sizeBytes: body.byteLength };
    },
    async get(key): Promise<StoredObjectData | null> {
      return objects.get(key) ?? null;
    },
    async delete(key): Promise<void> {
      objects.delete(key);
    },
  };
}

describe('@repo/api product photo upload & verified reviews endpoints', () => {
  it('uploads valid PNG product photo, serves via /api/public/media, and rejects SVG/oversized', async () => {
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createAuth('superadmin'),
      storageProvider: createMemoryStorage(),
      maxUploadBytes: 64,
    });

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);
    const validForm = new FormData();
    validForm.append('file', new File([pngBytes], 'bibit.png', { type: 'image/png' }));

    const uploadRes = await app.request('/api/products/upload', {
      method: 'POST',
      headers: { cookie: 'pos_session=valid-token' },
      body: validForm,
    });
    expect(uploadRes.status).toBe(201);
    const uploadBody = (await uploadRes.json()) as { url: string };
    expect(uploadBody.url.startsWith('/api/public/media/products/product-')).toBe(true);

    const mediaRes = await app.request(uploadBody.url);
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers.get('content-type')).toBe('image/png');

    const svgForm = new FormData();
    svgForm.append('file', new File(['<svg></svg>'], 'evil.svg', { type: 'image/svg+xml' }));
    const svgRes = await app.request('/api/products/upload', {
      method: 'POST',
      headers: { cookie: 'pos_session=valid-token' },
      body: svgForm,
    });
    expect(svgRes.status).toBe(400);

    const bigForm = new FormData();
    bigForm.append('file', new File([new Uint8Array(128)], 'huge.png', { type: 'image/png' }));
    const bigRes = await app.request('/api/products/upload', {
      method: 'POST',
      headers: { cookie: 'pos_session=valid-token' },
      body: bigForm,
    });
    expect(bigRes.status).toBe(400);
  });

  it('handles public review token GET/POST and enforces CMS permission on review moderation', async () => {
    const productId = '22222222-2222-4222-8222-222222222222';
    const reviewId = '33333333-3333-4333-8333-333333333333';

    const mockStorefront = {
      getReviewFormByToken: vi.fn().mockResolvedValue({
        token: 'abc123token456',
        status: 'ACTIVE',
        isUsable: true,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        submittedAt: null,
        invoiceNumber: 'INV-2026-0001',
        customerName: 'Budi Santoso',
        isGenericCustomer: false,
        saleStatus: 'COMPLETED',
        totalProductsCount: 3,
        reviewedCount: 0,
        remainingProductsCount: 3,
        products: [
          {
            productId,
            name: 'Bibit Sawit Tenera',
            slug: 'bibit-sawit-tenera',
            productType: 'BIBIT_SAWIT',
            imageUrl: null,
            unit: 'Pokok',
            qty: '100',
            existingReview: null,
          },
        ],
      }),
      submitReviewsByToken: vi.fn().mockResolvedValue({
        submittedCount: 1,
        reviewedCount: 1,
        totalProductsCount: 3,
        remainingProductsCount: 2,
        allCompleted: false,
      }),
      getPendingReviewsCount: vi.fn().mockResolvedValue(4),
      listAdminReviews: vi.fn().mockResolvedValue([]),
      moderateReview: vi.fn().mockResolvedValue({ id: reviewId, status: REVIEW_STATUS.Approved }),
      setReviewHomeFeatured: vi
        .fn()
        .mockResolvedValue({ id: reviewId, status: REVIEW_STATUS.Approved, showOnHome: true }),
      deleteReview: vi.fn().mockResolvedValue(undefined),
    } as unknown as StorefrontServiceContract;

    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createAuth('superadmin'),
      storefrontService: mockStorefront,
    });

    const getRes = await app.request('/api/public/reviews/abc123token456');
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as { item: { invoiceNumber: string } };
    expect(getBody.item.invoiceNumber).toBe('INV-2026-0001');

    const badPostRes = await app.request('/api/public/reviews/abc123token456', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        displayNameMode: REVIEW_DISPLAY_MODE.Initial,
        reviews: [{ productId, rating: 7, comment: 'Ok' }],
      }),
    });
    expect(badPostRes.status).toBe(400);

    const tooLongPostRes = await app.request('/api/public/reviews/abc123token456', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        displayNameMode: REVIEW_DISPLAY_MODE.Initial,
        reviews: [
          {
            productId,
            rating: 5,
            comment: 'a'.repeat(REVIEW_COMMENT_MAX_LENGTH + 1),
          },
        ],
      }),
    });
    expect(tooLongPostRes.status).toBe(400);

    const goodPostRes = await app.request('/api/public/reviews/abc123token456', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        displayNameMode: REVIEW_DISPLAY_MODE.Initial,
        customReviewerName: 'H. Budi',
        reviews: [
          {
            productId,
            rating: 5,
            comment: 'Bibit umur < 12 bulan, tinggi > 80cm, sangat sehat.',
          },
        ],
      }),
    });
    expect(goodPostRes.status).toBe(201);
    const goodPostBody = (await goodPostRes.json()) as {
      submittedCount: number;
      remainingProductsCount: number;
      allCompleted: boolean;
    };
    expect(goodPostBody).toEqual({
      submittedCount: 1,
      reviewedCount: 1,
      totalProductsCount: 3,
      remainingProductsCount: 2,
      allCompleted: false,
    });

    const pendingCountRes = await app.request('/api/cms/reviews/pending-count', {
      headers: { cookie: 'pos_session=valid-token' },
    });
    expect(pendingCountRes.status).toBe(200);
    const pendingCountBody = (await pendingCountRes.json()) as { pendingCount: number };
    expect(pendingCountBody.pendingCount).toBe(4);

    const modRes = await app.request(`/api/cms/reviews/${reviewId}/moderate`, {
      method: 'PATCH',
      headers: {
        cookie: 'pos_session=valid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ status: REVIEW_STATUS.Approved }),
    });
    expect(modRes.status).toBe(200);

    const featureRes = await app.request(`/api/cms/reviews/${reviewId}/home-featured`, {
      method: 'PATCH',
      headers: {
        cookie: 'pos_session=valid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ showOnHome: true }),
    });
    expect(featureRes.status).toBe(200);
    const featureBody = (await featureRes.json()) as { item: { showOnHome: boolean } };
    expect(featureBody.item.showOnHome).toBe(true);

    const kasirApp = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createAuth('kasir'),
      storefrontService: mockStorefront,
    });
    const forbiddenRes = await kasirApp.request('/api/cms/reviews', {
      headers: { cookie: 'pos_session=valid-token' },
    });
    expect(forbiddenRes.status).toBe(403);

    const forbiddenPendingRes = await kasirApp.request('/api/cms/reviews/pending-count', {
      headers: { cookie: 'pos_session=valid-token' },
    });
    expect(forbiddenPendingRes.status).toBe(403);
  });

  it('enforces rate limiting on public review token endpoints', async () => {
    const mockStorefront = {
      getReviewFormByToken: vi.fn().mockResolvedValue({
        token: 'rate-limit-token',
        status: 'ACTIVE',
        isUsable: true,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        submittedAt: null,
        invoiceNumber: 'INV-2026-0002',
        customerName: 'Pelanggan Umum',
        isGenericCustomer: true,
        saleStatus: 'COMPLETED',
        totalProductsCount: 1,
        reviewedCount: 0,
        remainingProductsCount: 1,
        products: [],
      }),
    } as unknown as StorefrontServiceContract;

    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      storefrontService: mockStorefront,
      reviewGetMaxPerMinute: 2,
    });

    const headers = { 'x-forwarded-for': '203.0.113.5' };
    expect((await app.request('/api/public/reviews/rate-limit-token', { headers })).status).toBe(
      200,
    );
    expect((await app.request('/api/public/reviews/rate-limit-token', { headers })).status).toBe(
      200,
    );
    const third = await app.request('/api/public/reviews/rate-limit-token', { headers });
    expect(third.status).toBe(429);
    const body = (await third.json()) as { code: string };
    expect(body.code).toBe(ERROR_CODE.RateLimited);
  });
});
