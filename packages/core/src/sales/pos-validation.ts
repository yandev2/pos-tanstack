import { ERROR_CODE, PRODUCT_TYPE, type ProductType } from '@repo/contracts';
import { DomainError } from '../common/errors.js';
import { toCents } from '../common/money.js';

export interface BatchCandidate {
  readonly id: string;
  readonly batchCode: string;
  readonly remainingQty: number;
  readonly unitCost: number;
  readonly sellingPrice?: number;
}

export interface BatchAllocationResult {
  readonly batchId: string;
  readonly batchCode: string;
  readonly qtyTaken: number;
  readonly unitCost: number;
  readonly sellingPrice: number;
  readonly totalCostCents: number;
}

export function assertValidProductQty(productType: ProductType, qty: number, name: string): void {
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      `Kuantitas '${name}' harus lebih dari 0.`,
    );
  }
  if (productType === PRODUCT_TYPE.BibitSawit && !Number.isInteger(qty)) {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      `Kuantitas Bibit Sawit '${name}' harus bilangan bulat (Pokok/Polybag).`,
    );
  }
}

function formatValidationQty(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : qty.toFixed(3).replace(/\.?0+$/, '');
}

/**
 * Mengalokasikan stok batch untuk 1 item penjualan:
 * - Jika `preferredBatchId` dipilih (mis. kelompok umur sawit), potong langsung dari batch tsb.
 * - Jika tidak, terapkan FIFO ketat dari batch tertua (mis. modal Rp 10.000 habis dulu baru Rp 15.000).
 */
export function allocateBatchesForSaleItem(
  batchesOldestFirst: readonly BatchCandidate[],
  requestedQty: number,
  preferredBatchId?: string | null,
): { readonly allocations: readonly BatchAllocationResult[]; readonly totalCogsCents: number } {
  if (preferredBatchId) {
    const target = batchesOldestFirst.find((b) => b.id === preferredBatchId);
    if (!target) {
      throw new DomainError(
        ERROR_CODE.NotFound,
        404,
        'Kelompok batch yang dipilih tidak ditemukan atau tidak aktif.',
      );
    }
    if (target.remainingQty <= 1e-9) {
      throw new DomainError(
        ERROR_CODE.InsufficientStock,
        422,
        `Stok batch ${target.batchCode} sudah habis (tersisa 0). Pilih mode FIFO Otomatis atau batch lain.`,
      );
    }
    if (target.remainingQty + 1e-9 < requestedQty) {
      throw new DomainError(
        ERROR_CODE.InsufficientStock,
        422,
        `Stok batch ${target.batchCode} tersisa ${formatValidationQty(target.remainingQty)}, tidak mencukupi untuk qty ${formatValidationQty(requestedQty)}.`,
      );
    }
    const costCents = Math.round(requestedQty * toCents(target.unitCost));
    return {
      allocations: [
        {
          batchId: target.id,
          batchCode: target.batchCode,
          qtyTaken: requestedQty,
          unitCost: target.unitCost,
          sellingPrice: target.sellingPrice ?? 0,
          totalCostCents: costCents,
        },
      ],
      totalCogsCents: costCents,
    };
  }

  let remainingToTake = requestedQty;
  const allocations: BatchAllocationResult[] = [];
  let totalCogsCents = 0;

  for (const batch of batchesOldestFirst) {
    if (remainingToTake <= 1e-9) break;
    if (batch.remainingQty <= 1e-9) continue;

    const take = Math.min(batch.remainingQty, remainingToTake);
    const costCents = Math.round(take * toCents(batch.unitCost));
    allocations.push({
      batchId: batch.id,
      batchCode: batch.batchCode,
      qtyTaken: take,
      unitCost: batch.unitCost,
      sellingPrice: batch.sellingPrice ?? 0,
      totalCostCents: costCents,
    });
    totalCogsCents += costCents;
    remainingToTake -= take;
  }

  if (remainingToTake > 1e-9) {
    throw new DomainError(
      ERROR_CODE.InsufficientStock,
      422,
      `Stok gabungan batch tidak mencukupi: masih kurang ${formatValidationQty(remainingToTake)} unit.`,
    );
  }

  return { allocations, totalCogsCents };
}

export interface PricedAllocationGroup {
  readonly unitPriceCents: number;
  readonly qty: number;
  readonly subtotalCents: number;
  readonly totalCogsCents: number;
  readonly allocations: readonly BatchAllocationResult[];
}

/**
 * Groups FIFO batch allocations by selling price so that if one cart item spans
 * batches with different selling prices, each price tier produces a clean sale line.
 */
export function groupAllocationsBySellingPrice(
  allocations: readonly BatchAllocationResult[],
  fallbackSellingPriceCents: number,
  overrideUnitPriceCents?: number,
): readonly PricedAllocationGroup[] {
  const groups = new Map<
    number,
    {
      unitPriceCents: number;
      qty: number;
      totalCogsCents: number;
      allocations: BatchAllocationResult[];
    }
  >();

  for (const alloc of allocations) {
    const tierPriceCents =
      overrideUnitPriceCents !== undefined
        ? overrideUnitPriceCents
        : alloc.sellingPrice > 0
          ? toCents(alloc.sellingPrice)
          : fallbackSellingPriceCents;

    const existing = groups.get(tierPriceCents);
    if (existing) {
      existing.qty += alloc.qtyTaken;
      existing.totalCogsCents += alloc.totalCostCents;
      existing.allocations.push(alloc);
    } else {
      groups.set(tierPriceCents, {
        unitPriceCents: tierPriceCents,
        qty: alloc.qtyTaken,
        totalCogsCents: alloc.totalCostCents,
        allocations: [alloc],
      });
    }
  }

  return Array.from(groups.values()).map((g) => ({
    unitPriceCents: g.unitPriceCents,
    qty: g.qty,
    subtotalCents: Math.round(g.qty * g.unitPriceCents),
    totalCogsCents: g.totalCogsCents,
    allocations: g.allocations,
  }));
}

export function computeSimpleProfitCents(
  sellingSubtotalCents: number,
  purchaseCostCents: number,
): number {
  return sellingSubtotalCents - purchaseCostCents;
}

export interface VoidBatchCandidate {
  readonly saleItemBatchId: string;
  readonly batchId: string;
  readonly qtySold: number;
  readonly alreadyVoidedQty: number;
  readonly unitCost: number;
}

export interface VoidBatchAllocationResult {
  readonly saleItemBatchId: string;
  readonly batchId: string;
  readonly qtyVoided: number;
  readonly nextVoidedQty: number;
  readonly unitCost: number;
  readonly totalCostCents: number;
}

export function allocateSaleItemBatchesForVoid(
  allocations: readonly VoidBatchCandidate[],
  requestedVoidQty: number,
): { readonly lines: readonly VoidBatchAllocationResult[]; readonly totalCostCents: number } {
  let remaining = requestedVoidQty;
  const lines: VoidBatchAllocationResult[] = [];
  let totalCostCents = 0;

  for (const alloc of allocations) {
    if (remaining <= 1e-9) break;
    const available = Math.max(0, alloc.qtySold - alloc.alreadyVoidedQty);
    if (available <= 1e-9) continue;

    const take = Math.min(available, remaining);
    const costCents = Math.round(take * toCents(alloc.unitCost));
    lines.push({
      saleItemBatchId: alloc.saleItemBatchId,
      batchId: alloc.batchId,
      qtyVoided: take,
      nextVoidedQty: alloc.alreadyVoidedQty + take,
      unitCost: alloc.unitCost,
      totalCostCents: costCents,
    });
    totalCostCents += costCents;
    remaining -= take;
  }

  return { lines, totalCostCents };
}
