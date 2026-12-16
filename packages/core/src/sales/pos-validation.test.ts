import { ERROR_CODE, PRODUCT_TYPE } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { DomainError } from '../common/errors.js';
import { toCents } from '../common/money.js';
import {
  allocateBatchesForSaleItem,
  allocateSaleItemBatchesForVoid,
  assertValidProductQty,
  computeSimpleProfitCents,
  groupAllocationsBySellingPrice,
} from './pos-validation.js';

describe('@repo/core POS validation, FIFO batch allocation & profit', () => {
  it('enforces integer qty for BIBIT_SAWIT and allows decimal qty for PUPUK', () => {
    expect(() => assertValidProductQty(PRODUCT_TYPE.BibitSawit, 10, 'Bibit DxP')).not.toThrow();
    expect(() => assertValidProductQty(PRODUCT_TYPE.Pupuk, 2.5, 'Pupuk NPK')).not.toThrow();
    expect(() => assertValidProductQty(PRODUCT_TYPE.BibitSawit, 2.5, 'Bibit DxP')).toThrowError(
      DomainError,
    );
  });

  it('allocates FIFO across purchase batches (Rp 10.000 exhausted before Rp 15.000)', () => {
    const res = allocateBatchesForSaleItem(
      [
        { id: 'b1', batchCode: 'PUPUK-01', remainingQty: 5, unitCost: 10000, sellingPrice: 15000 },
        { id: 'b2', batchCode: 'PUPUK-02', remainingQty: 10, unitCost: 15000, sellingPrice: 22000 },
      ],
      8,
    );

    expect(res.allocations).toHaveLength(2);
    expect(res.allocations[0]?.batchId).toBe('b1');
    expect(res.allocations[0]?.qtyTaken).toBe(5);
    expect(res.allocations[1]?.batchId).toBe('b2');
    expect(res.allocations[1]?.qtyTaken).toBe(3);
    // 5*10,000 + 3*15,000 = 95,000 -> 9,500,000 cents
    expect(res.totalCogsCents).toBe(9500000);

    const groups = groupAllocationsBySellingPrice(res.allocations, toCents(15000));
    expect(groups).toHaveLength(2);
    expect(groups[0]?.qty).toBe(5);
    expect(groups[0]?.unitPriceCents).toBe(toCents(15000));
    expect(groups[0]?.subtotalCents).toBe(toCents(75000));
    expect(groups[1]?.qty).toBe(3);
    expect(groups[1]?.unitPriceCents).toBe(toCents(22000));
    expect(groups[1]?.subtotalCents).toBe(toCents(66000));
  });

  it('allows selecting a specific Sawit age-group batch via preferredBatchId', () => {
    const res = allocateBatchesForSaleItem(
      [
        { id: 'b-12m', batchCode: 'SAWIT-12M', remainingQty: 100, unitCost: 30000 },
        { id: 'b-16m', batchCode: 'SAWIT-16M', remainingQty: 50, unitCost: 38000 },
      ],
      10,
      'b-16m',
    );
    expect(res.allocations).toHaveLength(1);
    expect(res.allocations[0]?.batchCode).toBe('SAWIT-16M');
    expect(res.totalCogsCents).toBe(38000000);
  });

  it('rejects with InsufficientStock (422) when preferredBatchId qty exceeds that batch stock even if other batches exist', () => {
    expect.assertions(3);
    try {
      allocateBatchesForSaleItem(
        [
          {
            id: 'b1',
            batchCode: 'PUPUK-01',
            remainingQty: 5,
            unitCost: 10000,
            sellingPrice: 15000,
          },
          {
            id: 'b2',
            batchCode: 'PUPUK-02',
            remainingQty: 20,
            unitCost: 15000,
            sellingPrice: 22000,
          },
        ],
        8,
        'b1',
      );
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      const dErr = err as DomainError;
      expect(dErr.statusCode).toBe(422);
      expect(dErr.code).toBe(ERROR_CODE.InsufficientStock);
    }
  });

  it('computes direct profit as selling price minus purchase price (15.000 - 10.000 = 5.000)', () => {
    const buyCents = toCents(10000);
    const sellCents = toCents(15000);
    expect(computeSimpleProfitCents(sellCents, buyCents)).toBe(toCents(5000));
  });

  it('allocates void qty across remaining batch slices accurately across partial voids', () => {
    const res = allocateSaleItemBatchesForVoid(
      [
        {
          saleItemBatchId: 'sib-1',
          batchId: 'b1',
          qtySold: 5,
          alreadyVoidedQty: 3,
          unitCost: 10000,
        },
        {
          saleItemBatchId: 'sib-2',
          batchId: 'b2',
          qtySold: 5,
          alreadyVoidedQty: 0,
          unitCost: 15000,
        },
      ],
      4,
    );

    expect(res.lines).toHaveLength(2);
    expect(res.lines[0]?.qtyVoided).toBe(2);
    expect(res.lines[0]?.nextVoidedQty).toBe(5);
    expect(res.lines[1]?.qtyVoided).toBe(2);
    expect(res.lines[1]?.nextVoidedQty).toBe(2);
    // 2*10,000 + 2*15,000 = 50,000 -> 5,000,000 cents
    expect(res.totalCostCents).toBe(5000000);
  });
});
