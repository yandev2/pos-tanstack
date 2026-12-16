import { PERMISSION, USER_ROLE } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from './password.js';
import { getPermissionsForRole, hasPermission } from './rbac.js';

describe('@repo/core auth & RBAC', () => {
  it('hashes and verifies passwords with scrypt and rejects invalid passwords', async () => {
    const hash = await hashPassword('Super123!');
    expect(hash.startsWith('$scrypt$N=16384,r=8,p=1$')).toBe(true);
    expect(await verifyPassword('Super123!', hash)).toBe(true);
    expect(await verifyPassword('WrongPassword!', hash)).toBe(false);
    expect(await verifyPassword('Super123!', 'invalid-hash-format')).toBe(false);
  });

  it('generates high-entropy session tokens with deterministic SHA-256 hashes', () => {
    const tokenA = generateSessionToken();
    const tokenB = generateSessionToken();
    expect(tokenA.length).toBeGreaterThanOrEqual(40);
    expect(tokenA).not.toBe(tokenB);
    expect(hashSessionToken(tokenA)).toHaveLength(64);
    expect(hashSessionToken(tokenA)).toBe(hashSessionToken(tokenA));
  });

  it('enforces the 3-role RBAC permission matrix (superadmin, pimpinan, kasir)', () => {
    expect(hasPermission(USER_ROLE.Superadmin, PERMISSION.RolesManage)).toBe(true);
    expect(hasPermission(USER_ROLE.Superadmin, PERMISSION.UsersManage)).toBe(true);
    expect(hasPermission(USER_ROLE.Superadmin, PERMISSION.ProfitReportView)).toBe(true);

    expect(hasPermission(USER_ROLE.Pimpinan, PERMISSION.ProfitReportView)).toBe(true);
    expect(hasPermission(USER_ROLE.Pimpinan, PERMISSION.ProductsManage)).toBe(true);
    expect(hasPermission(USER_ROLE.Pimpinan, PERMISSION.RolesManage)).toBe(false);

    expect(hasPermission(USER_ROLE.Kasir, PERMISSION.PosCreateSale)).toBe(true);
    expect(hasPermission(USER_ROLE.Kasir, PERMISSION.InboundCreate)).toBe(true);
    expect(hasPermission(USER_ROLE.Kasir, PERMISSION.OpnameCreate)).toBe(true);
    expect(hasPermission(USER_ROLE.Kasir, PERMISSION.ProductsViewCost)).toBe(false);
    expect(hasPermission(USER_ROLE.Kasir, PERMISSION.ProfitReportView)).toBe(false);

    expect(getPermissionsForRole(USER_ROLE.Superadmin).length).toBeGreaterThan(
      getPermissionsForRole(USER_ROLE.Pimpinan).length,
    );
    expect(getPermissionsForRole(USER_ROLE.Pimpinan).length).toBeGreaterThan(
      getPermissionsForRole(USER_ROLE.Kasir).length,
    );
  });
});
