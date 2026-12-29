import {
  ERROR_CODE,
  PRODUCT_TYPE,
  STOCK_MOVEMENT_TYPE,
  STOCK_OPNAME_REASON,
  SUPPLIER_TYPE,
  type CreateStockOpnameInput,
} from '@repo/contracts';
import {
  productBatches,
  products,
  stockMovements,
  stockOpnames,
  users,
  type DbClient,
} from '@repo/db';
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import { DomainError } from '../common/errors.js';
import { fromCentsToDecimal, toCents } from '../common/money.js';
import { nextDocumentNumber } from '../common/sequence.js';
import { syncProductActiveFifoPrices } from './fifo-sync.js';

const REASON_LABELS: Record<string, string> = {
  [STOCK_OPNAME_REASON.PhysicalCount]: 'Opname Rutin / Hitung Fisik',
  [STOCK_OPNAME_REASON.SeedlingDead]: 'Bibit Sawit Mati',
  [STOCK_OPNAME_REASON.OverAgeCull]: 'Afkir Bibit Over-Age',
  [STOCK_OPNAME_REASON.FertilizerDamaged]: 'Pupuk Rusak / Sobek / Susut',
  [STOCK_OPNAME_REASON.InternalUse]: 'Pemakaian Internal',
};

export interface OpnameListItem {
  readonly id: string;
  readonly opnameNumber: string;
  readonly opnameDate: string;
  readonly productId: string;
  readonly productName: string;
  readonly sku: string;
  readonly unit: string;
  readonly batchCode: string | null;
  readonly reason: string;
  readonly systemQty: string;
  readonly physicalQty: string;
  readonly qtyDelta: string;
  readonly unitCost: string | null;
  readonly totalValue: string | null;
  readonly notes: string | null;
  readonly createdByName: string | null;
  readonly createdAt: string;
}

export interface OpnameServiceContract {
  listOpnames(options: {
    readonly includeCost: boolean;
    readonly reason?: string;
    readonly productId?: string;
    readonly startDate?: string;
    readonly endDate?: string;
    readonly limit?: number;
    readonly offset?: number;
  }): Promise<readonly OpnameListItem[]>;
  createStockOpname(
    input: CreateStockOpnameInput,
    userId: string,
  ): Promise<typeof stockOpnames.$inferSelect>;
}

export function createOpnameService(db: DbClient): OpnameServiceContract {
  return {
    async listOpnames(options) {
      const limit = Math.min(200, Math.max(1, options.limit ?? 50));
      const offset = Math.max(0, options.offset ?? 0);

      const conditions = [];
      if (options.reason) {
        conditions.push(eq(stockOpnames.reason, options.reason));
      }
      if (options.productId) {
        conditions.push(eq(stockOpnames.productId, options.productId));
      }
      if (options.startDate) {
        conditions.push(gte(stockOpnames.opnameDate, options.startDate));
      }
      if (options.endDate) {
        conditions.push(lte(stockOpnames.opnameDate, options.endDate));
      }

      const rows = await db
        .select({
          id: stockOpnames.id,
          opnameNumber: stockOpnames.opnameNumber,
          opnameDate: stockOpnames.opnameDate,
          productId: stockOpnames.productId,
          productName: products.name,
          sku: products.sku,
          unit: products.baseUnit,
          batchCode: productBatches.batchCode,
          reason: stockOpnames.reason,
          systemQty: stockOpnames.systemQty,
          physicalQty: stockOpnames.physicalQty,
          qtyDelta: stockOpnames.qtyDelta,
          unitCost: stockOpnames.unitCost,
          totalValue: stockOpnames.totalValue,
          notes: stockOpnames.notes,
          createdByName: users.name,
          createdAt: stockOpnames.createdAt,
        })
        .from(stockOpnames)
        .innerJoin(products, eq(stockOpnames.productId, products.id))
        .leftJoin(productBatches, eq(stockOpnames.batchId, productBatches.id))
        .leftJoin(users, eq(stockOpnames.createdBy, users.id))
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(stockOpnames.opnameDate), desc(stockOpnames.createdAt))
        .limit(limit)
        .offset(offset);

      return rows.map((r) => ({
        id: r.id,
        opnameNumber: r.opnameNumber,
        opnameDate: r.opnameDate,
        productId: r.productId,
        productName: r.productName,
        sku: r.sku,
        unit: r.unit,
        batchCode: r.batchCode,
        reason: r.reason,
        systemQty: r.systemQty,
        physicalQty: r.physicalQty,
        qtyDelta: r.qtyDelta,
        unitCost: options.includeCost ? r.unitCost : null,
        totalValue: options.includeCost ? r.totalValue : null,
        notes: r.notes,
        createdByName: r.createdByName ?? null,
        createdAt: r.createdAt.toISOString(),
      }));
    },

    async createStockOpname(input, userId) {
      return db.transaction(async (tx) => {
        const [product] = await tx
          .select()
          .from(products)
          .where(eq(products.id, input.productId))
          .limit(1);

        if (!product) {
          throw new DomainError(ERROR_CODE.NotFound, 404, 'Produk tidak ditemukan.');
        }

        if (
          product.productType === PRODUCT_TYPE.BibitSawit &&
          !Number.isInteger(input.physicalStock)
        ) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            'Stok fisik Bibit Sawit harus bilangan bulat.',
          );
        }

        let targetBatch: typeof productBatches.$inferSelect | undefined;
        if (input.batchId) {
          const [foundBatch] = await tx
            .select()
            .from(productBatches)
            .where(eq(productBatches.id, input.batchId))
            .limit(1);
          if (!foundBatch || foundBatch.productId !== product.id) {
            throw new DomainError(
              ERROR_CODE.NotFound,
              404,
              'Batch produk tidak ditemukan untuk produk yang dipilih.',
            );
          }
          targetBatch = foundBatch;
        } else {
          const batches = await tx
            .select()
            .from(productBatches)
            .where(and(eq(productBatches.productId, product.id), eq(productBatches.isActive, true)))
            .orderBy(asc(productBatches.receivedAt), asc(productBatches.createdAt));

          if (batches.length === 1) {
            targetBatch = batches[0];
          } else if (batches.length > 1) {
            throw new DomainError(
              ERROR_CODE.ValidationError,
              400,
              'Produk memiliki beberapa batch aktif. Pilih batch spesifik yang diopname.',
            );
          }
        }

        const opnameNumber = await nextDocumentNumber(tx, 'OPNAME', 'OPN', input.opnameDate);

        if (!targetBatch) {
          const systemQty = Number(product.stockQty);
          const qtyDelta = input.physicalStock - systemQty;
          if (Math.abs(qtyDelta) < 1e-9) {
            throw new DomainError(
              ERROR_CODE.ValidationError,
              400,
              'Stok fisik sama dengan stok sistem (selisih 0). Tidak ada perubahan stok.',
            );
          }

          const unitCost = Number(product.lastPurchasePrice);
          const valueCents = Math.round(Math.abs(qtyDelta) * toCents(unitCost));

          let createdBatchId: string | null = null;
          if (input.physicalStock > 0) {
            const [newBatch] = await tx
              .insert(productBatches)
              .values({
                productId: product.id,
                batchCode: `${opnameNumber}-B01`,
                sourceType: SUPPLIER_TYPE.Internal,
                supplierName: 'Hasil Opname Stok',
                receivedAt: input.opnameDate,
                plantedAt:
                  product.productType === PRODUCT_TYPE.BibitSawit ? input.opnameDate : null,
                initialQty: input.physicalStock.toFixed(3),
                remainingQty: input.physicalStock.toFixed(3),
                unitCost: unitCost.toFixed(2),
                sellingPrice: product.sellingPrice,
                notes: input.notes?.trim() || 'Batch terbentuk dari opname stok',
                isActive: true,
              })
              .returning();
            createdBatchId = newBatch?.id ?? null;
          }

          await tx
            .update(products)
            .set({
              stockQty: input.physicalStock.toFixed(3),
              updatedAt: new Date(),
            })
            .where(eq(products.id, product.id));

          const [createdOpname] = await tx
            .insert(stockOpnames)
            .values({
              opnameNumber,
              opnameDate: input.opnameDate,
              productId: product.id,
              batchId: createdBatchId,
              reason: input.reason,
              systemQty: systemQty.toFixed(3),
              physicalQty: input.physicalStock.toFixed(3),
              qtyDelta: qtyDelta.toFixed(3),
              unitCost: unitCost.toFixed(2),
              totalValue: fromCentsToDecimal(valueCents),
              notes: input.notes?.trim() || null,
              createdBy: userId,
            })
            .returning();

          if (!createdOpname) {
            throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal menyimpan opname stok.');
          }

          await tx.insert(stockMovements).values({
            productId: product.id,
            batchId: createdBatchId,
            movementType: STOCK_MOVEMENT_TYPE.Opname,
            qtyDelta: qtyDelta.toFixed(3),
            balanceAfter: input.physicalStock.toFixed(3),
            unitCost: unitCost.toFixed(2),
            referenceType: 'STOCK_OPNAME',
            referenceId: createdOpname.id,
            notes: input.notes?.trim() || REASON_LABELS[input.reason] || input.reason,
            createdBy: userId,
          });

          await syncProductActiveFifoPrices(tx, product.id);
          return createdOpname;
        }

        const systemBatchQty = Number(targetBatch.remainingQty);
        const qtyDelta = input.physicalStock - systemBatchQty;
        if (Math.abs(qtyDelta) < 1e-9) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            `Stok fisik batch ${targetBatch.batchCode} sudah sama dengan stok sistem (${targetBatch.remainingQty}).`,
          );
        }

        const nextProductStock = Math.max(0, Number(product.stockQty) + qtyDelta);
        const unitCostCents = toCents(targetBatch.unitCost);
        const valueCents = Math.round(Math.abs(qtyDelta) * unitCostCents);

        await tx
          .update(productBatches)
          .set({
            remainingQty: input.physicalStock.toFixed(3),
            updatedAt: new Date(),
          })
          .where(eq(productBatches.id, targetBatch.id));

        await tx
          .update(products)
          .set({
            stockQty: nextProductStock.toFixed(3),
            updatedAt: new Date(),
          })
          .where(eq(products.id, product.id));

        const [createdOpname] = await tx
          .insert(stockOpnames)
          .values({
            opnameNumber,
            opnameDate: input.opnameDate,
            productId: product.id,
            batchId: targetBatch.id,
            reason: input.reason,
            systemQty: systemBatchQty.toFixed(3),
            physicalQty: input.physicalStock.toFixed(3),
            qtyDelta: qtyDelta.toFixed(3),
            unitCost: targetBatch.unitCost,
            totalValue: fromCentsToDecimal(valueCents),
            notes: input.notes?.trim() || null,
            createdBy: userId,
          })
          .returning();

        if (!createdOpname) {
          throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal menyimpan opname stok.');
        }

        const reasonLabel = REASON_LABELS[input.reason] ?? input.reason;
        await tx.insert(stockMovements).values({
          productId: product.id,
          batchId: targetBatch.id,
          movementType: STOCK_MOVEMENT_TYPE.Opname,
          qtyDelta: qtyDelta.toFixed(3),
          balanceAfter: nextProductStock.toFixed(3),
          unitCost: targetBatch.unitCost,
          referenceType: 'STOCK_OPNAME',
          referenceId: createdOpname.id,
          notes: input.notes?.trim() || `${reasonLabel} (${targetBatch.batchCode})`,
          createdBy: userId,
        });

        await syncProductActiveFifoPrices(tx, product.id);
        return createdOpname;
      });
    },
  };
}
