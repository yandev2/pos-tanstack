import { SALE_STATUS, type ProfitReportQuery } from '@repo/contracts';
import { saleItems, sales, type DbClient } from '@repo/db';
import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { fromCentsToDecimal, toCents } from '../common/money.js';

export interface ProfitByProductRow {
  readonly productId: string;
  readonly productName: string;
  readonly productType: string;
  readonly unit: string;
  readonly qtySold: string;
  readonly totalRevenue: string;
  readonly totalCost: string;
  readonly totalProfit: string;
}

export interface ProfitReportResult {
  readonly startDate: string;
  readonly endDate: string;
  readonly totalTransactions: number;
  readonly totalQtySold: string;
  readonly totalRevenue: string;
  readonly totalCost: string;
  readonly totalProfit: string;
  readonly products: readonly ProfitByProductRow[];
}

export interface ProfitReportServiceContract {
  getProfitReport(query: ProfitReportQuery): Promise<ProfitReportResult>;
}

export function createProfitReportService(db: DbClient): ProfitReportServiceContract {
  return {
    async getProfitReport(query) {
      const today = new Date().toISOString().slice(0, 10);
      const startDate = query.startDate ?? `${today.slice(0, 7)}-01`;
      const endDate = query.endDate ?? today;

      const conditions = [
        inArray(sales.status, [SALE_STATUS.Completed, SALE_STATUS.PartialVoid]),
        gte(sales.saleDate, startDate),
        lte(sales.saleDate, endDate),
      ];
      if (query.productType) {
        conditions.push(eq(saleItems.productTypeSnapshot, query.productType));
      }

      const rows = await db
        .select({
          saleId: sales.id,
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
        .where(and(...conditions))
        .orderBy(desc(sales.saleDate), desc(sales.createdAt));

      const uniqueSaleIds = new Set<string>();
      let totalQty = 0;
      let totalRevenueCents = 0;
      let totalCostCents = 0;
      let totalProfitCents = 0;

      const byProduct = new Map<
        string,
        {
          productId: string;
          productName: string;
          productType: string;
          unit: string;
          qty: number;
          revCents: number;
          costCents: number;
          profitCents: number;
        }
      >();

      for (const r of rows) {
        const qty = Math.max(0, Number(r.qty) - Number(r.voidedQty));
        if (qty <= 1e-9) continue;

        uniqueSaleIds.add(r.saleId);
        const revCents = Math.max(0, toCents(r.subtotal) - toCents(r.voidedSubtotal));
        const costCents = Math.max(0, toCents(r.totalCogs) - toCents(r.voidedCogs));
        const profitCents = revCents - costCents;

        totalQty += qty;
        totalRevenueCents += revCents;
        totalCostCents += costCents;
        totalProfitCents += profitCents;

        const existing = byProduct.get(r.productId);
        if (existing) {
          existing.qty += qty;
          existing.revCents += revCents;
          existing.costCents += costCents;
          existing.profitCents += profitCents;
        } else {
          byProduct.set(r.productId, {
            productId: r.productId,
            productName: r.productName,
            productType: r.productType,
            unit: r.unit,
            qty,
            revCents,
            costCents,
            profitCents,
          });
        }
      }

      const products = Array.from(byProduct.values())
        .sort((a, b) => b.profitCents - a.profitCents)
        .map((p) => ({
          productId: p.productId,
          productName: p.productName,
          productType: p.productType,
          unit: p.unit,
          qtySold: p.qty.toFixed(3),
          totalRevenue: fromCentsToDecimal(p.revCents),
          totalCost: fromCentsToDecimal(p.costCents),
          totalProfit: fromCentsToDecimal(p.profitCents),
        }));

      return {
        startDate,
        endDate,
        totalTransactions: uniqueSaleIds.size,
        totalQtySold: totalQty.toFixed(3),
        totalRevenue: fromCentsToDecimal(totalRevenueCents),
        totalCost: fromCentsToDecimal(totalCostCents),
        totalProfit: fromCentsToDecimal(totalProfitCents),
        products,
      };
    },
  };
}
