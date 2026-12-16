import { ERROR_CODE, PERMISSION, USER_ROLE, type AuthUser } from '@repo/contracts';
import { AuthServiceError, type AuthServiceContract } from '@repo/core';
import { describe, expect, it } from 'vitest';
import { createApiApp } from './app.js';

function createFakeAuthService(): AuthServiceContract {
  const activeTokens = new Map<string, AuthUser>();
  const superUser: AuthUser = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Superadmin Sistem',
    email: 'superadmin@pos-sawit.test',
    phone: '628110000001',
    role: USER_ROLE.Superadmin,
    permissions: Object.values(PERMISSION),
  };

  return {
    async login(input) {
      if (input.email === 'superadmin@pos-sawit.test' && input.password === 'Super123!') {
        const token = 'test-session-token-1234567890';
        activeTokens.set(token, superUser);
        return {
          token,
          expiresAt: new Date(Date.now() + 3600_000),
          user: superUser,
        };
      }
      throw new AuthServiceError(
        ERROR_CODE.Unauthorized,
        401,
        'Email atau kata sandi tidak valid.',
      );
    },
    async authenticateByToken(token) {
      return activeTokens.get(token) ?? null;
    },
    async logoutByToken(token) {
      activeTokens.delete(token);
    },
  };
}

describe('@repo/api health & auth routes', () => {
  it('returns 200 on /health/live and verifies DB status on /health/ready', async () => {
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      checkDatabaseReady: async () => true,
    });
    const res = await app.request('/health/live');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; service: string };
    expect(body.status).toBe('ok');
    expect(body.service).toBe('pos-sawit-api');

    const readyRes = await app.request('/health/ready');
    expect(readyRes.status).toBe(200);
    const readyBody = (await readyRes.json()) as { status: string; database: string };
    expect(readyBody.status).toBe('ok');
    expect(readyBody.database).toBe('connected');

    const degradedApp = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      checkDatabaseReady: async () => {
        throw new Error('DB down');
      },
    });
    const degradedRes = await degradedApp.request('/health/ready');
    expect(degradedRes.status).toBe(503);
  });

  it('rejects unauthenticated GET /api/auth/me with 401', async () => {
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createFakeAuthService(),
    });
    const res = await app.request('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('supports login -> HttpOnly cookie -> /api/auth/me -> logout flow', async () => {
    const app = createApiApp({
      corsAllowedOrigins: ['http://localhost:3100'],
      authService: createFakeAuthService(),
      cookieSecure: false,
    });

    const badRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'superadmin@pos-sawit.test', password: 'wrongpassword' }),
    });
    expect(badRes.status).toBe(401);

    const loginRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'superadmin@pos-sawit.test', password: 'Super123!' }),
    });
    expect(loginRes.status).toBe(200);
    const setCookieHeader = loginRes.headers.get('set-cookie') ?? '';
    expect(setCookieHeader).toContain('pos_session=test-session-token-1234567890');
    expect(setCookieHeader).toContain('HttpOnly');

    const meRes = await app.request('/api/auth/me', {
      headers: { cookie: 'pos_session=test-session-token-1234567890' },
    });
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as { user: AuthUser };
    expect(meBody.user.email).toBe('superadmin@pos-sawit.test');

    const logoutRes = await app.request('/api/auth/logout', {
      method: 'POST',
      headers: { cookie: 'pos_session=test-session-token-1234567890' },
    });
    expect(logoutRes.status).toBe(200);

    const afterLogoutRes = await app.request('/api/auth/me', {
      headers: { cookie: 'pos_session=test-session-token-1234567890' },
    });
    expect(afterLogoutRes.status).toBe(401);
  });
});
