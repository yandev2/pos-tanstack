import {
  ERROR_CODE,
  USER_ROLE,
  type CreateUserInput,
  type Permission,
  type UpdateStoreSettingsInput,
  type UpdateUserInput,
  type UserRole,
} from '@repo/contracts';
import { appSettings, rolePermissions, users, type DbClient } from '@repo/db';
import { asc, eq } from 'drizzle-orm';
import { DomainError } from '../common/errors.js';
import { hashPassword } from './password.js';
import { getAllPermissions, getPermissionsForRole, isValidPermission } from './rbac.js';

export interface SafeUserItem {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly phone: string | null;
  readonly role: UserRole;
  readonly isActive: boolean;
  readonly lastLoginAt: string | null;
  readonly createdAt: string;
}

export interface RoleMatrixResponse {
  readonly roles: readonly {
    readonly role: UserRole;
    readonly label: string;
    readonly description: string;
    readonly locked: boolean;
  }[];
  readonly matrix: Record<UserRole, readonly string[]>;
}

export interface RoleManagementServiceContract {
  getRoleMatrix(): Promise<RoleMatrixResponse>;
  updateRolePermissions(
    role: UserRole,
    permissions: readonly string[],
    actorUserId: string,
  ): Promise<RoleMatrixResponse>;
  listUsers(): Promise<readonly SafeUserItem[]>;
  createUser(input: CreateUserInput): Promise<SafeUserItem>;
  updateUser(id: string, input: UpdateUserInput, actorUserId: string): Promise<SafeUserItem>;
  getStoreSettings(): Promise<typeof appSettings.$inferSelect | null>;
  updateStoreSettings(
    input: UpdateStoreSettingsInput,
    actorUserId: string,
  ): Promise<typeof appSettings.$inferSelect>;
}

export async function loadPermissionsForRole(
  db: DbClient,
  role: UserRole,
): Promise<readonly Permission[]> {
  if (role === USER_ROLE.Superadmin) {
    return getAllPermissions();
  }

  const allRows = await db
    .select({ role: rolePermissions.role, permission: rolePermissions.permission })
    .from(rolePermissions);

  if (allRows.length === 0) {
    return getPermissionsForRole(role);
  }

  return allRows
    .filter((r) => r.role === role && isValidPermission(r.permission))
    .map((r) => r.permission as Permission);
}

function toSafeUser(row: typeof users.$inferSelect): SafeUserItem {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role as UserRole,
    isActive: row.isActive,
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function createRoleManagementService(db: DbClient): RoleManagementServiceContract {
  const buildMatrix = async (): Promise<RoleMatrixResponse> => {
    const [pimpinanPerms, kasirPerms] = await Promise.all([
      loadPermissionsForRole(db, USER_ROLE.Pimpinan),
      loadPermissionsForRole(db, USER_ROLE.Kasir),
    ]);

    return {
      roles: [
        {
          role: USER_ROLE.Superadmin,
          label: 'Superadmin',
          description: 'Akses penuh permanen termasuk kelola role, permission, dan akun pengguna.',
          locked: true,
        },
        {
          role: USER_ROLE.Pimpinan,
          label: 'Pimpinan',
          description:
            'Pengawas operasional, laporan keuntungan, produk, barang masuk, dan opname.',
          locked: false,
        },
        {
          role: USER_ROLE.Kasir,
          label: 'Kasir',
          description: 'Operasional kasir POS harian dan fitur stok sesuai izin dari Superadmin.',
          locked: false,
        },
      ],
      matrix: {
        [USER_ROLE.Superadmin]: [...getAllPermissions()],
        [USER_ROLE.Pimpinan]: [...pimpinanPerms],
        [USER_ROLE.Kasir]: [...kasirPerms],
      },
    };
  };

  return {
    getRoleMatrix: buildMatrix,

    async updateRolePermissions(role, permissions, actorUserId) {
      if (role === USER_ROLE.Superadmin) {
        throw new DomainError(
          ERROR_CODE.ValidationError,
          400,
          'Hak akses Superadmin bersifat penuh permanen dan tidak dapat dikurangi.',
        );
      }

      const uniqueValid = Array.from(new Set(permissions)).filter(isValidPermission);

      await db.transaction(async (tx) => {
        await tx.delete(rolePermissions).where(eq(rolePermissions.role, role));
        if (uniqueValid.length > 0) {
          await tx.insert(rolePermissions).values(
            uniqueValid.map((permission) => ({
              role,
              permission,
              updatedBy: actorUserId,
              updatedAt: new Date(),
            })),
          );
        }
      });

      return buildMatrix();
    },

    async listUsers() {
      const rows = await db.select().from(users).orderBy(asc(users.createdAt));
      return rows.map(toSafeUser);
    },

    async createUser(input) {
      const normalizedEmail = input.email.trim().toLowerCase();
      const [existing] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (existing) {
        throw new DomainError(
          ERROR_CODE.Conflict,
          409,
          `Email '${normalizedEmail}' sudah terdaftar.`,
        );
      }

      const passwordHash = await hashPassword(input.password);
      const [created] = await db
        .insert(users)
        .values({
          name: input.name.trim(),
          email: normalizedEmail,
          phone: input.phone?.trim() || null,
          passwordHash,
          role: input.role,
          isActive: input.isActive,
        })
        .returning();

      if (!created) {
        throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal membuat pengguna baru.');
      }
      return toSafeUser(created);
    },

    async updateUser(id, input, actorUserId) {
      const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!target) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Pengguna tidak ditemukan.');
      }

      if (target.id === actorUserId && input.isActive === false) {
        throw new DomainError(
          ERROR_CODE.ValidationError,
          400,
          'Anda tidak dapat menonaktifkan akun Anda sendiri.',
        );
      }

      if (target.id === actorUserId && input.role && input.role !== USER_ROLE.Superadmin) {
        throw new DomainError(
          ERROR_CODE.ValidationError,
          400,
          'Anda tidak dapat menurunkan role Superadmin milik Anda sendiri.',
        );
      }

      const passwordHash = input.password ? await hashPassword(input.password) : undefined;

      const [updated] = await db
        .update(users)
        .set({
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(input.phone !== undefined ? { phone: input.phone?.trim() || null } : {}),
          ...(input.role !== undefined ? { role: input.role } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(passwordHash !== undefined ? { passwordHash } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, id))
        .returning();

      if (!updated) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Pengguna tidak ditemukan.');
      }
      return toSafeUser(updated);
    },

    async getStoreSettings() {
      const [row] = await db
        .select()
        .from(appSettings)
        .where(eq(appSettings.id, 'default'))
        .limit(1);
      return row ?? null;
    },

    async updateStoreSettings(input, actorUserId) {
      const [updated] = await db
        .insert(appSettings)
        .values({
          id: 'default',
          storeName: input.storeName.trim(),
          storeTagline: input.storeTagline?.trim() || null,
          storeAddress: input.storeAddress?.trim() || null,
          storePhone: input.storePhone?.trim() || null,
          storeWhatsapp: input.storeWhatsapp?.trim() || null,
          receiptHeader: input.receiptHeader?.trim() || null,
          receiptFooter: input.receiptFooter?.trim() || null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: appSettings.id,
          set: {
            storeName: input.storeName.trim(),
            storeTagline: input.storeTagline?.trim() || null,
            storeAddress: input.storeAddress?.trim() || null,
            storePhone: input.storePhone?.trim() || null,
            storeWhatsapp: input.storeWhatsapp?.trim() || null,
            receiptHeader: input.receiptHeader?.trim() || null,
            receiptFooter: input.receiptFooter?.trim() || null,
            updatedBy: actorUserId,
            updatedAt: new Date(),
          },
        })
        .returning();

      if (!updated) {
        throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal menyimpan pengaturan toko.');
      }
      return updated;
    },
  };
}
