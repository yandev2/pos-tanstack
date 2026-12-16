import { BATCH_AGE_STATUS } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import {
  allocateFifoBatches,
  computePlantedAtFromAgeMonths,
  evaluateSeedlingBatchAgeStatus,
} from './batch-engine.js';

describe('Sawit Age-Group & FIFO Pupuk Batch Engine', () => {
  it('computes plantedAt from 16-month entry age and detects OVER_AGE 2 months later', () => {
    const receivedAt = new Date('2026-10-01T00:00:00.000Z');
    const plantedAt = computePlantedAtFromAgeMonths(receivedAt, 16);

    // At entry date -> 16 months (NEAR_OVER_AGE when max is 18)
    const atEntry = evaluateSeedlingBatchAgeStatus({
      plantedAt,
      maxAgeMonths: 18,
      now: receivedAt,
    });
    expect(atEntry.currentAgeMonths).toBe(16);
    expect(atEntry.status).toBe(BATCH_AGE_STATUS.NearOverAge);

    // 2 months later -> 18 months (OVER_AGE)
    const twoMonthsLater = new Date('2026-12-01T00:00:00.000Z');
    const later = evaluateSeedlingBatchAgeStatus({
      plantedAt,
      maxAgeMonths: 18,
      now: twoMonthsLater,
    });
    expect(later.currentAgeMonths).toBe(18);
    expect(later.status).toBe(BATCH_AGE_STATUS.OverAge);
  });

  it('allocates FIFO fertilizer batches accurately across Rp 10.000 and Rp 15.000 costs', () => {
    const result = allocateFifoBatches(
      [
        { batchId: 1, remainingQty: 10, unitCost: 10000 },
        { batchId: 2, remainingQty: 20, unitCost: 15000 },
      ],
      15,
    );

    expect(result.allocations).toEqual([
      { batchId: 1, qtyTaken: 10, unitCost: 10000, lineCost: 100000 },
      { batchId: 2, qtyTaken: 5, unitCost: 15000, lineCost: 75000 },
    ]);
    expect(result.totalCost).toBe(175000);
  });
});
