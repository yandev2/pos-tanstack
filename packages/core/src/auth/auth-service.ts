import { ERROR_CODE, type AuthUser, type ErrorCode } from '@repo/contracts';
import { sessions, users, type DbClient } from '@repo/db';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { generateSessionToken, hashSessionToken, verifyPassword } from './password.js';
import { isUserRole } from './rbac.js';
import { loadPermissionsForRole } from './role-permission-service.js';

export class AuthServiceError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: 401 | 403;

  constructor(code: ErrorCode, statusCode: 401 | 403, message: string) {
    super(message);
    this.name = 'AuthServiceError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface LoginInput {
  readonly email: string;
  readonly password: string;
  readonly userAgent?: string | undefined;
  readonly ipAddress?: string | undefined;
}

export interface LoginResult {
  readonly token: string;
  readonly expiresAt: Date;
  readonly user: AuthUser;
}

export interface AuthServiceContract {
  login(input: LoginInput): Promise<LoginResult>;
  authenticateByToken(token: string): Promise<AuthUser | null>;
  logoutByToken(token: string): Promise<void>;
}

export interface CreateAuthServiceOptions {
  readonly db: DbClient;
  readonly sessionTtlSeconds: number;
}

export function createAuthService(options: CreateAuthServiceOptions): AuthServiceContract {
  const { db, sessionTtlSeconds } = options;

  return {
    async login(input: LoginInput): Promise<LoginResult> {
      const normalizedEmail = input.email.trim().toLowerCase();
      const [foundUser] = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (!foundUser) {
        throw new AuthServiceError(
          ERROR_CODE.Unauthorized,
          401,
          'Email atau kata sandi tidak valid.',
        );
      }

      if (!foundUser.isActive) {
        throw new AuthServiceError(
          ERROR_CODE.Forbidden,
          403,
          'Akun Anda sedang dinonaktifkan. Hubungi Superadmin.',
        );
      }

      const validPassword = await verifyPassword(input.password, foundUser.passwordHash);
      if (!validPassword) {
        throw new AuthServiceError(
          ERROR_CODE.Unauthorized,
          401,
          'Email atau kata sandi tidak valid.',
        );
      }

      if (!isUserRole(foundUser.role)) {
        throw new AuthServiceError(ERROR_CODE.Forbidden, 403, 'Role pengguna tidak valid.');
      }

      const token = generateSessionToken();
      const tokenHash = hashSessionToken(token);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + sessionTtlSeconds * 1000);

      await db.transaction(async (tx) => {
        await tx.insert(sessions).values({
          userId: foundUser.id,
          tokenHash,
          userAgent: input.userAgent ?? null,
          ipAddress: input.ipAddress ?? null,
          expiresAt,
        });

        await tx
          .update(users)
          .set({ lastLoginAt: now, updatedAt: now })
          .where(eq(users.id, foundUser.id));
      });

      const permissions = await loadPermissionsForRole(db, foundUser.role);

      return {
        token,
        expiresAt,
        user: {
          id: foundUser.id,
          name: foundUser.name,
          email: foundUser.email,
          phone: foundUser.phone,
          role: foundUser.role,
          permissions: [...permissions],
        },
      };
    },

    async authenticateByToken(token: string): Promise<AuthUser | null> {
      const trimmed = token.trim();
      if (trimmed.length === 0) {
        return null;
      }

      const tokenHash = hashSessionToken(trimmed);
      const now = new Date();

      const rows = await db
        .select({
          userId: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          isActive: users.isActive,
        })
        .from(sessions)
        .innerJoin(users, eq(sessions.userId, users.id))
        .where(
          and(
            eq(sessions.tokenHash, tokenHash),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, now),
          ),
        )
        .limit(1);

      const row = rows[0];
      if (!row || !row.isActive || !isUserRole(row.role)) {
        return null;
      }

      const permissions = await loadPermissionsForRole(db, row.role);

      return {
        id: row.userId,
        name: row.name,
        email: row.email,
        phone: row.phone,
        role: row.role,
        permissions: [...permissions],
      };
    },

    async logoutByToken(token: string): Promise<void> {
      const trimmed = token.trim();
      if (trimmed.length === 0) return;
      const tokenHash = hashSessionToken(trimmed);
      await db
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)));
    },
  };
}
