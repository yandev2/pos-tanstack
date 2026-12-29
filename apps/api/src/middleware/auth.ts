import { ERROR_CODE, USER_ROLE, type AuthUser, type Permission } from '@repo/contracts';
import type { AuthServiceContract } from '@repo/core';
import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';

export const SESSION_COOKIE_NAME = 'pos_session';

export interface ApiEnv {
  Variables: {
    user: AuthUser | null;
    sessionToken: string | null;
  };
}

export function userHasPermission(
  user: AuthUser | null | undefined,
  permission: Permission,
): boolean {
  if (!user) return false;
  if (user.role === USER_ROLE.Superadmin) return true;
  return user.permissions.includes(permission);
}

export function extractSessionToken(
  cookieToken: string | undefined,
  authorizationHeader: string | undefined,
): string | null {
  if (cookieToken && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }
  if (authorizationHeader?.startsWith('Bearer ')) {
    const bearer = authorizationHeader.slice('Bearer '.length).trim();
    if (bearer.length > 0) {
      return bearer;
    }
  }
  return null;
}

export function createSessionMiddleware(
  authService?: AuthServiceContract,
): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    const token = extractSessionToken(
      getCookie(c, SESSION_COOKIE_NAME),
      c.req.header('authorization'),
    );
    c.set('sessionToken', token);

    if (!token || !authService) {
      c.set('user', null);
      await next();
      return;
    }

    const user = await authService.authenticateByToken(token);
    c.set('user', user);
    await next();
  };
}

export const requireAuth: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const user = c.get('user');
  if (!user) {
    return c.json(
      {
        code: ERROR_CODE.Unauthorized,
        message: 'Sesi tidak ditemukan atau sudah berakhir. Silakan login kembali.',
      },
      401,
    );
  }
  await next();
};

export function requirePermission(permission: Permission): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) {
      return c.json(
        {
          code: ERROR_CODE.Unauthorized,
          message: 'Sesi tidak ditemukan atau sudah berakhir. Silakan login kembali.',
        },
        401,
      );
    }
    if (!userHasPermission(user, permission)) {
      return c.json(
        {
          code: ERROR_CODE.Forbidden,
          message: 'Anda tidak memiliki hak akses untuk tindakan ini.',
        },
        403,
      );
    }
    await next();
  };
}

export function requireAnyPermission(
  permissions: readonly Permission[],
): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) {
      return c.json(
        {
          code: ERROR_CODE.Unauthorized,
          message: 'Sesi tidak ditemukan atau sudah berakhir. Silakan login kembali.',
        },
        401,
      );
    }
    const allowed = permissions.some((permission) => userHasPermission(user, permission));
    if (!allowed) {
      return c.json(
        {
          code: ERROR_CODE.Forbidden,
          message: 'Anda tidak memiliki hak akses untuk tindakan ini.',
        },
        403,
      );
    }
    await next();
  };
}
