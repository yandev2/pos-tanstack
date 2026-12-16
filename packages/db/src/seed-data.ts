import { PERMISSION, USER_ROLE, type Permission, type UserRole } from '@repo/contracts';

export const DEFAULT_DOCUMENT_SEQUENCES: readonly {
  readonly code: string;
  readonly prefix: string;
}[] = [
  { code: 'INBOUND', prefix: 'BM' },
  { code: 'OPNAME', prefix: 'OPN' },
  { code: 'SALE', prefix: 'INV' },
  { code: 'MENTORING', prefix: 'PDM' },
  { code: 'SALE_VOID', prefix: 'VOID' },
  { code: 'EXPORT', prefix: 'EXP' },
];

export const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSION);

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  [USER_ROLE.Superadmin]: ALL_PERMISSIONS,
  [USER_ROLE.Pimpinan]: [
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
  ],
  [USER_ROLE.Kasir]: [
    PERMISSION.DashboardViewBasic,
    PERMISSION.PosCreateSale,
    PERMISSION.SalesView,
    PERMISSION.MentoringView,
    PERMISSION.ProductsView,
    PERMISSION.InboundView,
    PERMISSION.InboundCreate,
    PERMISSION.OpnameView,
    PERMISSION.OpnameCreate,
  ],
};
