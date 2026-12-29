import {
  BATCH_AGE_STATUS,
  DASHBOARD_PRESET,
  MENTORING_STATUS,
  PAYMENT_METHOD,
  PRODUCT_TYPE,
  REVIEW_STATUS,
  SALE_STATUS,
  SUPPLIER_TYPE,
  type DashboardPreset,
  type DashboardSummaryQuery,
} from '@repo/contracts';
import {
  cmsProductReviews,
  inboundEntries,
  mentoringRecords,
  productBatches,
  products,
  saleItems,
  sales,
  saleVoidItems,
  saleVoids,
  stockOpnames,
  type DbClient,
} from '@repo/db';
import { and, desc, eq, gt, gte, inArray, lt, lte, sql } from 'drizzle-orm';
import type { AppCacheContract } from '../cache/cache-service.js';
import { fromCentsToDecimal, toCents } from '../common/money.js';
import { evaluateSeedlingBatchAgeStatus } from '../inventory/batch-engine.js';
import { evaluateMentoringStatus } from '../mentoring/mentoring-utils.js';
import {
  computeGrowthPercent,
  enumerateIsoDates,
  resolveDashboardDateWindow,
} from './dashboard-utils.js';

export interface DashboardSummary {
  readonly period: {
    readonly preset: DashboardPreset;
    readonly startDate: string;
    readonly endDate: string;
    readonly previousStartDate: string;
    readonly previousEndDate: string;
    readonly dayCount: number;
    readonly todayDate: string;
    readonly productType: string | null;
  };
  readonly cacheHit: boolean;
  readonly cacheEngine: 'redis' | 'memory' | 'none';
  readonly kpis: {
    readonly periodRevenue: string;
    readonly previousPeriodRevenue: string;
    readonly revenueGrowthPercent: number | null;
    readonly periodTxCount: number;
    readonly avgOrderValue: string;
    readonly periodCost: string | null;
    readonly periodProfit: string | null;
    readonly previousPeriodProfit: string | null;
    readonly profitMarginPercent: number | null;
    readonly inventorySellValue: string;
    readonly inventoryBuyValue: string | null;
    readonly totalProductsCount: number;
    readonly periodInboundTotal: string | null;
    readonly periodInboundCount: number;
    readonly inboundInternalCount: number;
    readonly inboundExternalCount: number;
    readonly periodLossTotal: string | null;
    readonly periodOpnameLoss: string | null;
    readonly periodVoidLoss: string | null;
    readonly periodDamagedQty: string;
    readonly lowStockCount: number;
    readonly overAgeBatchCount: number;
    readonly activeMentoringCount: number | null;
    readonly expiringSoonMentoringCount: number | null;
    readonly pendingReviewsCount: number | null;
  };
  readonly salesTrend: readonly {
    readonly date: string;
    readonly revenue: string;
    readonly cost: string | null;
    readonly profit: string | null;
    readonly txCount: number;
  }[];
  readonly categoryBreakdown: readonly {
    readonly productType: 'BIBIT_SAWIT' | 'PUPUK';
    readonly label: string;
    readonly revenue: string;
    readonly profit: string | null;
    readonly qtySold: string;
    readonly sharePercent: number;
  }[];
  readonly paymentBreakdown: readonly {
    readonly paymentMethod: 'CASH' | 'BANK_TRANSFER';
    readonly label: string;
    readonly revenue: string;
    readonly txCount: number;
    readonly sharePercent: number;
  }[];
  readonly topProductsByQty: readonly {
    readonly productId: string;
    readonly productName: string;
    readonly productType: string;
    readonly unit: string;
    readonly qtySold: string;
    readonly revenue: string;
    readonly profit: string | null;
  }[];
  readonly topProductsByProfit: readonly {
    readonly productId: string;
    readonly productName: string;
    readonly productType: string;
    readonly unit: string;
    readonly qtySold: string;
    readonly revenue: string;
    readonly profit: string | null;
  }[];
  readonly seedlingAgeDistribution: {
    readonly totalStockQty: string;
    readonly youngQty: string;
    readonly readyQty: string;
    readonly nearOverAgeQty: string;
    readonly overAgeQty: string;
  };
  readonly overAgeBatches: readonly {
    readonly batchCode: string;
    readonly productName: string;
    readonly currentAgeMonths: number;
    readonly maxAgeMonths: number;
    readonly ageStatus: string;
    readonly remainingQty: string;
  }[];
  readonly lowStockItems: readonly {
    readonly id: string;
    readonly name: string;
    readonly productType: string;
    readonly stockQty: string;
    readonly minStock: string;
  }[];
  readonly mentoringExpiringSoon: readonly {
    readonly id: string;
    readonly mentoringNumber: string;
    readonly customerName: string;
    readonly customerPhone: string | null;
    readonly productNameSnapshot: string;
    readonly endDate: string;
    readonly remainingDays: number;
  }[];
  readonly recentActivities: readonly {
    readonly id: string;
    readonly invoiceNumber: string;
    readonly saleDate: string;
    readonly customerNameSnapshot: string;
    readonly netAmount: string;
    readonly status: string;
    readonly paymentMethod: string;
  }[];
}

export interface DashboardServiceContract {
  getSummary(
    query: DashboardSummaryQuery,
    options: {
      readonly includeProfit: boolean;
      readonly includeMentoring?: boolean;
      readonly includePendingReviews?: boolean;
      readonly now?: Date;
    },
  ): Promise<DashboardSummary>;
}

export const DASHBOARD_CACHE_VERSION_KEY = 'pos:dashboard:version';

export function createDashboardService(
  db: DbClient,
  deps?: {
    readonly cache?: AppCacheContract | undefined;
    readonly cacheTtlSeconds?: number | undefined;
  },
): DashboardServiceContract {
  const cache = deps?.cache;
  const cacheTtlSeconds = deps?.cacheTtlSeconds ?? 60;

  return {
    async getSummary(query, options) {
      const now = options.now ?? new Date();
      const includeProfit = options.includeProfit;
      const includeMentoring = options.includeMentoring ?? false;
      const includePendingReviews = options.includePendingReviews ?? false;

      const window = resolveDashboardDateWindow({
        preset: query.preset ?? DASHBOARD_PRESET.FourteenDays,
        startDate: query.startDate,
        endDate: query.endDate,
        now,
      });

      const productTypeFilter = query.productType ?? null;

      let cacheKey: string | null = null;
      if (cache && !options.now) {
        const version = await cache.getVersion(DASHBOARD_CACHE_VERSION_KEY);
        cacheKey = `pos:dashboard:v${String(version)}:${window.startDate}:${window.endDate}:${productTypeFilter ?? 'ALL'}:${String(includeProfit)}:${String(includeMentoring)}:${String(includePendingReviews)}`;
        const cached = await cache.getJson<DashboardSummary>(cacheKey);
        if (cached) {
          return {
            ...cached,
            cacheHit: true,
            cacheEngine: cache.getEngineName(),
          };
        }
      }

      const [
        periodSaleLines,
        prevSaleLines,
        periodInbounds,
        activeProducts,
        activeBatches,
        periodOpnameLosses,
        periodVoidLosses,
        activeMentoringRows,
        recentSalesRows,
        pendingReviewsRows,
      ] = await Promise.all([
        db
          .select({
            saleId: sales.id,
            saleDate: sales.saleDate,
            paymentMethod: sales.paymentMethod,
            productId: saleItems.productId,
            productName: saleItems.productNameSnapshot,
            productType: saleItems.productTypeSnapshot,
            unit: saleItems.unitSnapshot,
            qty: saleItems.qty,
            voidedQty: saleItems.voidedQty,
            subtotal: saleItems.subtotal,
            voidedSubtotal: saleItems.voidedSubtotal,
            totalCogs: saleItems.totalCogs,
            voidedCogs: saleItems.voidedCogs,
          })
          .from(saleItems)
          .innerJoin(sales, eq(saleItems.saleId, sales.id))
          .where(
            and(
              gte(sales.saleDate, window.startDate),
              lte(sales.saleDate, window.endDate),
              inArray(sales.status, [SALE_STATUS.Completed, SALE_STATUS.PartialVoid]),
              ...(productTypeFilter ? [eq(saleItems.productTypeSnapshot, productTypeFilter)] : []),
            ),
          ),

        db
          .select({
            subtotal: saleItems.subtotal,
            voidedSubtotal: saleItems.voidedSubtotal,
            totalCogs: saleItems.totalCogs,
            voidedCogs: saleItems.voidedCogs,
          })
          .from(saleItems)
          .innerJoin(sales, eq(saleItems.saleId, sales.id))
          .where(
            and(
              gte(sales.saleDate, window.previousStartDate),
              lte(sales.saleDate, window.previousEndDate),
              inArray(sales.status, [SALE_STATUS.Completed, SALE_STATUS.PartialVoid]),
              ...(productTypeFilter ? [eq(saleItems.productTypeSnapshot, productTypeFilter)] : []),
            ),
          ),

        db
          .select({
            supplierType: inboundEntries.supplierType,
            totalAmount: inboundEntries.totalAmount,
          })
          .from(inboundEntries)
          .where(
            and(
              gte(inboundEntries.inboundDate, window.startDate),
              lte(inboundEntries.inboundDate, window.endDate),
            ),
          ),

        db.select().from(products).where(eq(products.isActive, true)),

        db
          .select({
            batchCode: productBatches.batchCode,
            productId: productBatches.productId,
            plantedAt: productBatches.plantedAt,
            remainingQty: productBatches.remainingQty,
            unitCost: productBatches.unitCost,
            sellingPrice: productBatches.sellingPrice,
          })
          .from(productBatches)
          .where(and(eq(productBatches.isActive, true), gt(productBatches.remainingQty, '0'))),

        db
          .select({
            qtyDelta: stockOpnames.qtyDelta,
            totalValue: stockOpnames.totalValue,
            productType: products.productType,
          })
          .from(stockOpnames)
          .innerJoin(products, eq(stockOpnames.productId, products.id))
          .where(
            and(
              gte(stockOpnames.opnameDate, window.startDate),
              lte(stockOpnames.opnameDate, window.endDate),
              lt(stockOpnames.qtyDelta, '0'),
              ...(productTypeFilter ? [eq(products.productType, productTypeFilter)] : []),
            ),
          ),

        db
          .select({
            qtyVoided: saleVoidItems.qtyVoided,
            lossAmount: saleVoidItems.lossAmount,
            productType: saleItems.productTypeSnapshot,
          })
          .from(saleVoidItems)
          .innerJoin(saleVoids, eq(saleVoidItems.saleVoidId, saleVoids.id))
          .innerJoin(saleItems, eq(saleVoidItems.saleItemId, saleItems.id))
          .where(
            and(
              gte(saleVoids.voidDate, window.startDate),
              lte(saleVoids.voidDate, window.endDate),
              eq(saleVoidItems.restoredToStock, false),
              ...(productTypeFilter ? [eq(saleItems.productTypeSnapshot, productTypeFilter)] : []),
            ),
          ),

        includeMentoring
          ? db
              .select({
                id: mentoringRecords.id,
                mentoringNumber: mentoringRecords.mentoringNumber,
                customerName: mentoringRecords.customerName,
                customerPhone: mentoringRecords.customerPhone,
                productNameSnapshot: mentoringRecords.productNameSnapshot,
                endDate: mentoringRecords.endDate,
                status: mentoringRecords.status,
              })
              .from(mentoringRecords)
              .where(eq(mentoringRecords.status, MENTORING_STATUS.Active))
          : Promise.resolve([]),

        db
          .select({
            id: sales.id,
            invoiceNumber: sales.invoiceNumber,
            saleDate: sales.saleDate,
            customerNameSnapshot: sales.customerNameSnapshot,
            totalAmount: sales.totalAmount,
            voidedAmount: sales.voidedAmount,
            status: sales.status,
            paymentMethod: sales.paymentMethod,
          })
          .from(sales)
          .orderBy(desc(sales.saleDate), desc(sales.createdAt))
          .limit(6),

        includePendingReviews
          ? db
              .select({ count: sql<number>`COUNT(*)::int` })
              .from(cmsProductReviews)
              .where(eq(cmsProductReviews.status, REVIEW_STATUS.Pending))
          : Promise.resolve(null),
      ]);

      // 1. Trend & Sales Aggregations
      const dateList = enumerateIsoDates(window.startDate, window.endDate);
      const trendMap = new Map<
        string,
        { revenueCents: number; costCents: number; txIds: Set<string> }
      >();
      for (const d of dateList) {
        trendMap.set(d, { revenueCents: 0, costCents: 0, txIds: new Set() });
      }

      let periodRevenueCents = 0;
      let periodCostCents = 0;
      const periodTxIds = new Set<string>();

      const categoryStats: Record<
        'BIBIT_SAWIT' | 'PUPUK',
        { revenueCents: number; costCents: number; qty: number }
      > = {
        BIBIT_SAWIT: { revenueCents: 0, costCents: 0, qty: 0 },
        PUPUK: { revenueCents: 0, costCents: 0, qty: 0 },
      };

      const paymentStats: Record<
        'CASH' | 'BANK_TRANSFER',
        { revenueCents: number; txIds: Set<string> }
      > = {
        CASH: { revenueCents: 0, txIds: new Set() },
        BANK_TRANSFER: { revenueCents: 0, txIds: new Set() },
      };

      const productPerfMap = new Map<
        string,
        {
          productId: string;
          productName: string;
          productType: string;
          unit: string;
          qty: number;
          revenueCents: number;
          costCents: number;
        }
      >();

      for (const line of periodSaleLines) {
        const netQty = Math.max(0, Number(line.qty) - Number(line.voidedQty));
        if (netQty <= 1e-9) continue;

        const netRev = Math.max(0, toCents(line.subtotal) - toCents(line.voidedSubtotal));
        const netCost = Math.max(0, toCents(line.totalCogs) - toCents(line.voidedCogs));

        periodRevenueCents += netRev;
        periodCostCents += netCost;
        periodTxIds.add(line.saleId);

        const dayBucket = trendMap.get(line.saleDate);
        if (dayBucket) {
          dayBucket.revenueCents += netRev;
          dayBucket.costCents += netCost;
          dayBucket.txIds.add(line.saleId);
        }

        if (
          line.productType === PRODUCT_TYPE.BibitSawit ||
          line.productType === PRODUCT_TYPE.Pupuk
        ) {
          const cat = categoryStats[line.productType];
          cat.revenueCents += netRev;
          cat.costCents += netCost;
          cat.qty += netQty;
        }

        const payBucket =
          line.paymentMethod === PAYMENT_METHOD.BankTransfer
            ? paymentStats.BANK_TRANSFER
            : paymentStats.CASH;
        payBucket.revenueCents += netRev;
        payBucket.txIds.add(line.saleId);

        const existingProd = productPerfMap.get(line.productId);
        if (existingProd) {
          existingProd.qty += netQty;
          existingProd.revenueCents += netRev;
          existingProd.costCents += netCost;
        } else {
          productPerfMap.set(line.productId, {
            productId: line.productId,
            productName: line.productName,
            productType: line.productType,
            unit: line.unit,
            qty: netQty,
            revenueCents: netRev,
            costCents: netCost,
          });
        }
      }

      const periodProfitCents = periodRevenueCents - periodCostCents;
      const periodTxCount = periodTxIds.size;
      const avgOrderCents = periodTxCount > 0 ? Math.round(periodRevenueCents / periodTxCount) : 0;
      const profitMarginPercent =
        includeProfit && periodRevenueCents > 0
          ? Number(((periodProfitCents / periodRevenueCents) * 100).toFixed(1))
          : null;

      let prevRevenueCents = 0;
      let prevCostCents = 0;
      for (const prev of prevSaleLines) {
        prevRevenueCents += Math.max(0, toCents(prev.subtotal) - toCents(prev.voidedSubtotal));
        prevCostCents += Math.max(0, toCents(prev.totalCogs) - toCents(prev.voidedCogs));
      }
      const prevProfitCents = prevRevenueCents - prevCostCents;

      // 2. Inbound Aggregations
      let inboundTotalCents = 0;
      let inboundInternalCount = 0;
      let inboundExternalCount = 0;
      for (const inb of periodInbounds) {
        inboundTotalCents += toCents(inb.totalAmount);
        if (inb.supplierType === SUPPLIER_TYPE.Internal) {
          inboundInternalCount += 1;
        } else {
          inboundExternalCount += 1;
        }
      }

      // 3. Losses (Opname minus + Void DAMAGED)
      let opnameLossCents = 0;
      let damagedQtyTotal = 0;
      for (const op of periodOpnameLosses) {
        opnameLossCents += toCents(op.totalValue);
        damagedQtyTotal += Math.abs(Number(op.qtyDelta));
      }

      let voidLossCents = 0;
      for (const v of periodVoidLosses) {
        voidLossCents += toCents(v.lossAmount);
        damagedQtyTotal += Number(v.qtyVoided);
      }
      const periodLossCents = opnameLossCents + voidLossCents;

      // 4. Inventory & Seedling Age Breakdown
      let inventoryBuyCents = 0;
      let inventorySellCents = 0;
      const productMap = new Map(activeProducts.map((p) => [p.id, p]));
      const lowStockItems: DashboardSummary['lowStockItems'][number][] = [];

      const productIdsWithActiveBatches = new Set(activeBatches.map((b) => b.productId));
      for (const p of activeProducts) {
        const qty = Number(p.stockQty);
        if (!productIdsWithActiveBatches.has(p.id)) {
          inventorySellCents += Math.round(qty * toCents(p.sellingPrice));
        }
        if (qty <= Number(p.minStock)) {
          lowStockItems.push({
            id: p.id,
            name: p.name,
            productType: p.productType,
            stockQty: p.stockQty,
            minStock: p.minStock,
          });
        }
      }

      let youngQty = 0;
      let readyQty = 0;
      let nearOverAgeQty = 0;
      let overAgeQty = 0;
      const overAgeBatches: DashboardSummary['overAgeBatches'][number][] = [];

      for (const b of activeBatches) {
        const remQty = Number(b.remainingQty);
        inventoryBuyCents += Math.round(remQty * toCents(b.unitCost));
        inventorySellCents += Math.round(remQty * toCents(b.sellingPrice));
        const prod = productMap.get(b.productId);
        if (prod && prod.productType === PRODUCT_TYPE.BibitSawit) {
          if (b.plantedAt && prod.maxAgeMonths) {
            const evalAge = evaluateSeedlingBatchAgeStatus({
              plantedAt: new Date(`${b.plantedAt}T00:00:00.000Z`),
              maxAgeMonths: prod.maxAgeMonths,
              now,
            });
            if (evalAge.status === BATCH_AGE_STATUS.OverAge) {
              overAgeQty += remQty;
              if (evalAge.currentAgeMonths !== null) {
                overAgeBatches.push({
                  batchCode: b.batchCode,
                  productName: prod.name,
                  currentAgeMonths: evalAge.currentAgeMonths,
                  maxAgeMonths: prod.maxAgeMonths,
                  ageStatus: evalAge.status,
                  remainingQty: b.remainingQty,
                });
              }
            } else if (evalAge.status === BATCH_AGE_STATUS.NearOverAge) {
              nearOverAgeQty += remQty;
              if (evalAge.currentAgeMonths !== null) {
                overAgeBatches.push({
                  batchCode: b.batchCode,
                  productName: prod.name,
                  currentAgeMonths: evalAge.currentAgeMonths,
                  maxAgeMonths: prod.maxAgeMonths,
                  ageStatus: evalAge.status,
                  remainingQty: b.remainingQty,
                });
              }
            } else if (evalAge.currentAgeMonths !== null && evalAge.currentAgeMonths < 12) {
              youngQty += remQty;
            } else {
              readyQty += remQty;
            }
          } else {
            readyQty += remQty;
          }
        }
      }

      const totalSeedlingStock = youngQty + readyQty + nearOverAgeQty + overAgeQty;

      // 5. Mentoring Summary & Expiring Soon (<= 30 days)
      let activeMentoringCount: number | null = null;
      let expiringSoonMentoringCount: number | null = null;
      const mentoringExpiringSoon: DashboardSummary['mentoringExpiringSoon'][number][] = [];

      if (includeMentoring) {
        let activeCount = 0;
        let soonCount = 0;
        for (const m of activeMentoringRows) {
          const evalStatus = evaluateMentoringStatus({
            storedStatus: m.status,
            endDate: m.endDate,
            todayIso: window.todayDate,
          });
          if (evalStatus.isRunning && evalStatus.remainingDays !== null) {
            activeCount += 1;
            if (evalStatus.remainingDays <= 30) {
              soonCount += 1;
              mentoringExpiringSoon.push({
                id: m.id,
                mentoringNumber: m.mentoringNumber,
                customerName: m.customerName,
                customerPhone: m.customerPhone,
                productNameSnapshot: m.productNameSnapshot,
                endDate: m.endDate,
                remainingDays: evalStatus.remainingDays,
              });
            }
          }
        }
        mentoringExpiringSoon.sort((a, b) => a.remainingDays - b.remainingDays);
        activeMentoringCount = activeCount;
        expiringSoonMentoringCount = soonCount;
      }

      const salesTrend = Array.from(trendMap.entries()).map(([date, val]) => ({
        date,
        revenue: fromCentsToDecimal(val.revenueCents),
        cost: includeProfit ? fromCentsToDecimal(val.costCents) : null,
        profit: includeProfit ? fromCentsToDecimal(val.revenueCents - val.costCents) : null,
        txCount: val.txIds.size,
      }));

      const categoryBreakdown: DashboardSummary['categoryBreakdown'] = (
        [
          { key: PRODUCT_TYPE.BibitSawit, label: 'Bibit Sawit' },
          { key: PRODUCT_TYPE.Pupuk, label: 'Pupuk' },
        ] as const
      ).map((cat) => {
        const st = categoryStats[cat.key];
        const share =
          periodRevenueCents > 0
            ? Number(((st.revenueCents / periodRevenueCents) * 100).toFixed(1))
            : 0;
        return {
          productType: cat.key,
          label: cat.label,
          revenue: fromCentsToDecimal(st.revenueCents),
          profit: includeProfit ? fromCentsToDecimal(st.revenueCents - st.costCents) : null,
          qtySold: st.qty.toFixed(3),
          sharePercent: share,
        };
      });

      const paymentBreakdown: DashboardSummary['paymentBreakdown'] = (
        [
          { key: PAYMENT_METHOD.Cash, label: 'Tunai (Cash)' },
          { key: PAYMENT_METHOD.BankTransfer, label: 'Transfer Bank' },
        ] as const
      ).map((pm) => {
        const st = paymentStats[pm.key];
        const share =
          periodRevenueCents > 0
            ? Number(((st.revenueCents / periodRevenueCents) * 100).toFixed(1))
            : 0;
        return {
          paymentMethod: pm.key,
          label: pm.label,
          revenue: fromCentsToDecimal(st.revenueCents),
          txCount: st.txIds.size,
          sharePercent: share,
        };
      });

      const perfItems = Array.from(productPerfMap.values());
      const topProductsByQty = [...perfItems]
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 5)
        .map((p) => ({
          productId: p.productId,
          productName: p.productName,
          productType: p.productType,
          unit: p.unit,
          qtySold: p.qty.toFixed(3),
          revenue: fromCentsToDecimal(p.revenueCents),
          profit: includeProfit ? fromCentsToDecimal(p.revenueCents - p.costCents) : null,
        }));

      const topProductsByProfit = includeProfit
        ? [...perfItems]
            .sort((a, b) => b.revenueCents - b.costCents - (a.revenueCents - a.costCents))
            .slice(0, 5)
            .map((p) => ({
              productId: p.productId,
              productName: p.productName,
              productType: p.productType,
              unit: p.unit,
              qtySold: p.qty.toFixed(3),
              revenue: fromCentsToDecimal(p.revenueCents),
              profit: fromCentsToDecimal(p.revenueCents - p.costCents),
            }))
        : [];

      const recentActivities = recentSalesRows.map((r) => {
        const netCents =
          r.status === SALE_STATUS.Void
            ? 0
            : Math.max(0, toCents(r.totalAmount) - toCents(r.voidedAmount));
        return {
          id: r.id,
          invoiceNumber: r.invoiceNumber,
          saleDate: r.saleDate,
          customerNameSnapshot: r.customerNameSnapshot,
          netAmount: fromCentsToDecimal(netCents),
          status: r.status,
          paymentMethod: r.paymentMethod,
        };
      });

      const summary: DashboardSummary = {
        period: {
          preset: window.preset,
          startDate: window.startDate,
          endDate: window.endDate,
          previousStartDate: window.previousStartDate,
          previousEndDate: window.previousEndDate,
          dayCount: window.dayCount,
          todayDate: window.todayDate,
          productType: productTypeFilter,
        },
        cacheHit: false,
        cacheEngine: cache ? cache.getEngineName() : 'none',
        kpis: {
          periodRevenue: fromCentsToDecimal(periodRevenueCents),
          previousPeriodRevenue: fromCentsToDecimal(prevRevenueCents),
          revenueGrowthPercent: computeGrowthPercent(periodRevenueCents, prevRevenueCents),
          periodTxCount,
          avgOrderValue: fromCentsToDecimal(avgOrderCents),
          periodCost: includeProfit ? fromCentsToDecimal(periodCostCents) : null,
          periodProfit: includeProfit ? fromCentsToDecimal(periodProfitCents) : null,
          previousPeriodProfit: includeProfit ? fromCentsToDecimal(prevProfitCents) : null,
          profitMarginPercent,
          inventorySellValue: fromCentsToDecimal(inventorySellCents),
          inventoryBuyValue: includeProfit ? fromCentsToDecimal(inventoryBuyCents) : null,
          totalProductsCount: activeProducts.length,
          periodInboundTotal: includeProfit ? fromCentsToDecimal(inboundTotalCents) : null,
          periodInboundCount: periodInbounds.length,
          inboundInternalCount,
          inboundExternalCount,
          periodLossTotal: includeProfit ? fromCentsToDecimal(periodLossCents) : null,
          periodOpnameLoss: includeProfit ? fromCentsToDecimal(opnameLossCents) : null,
          periodVoidLoss: includeProfit ? fromCentsToDecimal(voidLossCents) : null,
          periodDamagedQty: damagedQtyTotal.toFixed(3),
          lowStockCount: lowStockItems.length,
          overAgeBatchCount: overAgeBatches.length,
          activeMentoringCount,
          expiringSoonMentoringCount,
          pendingReviewsCount:
            pendingReviewsRows !== null ? Number(pendingReviewsRows[0]?.count ?? 0) : null,
        },
        salesTrend,
        categoryBreakdown,
        paymentBreakdown,
        topProductsByQty,
        topProductsByProfit,
        seedlingAgeDistribution: {
          totalStockQty: totalSeedlingStock.toFixed(3),
          youngQty: youngQty.toFixed(3),
          readyQty: readyQty.toFixed(3),
          nearOverAgeQty: nearOverAgeQty.toFixed(3),
          overAgeQty: overAgeQty.toFixed(3),
        },
        overAgeBatches: overAgeBatches.sort((a, b) => b.currentAgeMonths - a.currentAgeMonths),
        lowStockItems,
        mentoringExpiringSoon: mentoringExpiringSoon.slice(0, 5),
        recentActivities,
      };

      if (cache && cacheKey) {
        await cache.setJson(cacheKey, summary, cacheTtlSeconds);
      }

      return summary;
    },
  };
}
