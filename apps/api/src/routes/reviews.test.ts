import {
  PERMISSION,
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
        saleStatus: 'COMPLETED',
        products: [
          {
            productId,
            name: 'Bibit Sawit Tenera',
            slug: 'bibit-sawit-tenera',
            imageUrl: null,
            unit: 'Pokok',
            qty: '100',
          },
        ],
      }),
      submitReviewsByToken: vi.fn().mockResolvedValue({ submittedCount: 1 }),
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

    const goodPostRes = await app.request('/api/public/reviews/abc123token456', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        displayNameMode: REVIEW_DISPLAY_MODE.Initial,
        reviews: [
          { productId, rating: 5, comment: 'Bibit sangat sehat dan pengiriman tepat waktu.' },
        ],
      }),
    });
    expect(goodPostRes.status).toBe(201);
    const goodPostBody = (await goodPostRes.json()) as { submittedCount: number };
    expect(goodPostBody).toEqual({ submittedCount: 1 });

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
  });
});
