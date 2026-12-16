import { describe, expect, it } from 'vitest';
import {
  BATCH_AGE_STATUS,
  ERROR_CODE,
  PAYMENT_METHOD,
  PERMISSION_CATALOG,
  PRODUCT_TYPE,
  SUPPLIER_TYPE,
  updateProductSchema,
  USER_ROLE,
} from './index.js';

describe('@repo/contracts', () => {
  it('exposes simplified domain constants without accounting enums', () => {
    expect(USER_ROLE.Superadmin).toBe('superadmin');
    expect(USER_ROLE.Pimpinan).toBe('pimpinan');
    expect(USER_ROLE.Kasir).toBe('kasir');
    expect(PRODUCT_TYPE.BibitSawit).toBe('BIBIT_SAWIT');
    expect(PRODUCT_TYPE.Pupuk).toBe('PUPUK');
    expect(BATCH_AGE_STATUS.OverAge).toBe('OVER_AGE');
    expect(SUPPLIER_TYPE.Internal).toBe('INTERNAL');
    expect(SUPPLIER_TYPE.External).toBe('EXTERNAL');
    expect(PAYMENT_METHOD.Cash).toBe('CASH');
    expect(PAYMENT_METHOD.BankTransfer).toBe('BANK_TRANSFER');
    expect(ERROR_CODE.InsufficientStock).toBe('INSUFFICIENT_STOCK');
    expect(PERMISSION_CATALOG.length).toBeGreaterThanOrEqual(10);
  });

  it('does not inject default zeroes on partial product updates', () => {
    const parsed = updateProductSchema.parse({
      name: 'Bibit Sawit Unggul',
      imageUrl: '/api/public/media/products/test.png',
    });
    expect(parsed.sellingPrice).toBeUndefined();
    expect(parsed.purchasePrice).toBeUndefined();
    expect(parsed.minStock).toBeUndefined();
    expect(parsed.showOnWeb).toBeUndefined();
    expect(parsed.isFeatured).toBeUndefined();
    expect(parsed.hasMentoringBenefit).toBeUndefined();
  });
});
