import { PERMISSION, USER_ROLE, type Permission, type UserRole } from '@repo/contracts';

const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSION);
const VALID_PERMISSION_SET = new Set<string>(ALL_PERMISSIONS);

const PIMPINAN_DEFAULT_PERMISSIONS: readonly Permission[] = [
  PERMISSION.DashboardViewBasic,
  PERMISSION.DashboardViewProfit,
  PERMISSION.PosCreateSale,
  PERMISSION.SalesView,
  PERMISSION.SalesVoid,
  PERMISSION.ProfitReportView,
  PERMISSION.ReportsExport,
  PERMISSION.MentoringView,
  PERMISSION.MentoringManage,
  PERMISSION.ProductsView,
  PERMISSION.ProductsViewCost,
  PERMISSION.ProductsManage,
  PERMISSION.InboundView,
  PERMISSION.InboundCreate,
  PERMISSION.OpnameView,
  PERMISSION.OpnameCreate,
];

const KASIR_DEFAULT_PERMISSIONS: readonly Permission[] = [
  PERMISSION.DashboardViewBasic,
  PERMISSION.PosCreateSale,
  PERMISSION.SalesView,
  PERMISSION.MentoringView,
  PERMISSION.ProductsView,
  PERMISSION.InboundView,
  PERMISSION.InboundCreate,
  PERMISSION.OpnameView,
  PERMISSION.OpnameCreate,
];

const DEFAULT_ROLE_PERMISSION_MAP: Record<UserRole, readonly Permission[]> = {
  [USER_ROLE.Superadmin]: ALL_PERMISSIONS,
  [USER_ROLE.Pimpinan]: PIMPINAN_DEFAULT_PERMISSIONS,
  [USER_ROLE.Kasir]: KASIR_DEFAULT_PERMISSIONS,
};

export function isUserRole(value: string): value is UserRole {
  return (
    value === USER_ROLE.Superadmin || value === USER_ROLE.Pimpinan || value === USER_ROLE.Kasir
  );
}

export function isValidPermission(value: string): value is Permission {
  return VALID_PERMISSION_SET.has(value);
}

export function getAllPermissions(): readonly Permission[] {
  return ALL_PERMISSIONS;
}

export function getPermissionsForRole(role: UserRole): readonly Permission[] {
  return DEFAULT_ROLE_PERMISSION_MAP[role];
}

export function hasPermission(role: UserRole, permission: Permission): boolean {
  if (role === USER_ROLE.Superadmin) return true;
  return DEFAULT_ROLE_PERMISSION_MAP[role].includes(permission);
}
