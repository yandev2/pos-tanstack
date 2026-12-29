import {
  ERROR_CODE,
  PRODUCT_TYPE,
  STOCK_MOVEMENT_TYPE,
  type CreateStockInboundInput,
} from '@repo/contracts';
import {
  inboundEntries,
  inboundItems,
  productBatches,
  products,
  stockMovements,
  type DbClient,
} from '@repo/db';
import { and, desc, eq, exists, gte, inArray, lte } from 'drizzle-orm';
import { DomainError } from '../common/errors.js';
import { fromCentsToDecimal, toCents } from '../common/money.js';
import { nextDocumentNumber } from '../common/sequence.js';
import { computePlantedAtFromAgeMonths } from './batch-engine.js';
import { syncProductActiveFifoPrices } from './fifo-sync.js';

function toIsoDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export interface InboundListItem {
  readonly id: string;
  readonly inboundNumber: string;
  readonly supplierType: string;
  readonly supplierName: string;
  readonly inboundDate: string;
  readonly totalAmount: string | null;
  readonly notes: string | null;
  readonly productIds: readonly string[];
  readonly itemSummary: string;
  readonly totalQty: string;
  readonly createdAt: string;
}

export interface InboundServiceContract {
  listInbound(options: {
    readonly includeCost: boolean;
    readonly supplierType?: string;
    readonly productId?: string;
    readonly startDate?: string;
    readonly endDate?: string;
    readonly limit?: number;
    readonly offset?: number;
  }): Promise<readonly InboundListItem[]>;
  createStockInbound(
    input: CreateStockInboundInput,
    userId: string,
  ): Promise<{
    readonly inbound: typeof inboundEntries.$inferSelect;
    readonly batchCount: number;
  }>;
}

export function createInboundService(db: DbClient): InboundServiceContract {
  return {
    async listInbound(options) {
      const limit = Math.min(200, Math.max(1, options.limit ?? 50));
      const offset = Math.max(0, options.offset ?? 0);

      const conditions = [];
      if (options.supplierType) {
        conditions.push(eq(inboundEntries.supplierType, options.supplierType));
      }
      if (options.startDate) {
        conditions.push(gte(inboundEntries.inboundDate, options.startDate));
      }
      if (options.endDate) {
        conditions.push(lte(inboundEntries.inboundDate, options.endDate));
      }
      if (options.productId) {
        conditions.push(
          exists(
            db
              .select({ id: inboundItems.id })
              .from(inboundItems)
              .where(
                and(
                  eq(inboundItems.inboundId, inboundEntries.id),
                  eq(inboundItems.productId, options.productId),
                ),
              ),
          ),
        );
      }

      const entries = await db
        .select()
        .from(inboundEntries)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(inboundEntries.inboundDate), desc(inboundEntries.createdAt))
        .limit(limit)
        .offset(offset);

      if (entries.length === 0) return [];

      const ids = entries.map((e) => e.id);
      const items = await db
        .select()
        .from(inboundItems)
        .where(inArray(inboundItems.inboundId, ids));

      const itemsByInbound = new Map<string, (typeof inboundItems.$inferSelect)[]>();
      for (const item of items) {
        const list = itemsByInbound.get(item.inboundId) ?? [];
        list.push(item);
        itemsByInbound.set(item.inboundId, list);
      }

      return entries.map((entry) => {
        const entryItems = itemsByInbound.get(entry.id) ?? [];
        const totalQty = entryItems.reduce((sum, i) => sum + Number(i.qty), 0);
        const summary = entryItems
          .map((i) => `${i.productNameSnapshot} (${Number(i.qty)} ${i.unitSnapshot})`)
          .join(', ');

        return {
          id: entry.id,
          inboundNumber: entry.inboundNumber,
          supplierType: entry.supplierType,
          supplierName: entry.supplierName,
          inboundDate: entry.inboundDate,
          totalAmount: options.includeCost ? entry.totalAmount : null,
          notes: entry.notes,
          productIds: Array.from(new Set(entryItems.map((i) => i.productId))),
          itemSummary: summary || '-',
          totalQty: totalQty.toFixed(3),
          createdAt: entry.createdAt.toISOString(),
        };
      });
    },

    async createStockInbound(input, userId) {
      return db.transaction(async (tx) => {
        const uniqueProductIds = Array.from(new Set(input.items.map((i) => i.productId)));
        const productRows = await tx
          .select()
          .from(products)
          .where(inArray(products.id, uniqueProductIds));

        const productById = new Map(productRows.map((p) => [p.id, p]));
        for (const item of input.items) {
          const prod = productById.get(item.productId);
          if (!prod || !prod.isActive) {
            throw new DomainError(
              ERROR_CODE.NotFound,
              404,
              `Produk (${item.productId}) tidak ditemukan atau tidak aktif.`,
            );
          }
          if (prod.productType === PRODUCT_TYPE.BibitSawit && !Number.isInteger(item.qty)) {
            throw new DomainError(
              ERROR_CODE.ValidationError,
              400,
              `Kuantitas barang masuk '${prod.name}' harus bilangan bulat.`,
            );
          }
        }

        let totalAmountCents = 0;
        for (const item of input.items) {
          totalAmountCents += Math.round(item.qty * toCents(item.unitCost));
        }

        const docNumber = await nextDocumentNumber(tx, 'INBOUND', 'BM', input.inboundDate);
        const cleanSupplierName = input.supplierName.trim();

        const [createdInbound] = await tx
          .insert(inboundEntries)
          .values({
            inboundNumber: docNumber,
            supplierType: input.supplierType,
            supplierName: cleanSupplierName,
            inboundDate: input.inboundDate,
            totalAmount: fromCentsToDecimal(totalAmountCents),
            notes: input.notes?.trim() || null,
            createdBy: userId,
          })
          .returning();

        if (!createdInbound) {
          throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal menyimpan barang masuk.');
        }

        const receivedDateObj = new Date(`${input.inboundDate}T00:00:00.000Z`);

        for (const [idx, item] of input.items.entries()) {
          const prod = productById.get(item.productId);
          if (!prod) continue;

          let resolvedPlantedAt: string | null = null;
          if (prod.productType === PRODUCT_TYPE.BibitSawit) {
            if (item.plantedAt) {
              resolvedPlantedAt = item.plantedAt;
            } else if (item.ageMonthsAtReceipt !== undefined) {
              resolvedPlantedAt = toIsoDateOnly(
                computePlantedAtFromAgeMonths(receivedDateObj, item.ageMonthsAtReceipt),
              );
            } else {
              resolvedPlantedAt = input.inboundDate;
            }
          }

          const batchCode =
            item.batchCode?.trim() || `${docNumber}-B${String(idx + 1).padStart(2, '0')}`;
          const subtotalCents = Math.round(item.qty * toCents(item.unitCost));

          const [createdItem] = await tx
            .insert(inboundItems)
            .values({
              inboundId: createdInbound.id,
              productId: prod.id,
              productNameSnapshot: prod.name,
              unitSnapshot: prod.baseUnit,
              qty: item.qty.toFixed(3),
              unitCost: item.unitCost.toFixed(2),
              sellingPrice: item.sellingPrice.toFixed(2),
              subtotal: fromCentsToDecimal(subtotalCents),
              batchCode,
              plantedAt: resolvedPlantedAt,
            })
            .returning();

          const [createdBatch] = await tx
            .insert(productBatches)
            .values({
              productId: prod.id,
              batchCode,
              sourceType: input.supplierType,
              supplierName: cleanSupplierName,
              inboundItemId: createdItem?.id ?? null,
              receivedAt: input.inboundDate,
              plantedAt: resolvedPlantedAt,
              initialQty: item.qty.toFixed(3),
              remainingQty: item.qty.toFixed(3),
              unitCost: item.unitCost.toFixed(2),
              sellingPrice: item.sellingPrice.toFixed(2),
              notes: item.notes?.trim() || null,
              isActive: true,
            })
            .returning();

          const isFirstActiveStock = Number(prod.stockQty) <= 0;
          const newStockQty = Number(prod.stockQty) + item.qty;
          prod.stockQty = newStockQty.toFixed(3);

          await tx
            .update(products)
            .set({
              stockQty: newStockQty.toFixed(3),
              ...(isFirstActiveStock
                ? {
                    lastPurchasePrice: item.unitCost.toFixed(2),
                    sellingPrice: item.sellingPrice.toFixed(2),
                  }
                : {}),
              updatedAt: new Date(),
            })
            .where(eq(products.id, prod.id));

          await syncProductActiveFifoPrices(tx, prod.id);

          await tx.insert(stockMovements).values({
            productId: prod.id,
            batchId: createdBatch?.id ?? null,
            movementType: STOCK_MOVEMENT_TYPE.Inbound,
            qtyDelta: item.qty.toFixed(3),
            balanceAfter: newStockQty.toFixed(3),
            unitCost: item.unitCost.toFixed(2),
            referenceType: `INBOUND_${input.supplierType}`,
            referenceId: createdInbound.id,
            notes:
              item.notes?.trim() ||
              `Barang masuk ${docNumber} [${input.supplierType}: ${cleanSupplierName}] (${batchCode})`,
            createdBy: userId,
          });
        }

        return {
          inbound: createdInbound,
          batchCount: input.items.length,
        };
      });
    },
  };
}
