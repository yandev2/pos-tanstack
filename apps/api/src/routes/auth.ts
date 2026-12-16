import { ERROR_CODE, loginRequestSchema } from '@repo/contracts';
import { AuthServiceError, type AuthServiceContract } from '@repo/core';
import { Hono } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import { requireAuth, SESSION_COOKIE_NAME, type ApiEnv } from '../middleware/auth.js';

export interface AuthRoutesOptions {
  readonly authService?: AuthServiceContract | undefined;
  readonly cookieSecure: boolean;
  readonly sessionTtlSeconds: number;
}

export function createAuthRoutes(options: AuthRoutesOptions) {
  const router = new Hono<ApiEnv>();

  router.post('/login', async (c) => {
    if (!options.authService) {
      return c.json(
        {
          code: ERROR_CODE.InternalError,
          message: 'Layanan autentikasi belum dikonfigurasi.',
        },
        500,
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Payload JSON tidak valid.',
        },
        400,
      );
    }

    const parsed = loginRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data login tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    try {
      const result = await options.authService.login({
        email: parsed.data.email,
        password: parsed.data.password,
        userAgent: c.req.header('user-agent'),
        ipAddress: c.req.header('x-forwarded-for') ?? undefined,
      });

      setCookie(c, SESSION_COOKIE_NAME, result.token, {
        httpOnly: true,
        sameSite: 'Lax',
        secure: options.cookieSecure,
        path: '/',
        maxAge: options.sessionTtlSeconds,
      });

      return c.json(
        {
          user: result.user,
          expiresAt: result.expiresAt.toISOString(),
        },
        200,
      );
    } catch (err) {
      if (err instanceof AuthServiceError) {
        return c.json(
          {
            code: err.code,
            message: err.message,
          },
          err.statusCode,
        );
      }
      throw err;
    }
  });

  router.post('/logout', async (c) => {
    const token = c.get('sessionToken');
    if (token && options.authService) {
      await options.authService.logoutByToken(token);
    }

    deleteCookie(c, SESSION_COOKIE_NAME, {
      path: '/',
      secure: options.cookieSecure,
      sameSite: 'Lax',
    });

    return c.json({ ok: true }, 200);
  });

  router.get('/me', requireAuth, (c) => {
    const user = c.get('user');
    return c.json({ user }, 200);
  });

  return router;
}
