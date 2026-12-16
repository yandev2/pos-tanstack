import {
  createUserSchema,
  ERROR_CODE,
  PERMISSION,
  PERMISSION_CATALOG,
  updateRolePermissionsSchema,
  updateStoreSettingsSchema,
  updateUserSchema,
} from '@repo/contracts';
import { isUserRole, type RoleManagementServiceContract } from '@repo/core';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { requireAuth, requirePermission, type ApiEnv } from '../middleware/auth.js';

const uuidParamSchema = z.string().uuid('ID pengguna tidak valid');
const INVALID_JSON = Symbol('INVALID_JSON');

async function parseJsonBody(c: Context<ApiEnv>): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return INVALID_JSON;
  }
}

export function createAdminManagementRoutes(roleService?: RoleManagementServiceContract) {
  const router = new Hono<ApiEnv>();

  const notConfigured = (c: Context<ApiEnv>) =>
    c.json(
      { code: ERROR_CODE.InternalError, message: 'Layanan manajemen role & pengguna belum siap.' },
      500,
    );

  // Role & Permission Matrix
  router.get('/roles', requirePermission(PERMISSION.RolesManage), async (c) => {
    if (!roleService) return notConfigured(c);
    const data = await roleService.getRoleMatrix();
    return c.json({ ...data, catalog: PERMISSION_CATALOG }, 200);
  });

  router.put('/roles/:role/permissions', requirePermission(PERMISSION.RolesManage), async (c) => {
    if (!roleService) return notConfigured(c);
    const roleParam = c.req.param('role');
    if (!isUserRole(roleParam)) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'Role tidak valid.' }, 400);
    }

    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = updateRolePermissionsSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Daftar permission tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    const data = await roleService.updateRolePermissions(
      roleParam,
      parsed.data.permissions,
      user.id,
    );
    return c.json({ ...data, catalog: PERMISSION_CATALOG }, 200);
  });

  // User Management
  router.get('/users', requirePermission(PERMISSION.UsersManage), async (c) => {
    if (!roleService) return notConfigured(c);
    const items = await roleService.listUsers();
    return c.json({ items }, 200);
  });

  router.post('/users', requirePermission(PERMISSION.UsersManage), async (c) => {
    if (!roleService) return notConfigured(c);
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = createUserSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data pengguna tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const item = await roleService.createUser(parsed.data);
    return c.json({ item }, 201);
  });

  router.patch('/users/:id', requirePermission(PERMISSION.UsersManage), async (c) => {
    if (!roleService) return notConfigured(c);
    const idCheck = uuidParamSchema.safeParse(c.req.param('id'));
    if (!idCheck.success) {
      return c.json({ code: ERROR_CODE.ValidationError, message: 'ID pengguna tidak valid.' }, 400);
    }

    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = updateUserSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data pembaruan pengguna tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    const item = await roleService.updateUser(idCheck.data, parsed.data, user.id);
    return c.json({ item }, 200);
  });

  // Store Settings
  router.get('/settings', requireAuth, async (c) => {
    if (!roleService) return notConfigured(c);
    const item = await roleService.getStoreSettings();
    return c.json({ item }, 200);
  });

  router.put('/settings', requirePermission(PERMISSION.UsersManage), async (c) => {
    if (!roleService) return notConfigured(c);
    const raw = await parseJsonBody(c);
    if (raw === INVALID_JSON) {
      return c.json(
        { code: ERROR_CODE.ValidationError, message: 'Payload JSON tidak valid.' },
        400,
      );
    }
    const parsed = updateStoreSettingsSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          code: ERROR_CODE.ValidationError,
          message: 'Data pengaturan toko tidak valid.',
          details: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const user = c.get('user');
    if (!user) return c.json({ code: ERROR_CODE.Unauthorized, message: 'Unauthorized' }, 401);

    const item = await roleService.updateStoreSettings(parsed.data, user.id);
    return c.json({ item }, 200);
  });

  return router;
}
