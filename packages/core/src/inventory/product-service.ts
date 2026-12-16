import {
  BATCH_AGE_STATUS,
  ERROR_CODE,
  PRODUCT_TYPE,
  STOCK_MOVEMENT_TYPE,
  SUPPLIER_TYPE,
  type BatchAgeStatus,
  type CreateProductInput,
  type ProductListQuery,
  type UpdateProductInput,
} from '@repo/contracts';
import { productBatches, products, stockMovements, type DbClient } from '@repo/db';
import { and, asc, desc, eq, gt, ilike, inArray, or } from 'drizzle-orm';
import { DomainError } from '../common/errors.js';
import type { MediaCleanupObserver } from '../common/media-cleanup-observer.js';
import { normalizeHighlights, sanitizeRichHtml } from '../common/sanitize-html.js';
import { queryVoidItemsReport, type VoidListResponse } from '../sales/sales-service.js';
import { evaluateSeedlingBatchAgeStatus } from './batch-engine.js';

export interface ActiveBatchSummary {
  readonly id: string;
  readonly batchCode: string;
  readonly sourceType: string;
  readonly supplierName: string | null;
  readonly receivedAt: string;
  readonly plantedAt: string | null;
  readonly remainingQty: string;
  readonly unitCost: string | null;
  readonly sellingPrice: string;
  readonly currentAgeMonths: number | null;
  readonly ageStatus: BatchAgeStatus;
}

export interface ProductListItem {
  readonly id: string;
  readonly sku: string;
  readonly slug: string;
  readonly name: string;
  readonly productType: string;
  readonly baseUnit: string;
  readonly retailUnitName: string | null;
  readonly retailConversionFactor: string | null;
  readonly maxAgeMonths: number | null;
  readonly stockQty: string;
  readonly minStock: string;
  readonly lastPurchasePrice: string | null;
  readonly sellingPrice: string;
  readonly unitProfit: string | null;
  readonly activeBatchCount: number;
  readonly minPurchasePrice: string | null;
  readonly maxPurchasePrice: string | null;
  readonly minSellingPrice: string;
  readonly maxSellingPrice: string;
  readonly activeBatches: readonly ActiveBatchSummary[];
  readonly compareAtPrice: string | null;
  readonly badgeLabel: string | null;
  readonly shortDescription: string | null;
  readonly descriptionHtml: string | null;
  readonly specificationsHtml: string | null;
  readonly careInstructionsHtml: string | null;
  readonly highlights: readonly string[];
  readonly videoUrl: string | null;
  readonly imageUrl: string | null;
  readonly secondaryImageUrl: string | null;
  readonly showOnWeb: boolean;
  readonly isFeatured: boolean;
  readonly hasMentoringBenefit: boolean;
  readonly mentoringDurationMonths: number;
  readonly mentoringMinQty: string;
  readonly isActive: boolean;
}

export interface EnrichedBatchItem {
  readonly id: string;
  readonly batchCode: string;
  readonly sourceType: string;
  readonly supplierName: string | null;
  readonly receivedAt: string;
  readonly plantedAt: string | null;
  readonly initialQty: string;
  readonly remainingQty: string;
  readonly unitCost: string | null;
  readonly sellingPrice: string;
  readonly unitProfit: string | null;
  readonly currentAgeMonths: number | null;
  readonly ageStatus: BatchAgeStatus;
  readonly notes: string | null;
}

export interface ProductDetailWithBatches extends ProductListItem {
  readonly batches: readonly EnrichedBatchItem[];
}

export interface OverAgeAlertItem {
  readonly batchId: string;
  readonly batchCode: string;
  readonly productId: string;
  readonly productName: string;
  readonly plantedAt: string;
  readonly maxAgeMonths: number;
  readonly currentAgeMonths: number;
  readonly ageStatus: BatchAgeStatus;
  readonly remainingQty: string;
}

export interface ProductServiceContract {
  listProducts(
    query: ProductListQuery,
    options: { readonly includeCost: boolean },
  ): Promise<readonly ProductListItem[]>;
  getProductWithBatches(
    id: string,
    options: { readonly includeCost: boolean; readonly now?: Date | undefined },
  ): Promise<ProductDetailWithBatches>;
  createProduct(
    input: CreateProductInput,
    userId?: string | null,
  ): Promise<typeof products.$inferSelect>;
  updateProduct(id: string, input: UpdateProductInput): Promise<typeof products.$inferSelect>;
  listStockMovements(
    productId: string,
    limit?: number,
  ): Promise<readonly (typeof stockMovements.$inferSelect)[]>;
  listVoidItems(
    productId: string,
    options: { readonly includeCost: boolean; readonly limit?: number },
  ): Promise<VoidListResponse>;
  listOverAgeAlerts(now?: Date): Promise<readonly OverAgeAlertItem[]>;
}

function assertValidMentoringConfig(params: {
  readonly hasMentoringBenefit: boolean;
  readonly durationMonths: number;
  readonly minQty: number;
}): void {
  if (!params.hasMentoringBenefit) return;
  if (!Number.isInteger(params.durationMonths) || params.durationMonths < 1) {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      'Durasi benefit pendampingan minimal 1 bulan.',
    );
  }
  if (!Number.isFinite(params.minQty) || params.minQty <= 0) {
    throw new DomainError(
      ERROR_CODE.ValidationError,
      400,
      'Minimal pembelian untuk benefit pendampingan harus lebih dari 0.',
    );
  }
}

function toActiveBatchSummary(
  b: typeof productBatches.$inferSelect,
  product: typeof products.$inferSelect,
  includeCost: boolean,
  now: Date,
): ActiveBatchSummary {
  const plantedDate = b.plantedAt ? new Date(`${b.plantedAt}T00:00:00.000Z`) : null;
  const ageEval =
    product.productType === PRODUCT_TYPE.BibitSawit
      ? evaluateSeedlingBatchAgeStatus({
          plantedAt: plantedDate,
          maxAgeMonths: product.maxAgeMonths,
          now,
        })
      : { currentAgeMonths: null, status: BATCH_AGE_STATUS.NotApplicable };

  return {
    id: b.id,
    batchCode: b.batchCode,
    sourceType: b.sourceType,
    supplierName: b.supplierName,
    receivedAt: b.receivedAt,
    plantedAt: b.plantedAt,
    remainingQty: b.remainingQty,
    unitCost: includeCost ? b.unitCost : null,
    sellingPrice: b.sellingPrice,
    currentAgeMonths: ageEval.currentAgeMonths,
    ageStatus: ageEval.status,
  };
}

function toProductListItem(
  row: typeof products.$inferSelect,
  includeCost: boolean,
  activeBatchRows: readonly (typeof productBatches.$inferSelect)[] = [],
  now: Date = new Date(),
): ProductListItem {
  const fifoBatch = activeBatchRows[0];
  const effectiveBuy = fifoBatch ? fifoBatch.unitCost : row.lastPurchasePrice;
  const effectiveSell = fifoBatch ? fifoBatch.sellingPrice : row.sellingPrice;
  const unitProfit = Number(effectiveSell) - Number(effectiveBuy);

  let minBuy = effectiveBuy;
  let maxBuy = effectiveBuy;
  let minSell = effectiveSell;
  let maxSell = effectiveSell;

  if (activeBatchRows.length > 0) {
    const buyNums = activeBatchRows.map((b) => Number(b.unitCost));
    const sellNums = activeBatchRows.map((b) => Number(b.sellingPrice));
    minBuy = Math.min(...buyNums).toFixed(2);
    maxBuy = Math.max(...buyNums).toFixed(2);
    minSell = Math.min(...sellNums).toFixed(2);
    maxSell = Math.max(...sellNums).toFixed(2);
  }

  return {
    id: row.id,
    sku: row.sku,
    slug: row.slug,
    name: row.name,
    productType: row.productType,
    baseUnit: row.baseUnit,
    retailUnitName: row.retailUnitName,
    retailConversionFactor: row.retailConversionFactor,
    maxAgeMonths: row.maxAgeMonths,
    stockQty: row.stockQty,
    minStock: row.minStock,
    lastPurchasePrice: includeCost ? effectiveBuy : null,
    sellingPrice: effectiveSell,
    unitProfit: includeCost ? unitProfit.toFixed(2) : null,
    activeBatchCount: activeBatchRows.length,
    minPurchasePrice: includeCost ? minBuy : null,
    maxPurchasePrice: includeCost ? maxBuy : null,
    minSellingPrice: minSell,
    maxSellingPrice: maxSell,
    activeBatches: activeBatchRows.map((b) => toActiveBatchSummary(b, row, includeCost, now)),
    compareAtPrice: row.compareAtPrice,
    badgeLabel: row.badgeLabel,
    shortDescription: row.shortDescription,
    descriptionHtml: row.descriptionHtml,
    specificationsHtml: row.specificationsHtml,
    careInstructionsHtml: row.careInstructionsHtml,
    highlights: normalizeHighlights(row.highlightsJson),
    videoUrl: row.videoUrl,
    imageUrl: row.imageUrl,
    secondaryImageUrl: row.secondaryImageUrl,
    showOnWeb: row.showOnWeb,
    isFeatured: row.isFeatured,
    hasMentoringBenefit: row.hasMentoringBenefit,
    mentoringDurationMonths: row.mentoringDurationMonths,
    mentoringMinQty: row.mentoringMinQty,
    isActive: row.isActive,
  };
}

export function createProductService(
  db: DbClient,
  options?: { readonly mediaObserver?: MediaCleanupObserver },
): ProductServiceContract {
  const mediaObserver = options?.mediaObserver;
  return {
    async listProducts(query, options) {
      const conditions = [];
      if (query.productType) {
        conditions.push(eq(products.productType, query.productType));
      }
      if (query.activeOnly) {
        conditions.push(eq(products.isActive, true));
      }
      const q = query.search?.trim();
      if (q) {
        conditions.push(or(ilike(products.name, `%${q}%`), ilike(products.sku, `%${q}%`)));
      }

      const rows = await db
        .select()
        .from(products)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(asc(products.name));

      if (rows.length === 0) return [];

      const productIds = rows.map((r) => r.id);
      const activeBatchRows = await db
        .select()
        .from(productBatches)
        .where(
          and(
            inArray(productBatches.productId, productIds),
            eq(productBatches.isActive, true),
            gt(productBatches.remainingQty, '0'),
          ),
        )
        .orderBy(asc(productBatches.receivedAt), asc(productBatches.createdAt));

      const batchesByProduct = new Map<string, (typeof productBatches.$inferSelect)[]>();
      for (const b of activeBatchRows) {
        const list = batchesByProduct.get(b.productId) ?? [];
        list.push(b);
        batchesByProduct.set(b.productId, list);
      }

      const now = new Date();
      return rows.map((row) =>
        toProductListItem(row, options.includeCost, batchesByProduct.get(row.id) ?? [], now),
      );
    },

    async getProductWithBatches(id, options) {
      const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
      if (!product) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Produk tidak ditemukan.');
      }

      const batches = await db
        .select()
        .from(productBatches)
        .where(eq(productBatches.productId, id))
        .orderBy(asc(productBatches.receivedAt), asc(productBatches.createdAt));

      const refNow = options.now ?? new Date();
      const enriched: EnrichedBatchItem[] = batches.map((b) => {
        const plantedDate = b.plantedAt ? new Date(`${b.plantedAt}T00:00:00.000Z`) : null;
        const ageEval =
          product.productType === PRODUCT_TYPE.BibitSawit
            ? evaluateSeedlingBatchAgeStatus({
                plantedAt: plantedDate,
                maxAgeMonths: product.maxAgeMonths,
                now: refNow,
              })
            : { currentAgeMonths: null, status: BATCH_AGE_STATUS.NotApplicable };

        return {
          id: b.id,
          batchCode: b.batchCode,
          sourceType: b.sourceType,
          supplierName: b.supplierName,
          receivedAt: b.receivedAt,
          plantedAt: b.plantedAt,
          initialQty: b.initialQty,
          remainingQty: b.remainingQty,
          unitCost: options.includeCost ? b.unitCost : null,
          sellingPrice: b.sellingPrice,
          unitProfit: options.includeCost
            ? (Number(b.sellingPrice) - Number(b.unitCost)).toFixed(2)
            : null,
          currentAgeMonths: ageEval.currentAgeMonths,
          ageStatus: ageEval.status,
          notes: b.notes,
        };
      });

      const activeBatches = batches.filter((b) => b.isActive && Number(b.remainingQty) > 0);
      return {
        ...toProductListItem(product, options.includeCost, activeBatches, refNow),
        batches: enriched,
      };
    },

    async createProduct(input, userId = null) {
      return db.transaction(async (tx) => {
        const [dup] = await tx
          .select({ id: products.id })
          .from(products)
          .where(or(eq(products.sku, input.sku), eq(products.slug, input.slug)))
          .limit(1);

        if (dup) {
          throw new DomainError(
            ERROR_CODE.Conflict,
            409,
            `SKU '${input.sku}' atau slug '${input.slug}' sudah digunakan.`,
          );
        }

        const initialQty = input.initialStock ?? 0;
        if (input.productType === PRODUCT_TYPE.BibitSawit && !Number.isInteger(initialQty)) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            'Stok awal Bibit Sawit harus bilangan bulat.',
          );
        }

        const purchasePrice = input.purchasePrice ?? 0;
        const sellingPrice = input.sellingPrice ?? 0;
        const hasMentoring = input.hasMentoringBenefit ?? false;
        const mentoringMonths = hasMentoring ? (input.mentoringDurationMonths ?? 0) : 0;
        const mentoringMinQty = input.mentoringMinQty ?? 1;

        assertValidMentoringConfig({
          hasMentoringBenefit: hasMentoring,
          durationMonths: mentoringMonths,
          minQty: mentoringMinQty,
        });

        const [created] = await tx
          .insert(products)
          .values({
            sku: input.sku,
            slug: input.slug,
            name: input.name,
            productType: input.productType,
            baseUnit: input.baseUnit,
            retailUnitName: input.retailUnitName ?? null,
            retailConversionFactor:
              input.retailConversionFactor != null ? input.retailConversionFactor.toFixed(3) : null,
            maxAgeMonths:
              input.productType === PRODUCT_TYPE.BibitSawit ? (input.maxAgeMonths ?? 18) : null,
            stockQty: initialQty.toFixed(3),
            minStock: input.minStock.toFixed(3),
            lastPurchasePrice: purchasePrice.toFixed(2),
            sellingPrice: sellingPrice.toFixed(2),
            compareAtPrice: input.compareAtPrice != null ? input.compareAtPrice.toFixed(2) : null,
            badgeLabel: input.badgeLabel?.trim() || null,
            shortDescription: input.shortDescription?.trim() || null,
            descriptionHtml: sanitizeRichHtml(input.descriptionHtml),
            specificationsHtml: sanitizeRichHtml(input.specificationsHtml),
            careInstructionsHtml: sanitizeRichHtml(input.careInstructionsHtml),
            highlightsJson: normalizeHighlights(input.highlights),
            videoUrl: input.videoUrl?.trim() || null,
            imageUrl: input.imageUrl ?? null,
            secondaryImageUrl: input.secondaryImageUrl ?? null,
            showOnWeb: input.showOnWeb,
            isFeatured: input.isFeatured,
            hasMentoringBenefit: hasMentoring,
            mentoringDurationMonths: mentoringMonths,
            mentoringMinQty: mentoringMinQty.toFixed(3),
            isActive: true,
          })
          .returning();

        if (!created) {
          throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal menyimpan produk.');
        }

        if (initialQty > 0) {
          const today = new Date().toISOString().slice(0, 10);
          const batchCode = `${created.sku}-INIT`;
          const [createdBatch] = await tx
            .insert(productBatches)
            .values({
              productId: created.id,
              batchCode,
              sourceType: SUPPLIER_TYPE.Internal,
              supplierName: 'Stok Awal Produk',
              receivedAt: today,
              plantedAt: created.productType === PRODUCT_TYPE.BibitSawit ? today : null,
              initialQty: initialQty.toFixed(3),
              remainingQty: initialQty.toFixed(3),
              unitCost: purchasePrice.toFixed(2),
              sellingPrice: sellingPrice.toFixed(2),
              notes: 'Stok awal saat tambah produk',
              isActive: true,
            })
            .returning();

          await tx.insert(stockMovements).values({
            productId: created.id,
            batchId: createdBatch?.id ?? null,
            movementType: STOCK_MOVEMENT_TYPE.Inbound,
            qtyDelta: initialQty.toFixed(3),
            balanceAfter: initialQty.toFixed(3),
            unitCost: purchasePrice.toFixed(2),
            referenceType: 'PRODUCT_INIT',
            referenceId: created.id,
            notes: `Stok awal produk (${batchCode})`,
            createdBy: userId ?? null,
          });
        }

        return created;
      });
    },

    async updateProduct(id, input) {
      const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
      if (!existing) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Produk tidak ditemukan.');
      }

      const nextHasMentoring = input.hasMentoringBenefit ?? existing.hasMentoringBenefit;
      const nextMentoringMonths = nextHasMentoring
        ? (input.mentoringDurationMonths ?? existing.mentoringDurationMonths)
        : 0;
      const nextMentoringMinQty =
        input.mentoringMinQty !== undefined
          ? input.mentoringMinQty
          : Number(existing.mentoringMinQty);

      assertValidMentoringConfig({
        hasMentoringBenefit: nextHasMentoring,
        durationMonths: nextMentoringMonths,
        minQty: nextMentoringMinQty,
      });

      const [updated] = await db
        .update(products)
        .set({
          name: input.name ?? existing.name,
          baseUnit: input.baseUnit ?? existing.baseUnit,
          retailUnitName:
            input.retailUnitName !== undefined ? input.retailUnitName : existing.retailUnitName,
          retailConversionFactor:
            input.retailConversionFactor !== undefined
              ? input.retailConversionFactor != null
                ? input.retailConversionFactor.toFixed(3)
                : null
              : existing.retailConversionFactor,
          maxAgeMonths:
            input.maxAgeMonths !== undefined ? input.maxAgeMonths : existing.maxAgeMonths,
          minStock: input.minStock !== undefined ? input.minStock.toFixed(3) : existing.minStock,
          lastPurchasePrice:
            input.purchasePrice !== undefined
              ? input.purchasePrice.toFixed(2)
              : existing.lastPurchasePrice,
          sellingPrice:
            input.sellingPrice !== undefined
              ? input.sellingPrice.toFixed(2)
              : existing.sellingPrice,
          compareAtPrice:
            input.compareAtPrice !== undefined
              ? input.compareAtPrice != null
                ? input.compareAtPrice.toFixed(2)
                : null
              : existing.compareAtPrice,
          badgeLabel:
            input.badgeLabel !== undefined ? input.badgeLabel?.trim() || null : existing.badgeLabel,
          shortDescription:
            input.shortDescription !== undefined
              ? input.shortDescription?.trim() || null
              : existing.shortDescription,
          descriptionHtml:
            input.descriptionHtml !== undefined
              ? sanitizeRichHtml(input.descriptionHtml)
              : existing.descriptionHtml,
          specificationsHtml:
            input.specificationsHtml !== undefined
              ? sanitizeRichHtml(input.specificationsHtml)
              : existing.specificationsHtml,
          careInstructionsHtml:
            input.careInstructionsHtml !== undefined
              ? sanitizeRichHtml(input.careInstructionsHtml)
              : existing.careInstructionsHtml,
          highlightsJson:
            input.highlights !== undefined
              ? normalizeHighlights(input.highlights)
              : existing.highlightsJson,
          videoUrl:
            input.videoUrl !== undefined ? input.videoUrl?.trim() || null : existing.videoUrl,
          imageUrl: input.imageUrl !== undefined ? input.imageUrl : existing.imageUrl,
          secondaryImageUrl:
            input.secondaryImageUrl !== undefined
              ? input.secondaryImageUrl
              : existing.secondaryImageUrl,
          showOnWeb: input.showOnWeb ?? existing.showOnWeb,
          isFeatured: input.isFeatured ?? existing.isFeatured,
          hasMentoringBenefit: nextHasMentoring,
          mentoringDurationMonths: nextMentoringMonths,
          mentoringMinQty: nextMentoringMinQty.toFixed(3),
          isActive: input.isActive ?? existing.isActive,
          updatedAt: new Date(),
        })
        .where(eq(products.id, id))
        .returning();

      if (!updated) {
        throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal memperbarui produk.');
      }

      await mediaObserver?.onUrlsReplaced(
        [existing.imageUrl, existing.secondaryImageUrl],
        [updated.imageUrl, updated.secondaryImageUrl],
      );

      return updated;
    },

    async listStockMovements(productId, limit = 100) {
      return db
        .select()
        .from(stockMovements)
        .where(eq(stockMovements.productId, productId))
        .orderBy(desc(stockMovements.createdAt))
        .limit(Math.min(200, Math.max(1, limit)));
    },

    async listVoidItems(productId, options) {
      return queryVoidItemsReport(
        db,
        {
          productId,
          limit: Math.min(200, Math.max(1, options.limit ?? 50)),
          offset: 0,
        },
        { includeProfit: options.includeCost },
      );
    },

    async listOverAgeAlerts(now = new Date()) {
      const rows = await db
        .select({
          batchId: productBatches.id,
          batchCode: productBatches.batchCode,
          plantedAt: productBatches.plantedAt,
          remainingQty: productBatches.remainingQty,
          productId: products.id,
          productName: products.name,
          maxAgeMonths: products.maxAgeMonths,
        })
        .from(productBatches)
        .innerJoin(products, eq(productBatches.productId, products.id))
        .where(
          and(
            eq(products.productType, PRODUCT_TYPE.BibitSawit),
            eq(productBatches.isActive, true),
            gt(productBatches.remainingQty, '0'),
          ),
        );

      const alerts: OverAgeAlertItem[] = [];
      for (const row of rows) {
        if (!row.plantedAt || !row.maxAgeMonths) continue;
        const evalRes = evaluateSeedlingBatchAgeStatus({
          plantedAt: new Date(`${row.plantedAt}T00:00:00.000Z`),
          maxAgeMonths: row.maxAgeMonths,
          now,
        });
        if (
          evalRes.currentAgeMonths !== null &&
          (evalRes.status === BATCH_AGE_STATUS.NearOverAge ||
            evalRes.status === BATCH_AGE_STATUS.OverAge)
        ) {
          alerts.push({
            batchId: row.batchId,
            batchCode: row.batchCode,
            productId: row.productId,
            productName: row.productName,
            plantedAt: row.plantedAt,
            maxAgeMonths: row.maxAgeMonths,
            currentAgeMonths: evalRes.currentAgeMonths,
            ageStatus: evalRes.status,
            remainingQty: row.remainingQty,
          });
        }
      }

      return alerts.sort((a, b) => b.currentAgeMonths - a.currentAgeMonths);
    },
  };
}
