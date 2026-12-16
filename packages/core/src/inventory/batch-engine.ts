import { BATCH_AGE_STATUS, type BatchAgeStatus } from '@repo/contracts';

/**
 * Computes `plantedAt` from `receivedAt` minus `ageMonthsAtEntry`.
 */
export function computePlantedAtFromAgeMonths(receivedAt: Date, ageMonthsAtEntry: number): Date {
  const safeMonths = Math.max(0, Math.trunc(ageMonthsAtEntry));
  const result = new Date(receivedAt.getTime());
  result.setUTCMonth(result.getUTCMonth() - safeMonths);
  return result;
}

/**
 * Calculates elapsed age in whole months between `plantedAt` and `now`.
 */
export function calculateAgeMonths(plantedAt: Date, now: Date = new Date()): number {
  const years = now.getUTCFullYear() - plantedAt.getUTCFullYear();
  const months = now.getUTCMonth() - plantedAt.getUTCMonth();
  let total = years * 12 + months;
  if (now.getUTCDate() < plantedAt.getUTCDate()) {
    total -= 1;
  }
  return Math.max(0, total);
}

/**
 * Evaluates palm seedling batch readiness (`READY`, `NEAR_OVER_AGE`, `OVER_AGE`).
 */
export function evaluateSeedlingBatchAgeStatus(params: {
  readonly plantedAt: Date | null;
  readonly maxAgeMonths: number | null;
  readonly now?: Date;
  readonly warningWindowMonths?: number;
}): { readonly currentAgeMonths: number | null; readonly status: BatchAgeStatus } {
  if (!params.plantedAt || !params.maxAgeMonths || params.maxAgeMonths <= 0) {
    return { currentAgeMonths: null, status: BATCH_AGE_STATUS.NotApplicable };
  }
  const currentAgeMonths = calculateAgeMonths(params.plantedAt, params.now ?? new Date());
  const warningWindow = params.warningWindowMonths ?? 2;

  if (currentAgeMonths >= params.maxAgeMonths) {
    return { currentAgeMonths, status: BATCH_AGE_STATUS.OverAge };
  }
  if (currentAgeMonths >= params.maxAgeMonths - warningWindow) {
    return { currentAgeMonths, status: BATCH_AGE_STATUS.NearOverAge };
  }
  return { currentAgeMonths, status: BATCH_AGE_STATUS.Ready };
}

export interface FifoBatchInput {
  readonly batchId: number;
  readonly remainingQty: number;
  readonly unitCost: number;
}

export interface FifoAllocationLine {
  readonly batchId: number;
  readonly qtyTaken: number;
  readonly unitCost: number;
  readonly lineCost: number;
}

/**
 * Pure FIFO batch allocator for fertilizer & seedling cost accuracy
 * (e.g. Batch 1 @ Rp 10.000 exhausted before Batch 2 @ Rp 15.000).
 */
export function allocateFifoBatches(
  batchesOldestFirst: readonly FifoBatchInput[],
  requestedQty: number,
): { readonly allocations: FifoAllocationLine[]; readonly totalCost: number } {
  if (requestedQty <= 0) {
    return { allocations: [], totalCost: 0 };
  }

  let remainingToTake = requestedQty;
  const allocations: FifoAllocationLine[] = [];
  let totalCost = 0;

  for (const batch of batchesOldestFirst) {
    if (remainingToTake <= 0) break;
    if (batch.remainingQty <= 0) continue;

    const take = Math.min(batch.remainingQty, remainingToTake);
    const lineCost = Math.round(take * batch.unitCost * 100) / 100;
    allocations.push({
      batchId: batch.batchId,
      qtyTaken: take,
      unitCost: batch.unitCost,
      lineCost,
    });
    totalCost += lineCost;
    remainingToTake -= take;
  }

  if (remainingToTake > 1e-9) {
    throw new Error(
      `INSUFFICIENT_STOCK: kurang ${remainingToTake} unit dari total batch tersedia.`,
    );
  }

  return {
    allocations,
    totalCost: Math.round(totalCost * 100) / 100,
  };
}
