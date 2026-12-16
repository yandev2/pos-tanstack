import { PERMISSION, USER_ROLE, type AuthUser } from '@repo/contracts';
import type { AuthServiceContract, MediaCleanupObserver } from '@repo/core';
import type { StorageProvider, StoredObjectData, StoredObjectMeta } from '@repo/storage';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../app.js';

function createAuth(role: 'superadmin' | 'kasir'): AuthServiceContract {
  const user: AuthUser = {
    id: '11111111-1111-4111-8111-111111111111',
    name: role,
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

describe('@repo/api media cleanup endpoints', () => {
  it('deletes unreferenced temp product and cms media via storageProvider and enforces RBAC', async () => {
    const storageProvider = createMemoryStorage();
    const observer: MediaCleanupObserver = {
      onUrlsReplaced: vi.fn(),
      onEntityDeleted: vi.fn(),
      deleteUnreferencedMediaUrl: vi.fn(async (url) => {
        if (!url || !url.startsWith('/api/public/media/')) {
          return { deleted: false, key: null };
        }
        const key = url.slice('/api/public/media/'.length);
        await storageProvider.delete(key);
        return { deleted: true, key };
      }),
    };

    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createAuth('superadmin'),
      storageProvider,
      mediaObserver: observer,
    });

    await storageProvider.put({
      key: 'products/product-temp.png',
      body: new Uint8Array([1, 2, 3]),
      contentType: 'image/png',
    });
    expect(await storageProvider.get('products/product-temp.png')).not.toBeNull();

    const prodDel = await app.request('/api/products/media', {
      method: 'DELETE',
      headers: {
        cookie: 'pos_session=valid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ url: '/api/public/media/products/product-temp.png' }),
    });
    expect(prodDel.status).toBe(200);
    expect(await prodDel.json()).toEqual({ ok: true, deleted: true });
    expect(await storageProvider.get('products/product-temp.png')).toBeNull();

    await storageProvider.put({
      key: 'cms/banner-temp.png',
      body: new Uint8Array([1, 2, 3]),
      contentType: 'image/png',
    });

    const cmsDel = await app.request('/api/cms/media', {
      method: 'DELETE',
      headers: {
        cookie: 'pos_session=valid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ url: '/api/public/media/cms/banner-temp.png' }),
    });
    expect(cmsDel.status).toBe(200);
    expect(await cmsDel.json()).toEqual({ ok: true, deleted: true });
    expect(await storageProvider.get('cms/banner-temp.png')).toBeNull();

    const kasirApp = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createAuth('kasir'),
      storageProvider,
      mediaObserver: observer,
    });
    const forbidden = await kasirApp.request('/api/cms/media', {
      method: 'DELETE',
      headers: {
        cookie: 'pos_session=valid-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ url: '/api/public/media/cms/banner-temp.png' }),
    });
    expect(forbidden.status).toBe(403);
  });
});
