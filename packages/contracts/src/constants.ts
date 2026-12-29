export const USER_ROLE = {
  Superadmin: 'superadmin',
  Pimpinan: 'pimpinan',
  Kasir: 'kasir',
} as const;
export type UserRole = (typeof USER_ROLE)[keyof typeof USER_ROLE];

export const PRODUCT_TYPE = {
  BibitSawit: 'BIBIT_SAWIT',
  Pupuk: 'PUPUK',
} as const;
export type ProductType = (typeof PRODUCT_TYPE)[keyof typeof PRODUCT_TYPE];

export const BATCH_AGE_STATUS = {
  Ready: 'READY',
  NearOverAge: 'NEAR_OVER_AGE',
  OverAge: 'OVER_AGE',
  NotApplicable: 'NA',
} as const;
export type BatchAgeStatus = (typeof BATCH_AGE_STATUS)[keyof typeof BATCH_AGE_STATUS];

export const SUPPLIER_TYPE = {
  Internal: 'INTERNAL',
  External: 'EXTERNAL',
} as const;
export type SupplierType = (typeof SUPPLIER_TYPE)[keyof typeof SUPPLIER_TYPE];

export const PAYMENT_METHOD = {
  Cash: 'CASH',
  BankTransfer: 'BANK_TRANSFER',
} as const;
export type PaymentMethod = (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD];

export const ERROR_CODE = {
  ValidationError: 'VALIDATION_ERROR',
  Unauthorized: 'UNAUTHORIZED',
  Forbidden: 'FORBIDDEN',
  NotFound: 'NOT_FOUND',
  Conflict: 'CONFLICT',
  InsufficientStock: 'INSUFFICIENT_STOCK',
  RateLimited: 'RATE_LIMITED',
  InternalError: 'INTERNAL_ERROR',
} as const;
export type ErrorCode = (typeof ERROR_CODE)[keyof typeof ERROR_CODE];
