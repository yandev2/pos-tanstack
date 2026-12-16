import { describe, expect, it } from 'vitest';
import { PRODUCT_TYPE } from '@repo/contracts';

describe('@repo/web smoke', () => {
  it('can reference shared @repo/contracts types cleanly', () => {
    expect(PRODUCT_TYPE.BibitSawit).toBe('BIBIT_SAWIT');
    expect(PRODUCT_TYPE.Pupuk).toBe('PUPUK');
  });
});
