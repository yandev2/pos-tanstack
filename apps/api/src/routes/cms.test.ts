import { PERMISSION, USER_ROLE, type AuthUser } from '@repo/contracts';
import type { AuthServiceContract } from '@repo/core';
import type { StorageProvider, StoredObjectData, StoredObjectMeta } from '@repo/storage';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../app.js';

function createCmsAuth(): AuthServiceContract {
  const superUser: AuthUser = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Superadmin',
    email: 'superadmin@pos-sawit.test',
    phone: null,
    role: USER_ROLE.Superadmin,
    permissions: Object.values(PERMISSION),
  };
  return {
    async login() {
      throw new Error('Unused');
    },
    async authenticateByToken(token) {
      return token === 'super-token' ? superUser : null;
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
      const obj: StoredObjectData = {
        key,
        body,
        contentType,
        sizeBytes: body.byteLength,
      };
      objects.set(key, obj);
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

describe('@repo/api CMS banner upload & public media serving', () => {
  it('uploads valid PNG banner, serves it via /api/public/media, and rejects invalid/oversized files', async () => {
    const storageProvider = createMemoryStorage();
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createCmsAuth(),
      storageProvider,
      maxUploadBytes: 64,
    });

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);
    const validForm = new FormData();
    validForm.append('file', new File([pngBytes], 'banner.png', { type: 'image/png' }));

    const uploadRes = await app.request('/api/cms/banner', {
      method: 'POST',
      headers: { cookie: 'pos_session=super-token' },
      body: validForm,
    });
    expect(uploadRes.status).toBe(201);
    const uploadBody = (await uploadRes.json()) as { url: string };
    expect(uploadBody.url.startsWith('/api/public/media/cms/banner-')).toBe(true);

    const getSpy = vi.spyOn(storageProvider, 'get');
    const mediaRes = await app.request(uploadBody.url);
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers.get('content-type')).toBe('image/png');
    expect(mediaRes.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(mediaRes.headers.get('x-content-type-options')).toBe('nosniff');
    const etag = mediaRes.headers.get('etag');
    expect(etag).toBeTruthy();

    // Subsequent fetch hits in-memory media cache and honors If-None-Match 304
    const cachedRes = await app.request(uploadBody.url);
    expect(cachedRes.status).toBe(200);
    expect(getSpy).toHaveBeenCalledTimes(1);

    const notModifiedRes = await app.request(uploadBody.url, {
      headers: { 'if-none-match': etag ?? '' },
    });
    expect(notModifiedRes.status).toBe(304);

    const svgForm = new FormData();
    svgForm.append('file', new File(['<svg></svg>'], 'evil.svg', { type: 'image/svg+xml' }));
    const svgRes = await app.request('/api/cms/banner', {
      method: 'POST',
      headers: { cookie: 'pos_session=super-token' },
      body: svgForm,
    });
    expect(svgRes.status).toBe(400);

    const bigForm = new FormData();
    bigForm.append('file', new File([new Uint8Array(100)], 'big.png', { type: 'image/png' }));
    const bigRes = await app.request('/api/cms/banner', {
      method: 'POST',
      headers: { cookie: 'pos_session=super-token' },
      body: bigForm,
    });
    expect(bigRes.status).toBe(400);
  });
});
