import { randomBytes } from 'node:crypto';
import {
  DEFAULT_REVIEW_TOKEN_DAYS,
  ERROR_CODE,
  MENTORING_STATUS,
  REVIEW_TOKEN_STATUS,
  SALE_STATUS,
  STOCK_MOVEMENT_TYPE,
  VOID_ITEM_CONDITION,
  type CreatePosSaleInput,
  type ExtendReviewTokenInput,
  type ProductType,
  type SaleListQuery,
  type VoidListQuery,
  type VoidSaleInput,
} from '@repo/contracts';
import {
  cmsProductReviews,
  mentoringRecords,
  productBatches,
  products,
  reviewTokens,
  saleItemBatches,
  saleItems,
  sales,
  saleVoidItems,
  saleVoids,
  stockMovements,
  users,
  type DbClient,
} from '@repo/db';
import { and, asc, desc, eq, gte, ilike, inArray, lte, or } from 'drizzle-orm';
import { DomainError } from '../common/errors.js';
import { fromCentsToDecimal, fromCentsToNumber, toCents } from '../common/money.js';
import { nextDocumentNumber } from '../common/sequence.js';
import { syncProductActiveFifoPrices } from '../inventory/fifo-sync.js';
import { addMonthsIsoDate, isQualifiedForMentoring } from '../mentoring/mentoring-utils.js';
import {
  allocateBatchesForSaleItem,
  allocateSaleItemBatchesForVoid,
  assertValidProductQty,
  computeSimpleProfitCents,
  groupAllocationsBySellingPrice,
} from './pos-validation.js';

export interface SaleListRow {
  readonly id: string;
  readonly invoiceNumber: string;
  readonly customerNameSnapshot: string;
  readonly customerPhoneSnapshot: string | null;
  readonly customerAddressSnapshot: string | null;
  readonly saleDate: string;
  readonly totalAmount: string;
  readonly totalCost: string | null;
  readonly totalProfit: string | null;
  readonly voidedAmount: string;
  readonly voidedCost: string | null;
  readonly netAmount: string;
  readonly netProfit: string | null;
  readonly paymentMethod: string;
  readonly paidAmount: string;
  readonly status: string;
  readonly notes: string | null;
  readonly createdAt: string;
}

export interface SaleVoidItemRow {
  readonly id: string;
  readonly voidNumber: string;
  readonly voidDate: string;
  readonly reason: string;
  readonly saleId: string;
  readonly invoiceNumber: string;
  readonly saleDate: string;
  readonly customerNameSnapshot: string;
  readonly productId: string;
  readonly productNameSnapshot: string;
  readonly unitSnapshot: string;
  readonly qtyVoided: string;
  readonly condition: string;
  readonly restoredToStock: boolean;
  readonly unitPrice: string;
  readonly voidAmount: string;
  readonly unitCost: string | null;
  readonly totalCost: string | null;
  readonly lossAmount: string | null;
  readonly createdAt: string;
}

export interface VoidListResponse {
  readonly items: readonly SaleVoidItemRow[];
  readonly summary: {
    readonly totalVoidItems: number;
    readonly totalQtyVoided: string;
    readonly totalRestoredQty: string;
    readonly totalDamagedQty: string;
    readonly totalVoidAmount: string;
    readonly totalLossAmount: string | null;
  };
}

export interface SaleReviewTokenInfo {
  readonly token: string;
  readonly status: string;
  readonly expiresAt: string;
  readonly submittedAt: string | null;
  readonly reviewedProductsCount: number;
  readonly totalReviewableProductsCount: number;
}

export interface SaleDetailResponse {
  readonly sale: SaleListRow & {
    readonly createdByName: string | null;
    readonly voidedByName: string | null;
    readonly voidedAt: string | null;
    readonly voidReason: string | null;
  };
  readonly items: readonly {
    readonly id: string;
    readonly productId: string;
    readonly productNameSnapshot: string;
    readonly productTypeSnapshot: string;
    readonly unitSnapshot: string;
    readonly qty: string;
    readonly voidedQty: string;
    readonly remainingQty: string;
    readonly unitPrice: string;
    readonly subtotal: string;
    readonly netSubtotal: string;
    readonly totalCogs: string | null;
    readonly netCogs: string | null;
    readonly profit: string | null;
    readonly netProfit: string | null;
    readonly batches: readonly {
      readonly batchId: string;
      readonly batchCode: string;
      readonly qty: string;
      readonly unitCost: string | null;
      readonly totalCost: string | null;
    }[];
  }[];
  readonly voidItems: readonly SaleVoidItemRow[];
  readonly mentoringRecords: readonly {
    readonly id: string;
    readonly mentoringNumber: string;
    readonly productNameSnapshot: string;
    readonly durationMonthsSnapshot: number;
    readonly startDate: string;
    readonly endDate: string;
    readonly status: string;
  }[];
  readonly reviewToken: SaleReviewTokenInfo | null;
}

export interface SalesServiceContract {
  listSales(
    query: SaleListQuery,
    options: { readonly includeProfit: boolean },
  ): Promise<readonly SaleListRow[]>;
  getSaleDetail(
    id: string,
    options: { readonly includeProfit: boolean },
  ): Promise<SaleDetailResponse>;
  createSale(
    input: CreatePosSaleInput,
    userId: string,
    options?: { readonly includeProfit?: boolean },
  ): Promise<{
    readonly sale: SaleListRow;
    readonly mentoringCreatedCount: number;
    readonly reviewToken: {
      readonly token: string;
      readonly expiresAt: string;
    } | null;
    readonly items: readonly {
      readonly id: string;
      readonly productId: string;
      readonly productName: string;
      readonly baseUnit: string;
      readonly qty: number;
      readonly unitPrice: number;
      readonly subtotal: number;
    }[];
  }>;
  voidSale(
    saleId: string,
    input: VoidSaleInput,
    userId: string,
    options?: { readonly includeProfit?: boolean },
  ): Promise<{
    readonly sale: SaleListRow;
    readonly voidNumber: string;
    readonly totalLossAmount: string | null;
  }>;
  extendReviewToken(
    saleId: string,
    input: ExtendReviewTokenInput,
    userId: string,
  ): Promise<SaleReviewTokenInfo>;
  listSaleVoidItems(
    query: VoidListQuery,
    options: { readonly includeProfit: boolean },
  ): Promise<VoidListResponse>;
}

function toSaleListRow(row: typeof sales.$inferSelect, includeProfit: boolean): SaleListRow {
  const totalAmountCents = toCents(row.totalAmount);
  const totalCostCents = toCents(row.totalCost);
  const voidedAmountCents = toCents(row.voidedAmount);
  const voidedCostCents = toCents(row.voidedCost);

  const isFullVoid = row.status === SALE_STATUS.Void;
  const netAmountCents = isFullVoid ? 0 : Math.max(0, totalAmountCents - voidedAmountCents);
  const netCostCents = isFullVoid ? 0 : Math.max(0, totalCostCents - voidedCostCents);
  const netProfitCents = netAmountCents - netCostCents;

  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    customerNameSnapshot: row.customerNameSnapshot,
    customerPhoneSnapshot: row.customerPhoneSnapshot,
    customerAddressSnapshot: row.customerAddressSnapshot,
    saleDate: row.saleDate,
    totalAmount: row.totalAmount,
    totalCost: includeProfit ? row.totalCost : null,
    totalProfit: includeProfit ? row.totalProfit : null,
    voidedAmount: row.voidedAmount,
    voidedCost: includeProfit ? row.voidedCost : null,
    netAmount: fromCentsToDecimal(netAmountCents),
    netProfit: includeProfit ? fromCentsToDecimal(netProfitCents) : null,
    paymentMethod: row.paymentMethod,
    paidAmount: row.paidAmount,
    status: row.status,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapVoidItemRow(
  row: {
    readonly item: typeof saleVoidItems.$inferSelect;
    readonly header: typeof saleVoids.$inferSelect;
    readonly sale: typeof sales.$inferSelect;
  },
  includeProfit: boolean,
): SaleVoidItemRow {
  return {
    id: row.item.id,
    voidNumber: row.header.voidNumber,
    voidDate: row.header.voidDate,
    reason: row.header.reason,
    saleId: row.sale.id,
    invoiceNumber: row.sale.invoiceNumber,
    saleDate: row.sale.saleDate,
    customerNameSnapshot: row.sale.customerNameSnapshot,
    productId: row.item.productId,
    productNameSnapshot: row.item.productNameSnapshot,
    unitSnapshot: row.item.unitSnapshot,
    qtyVoided: row.item.qtyVoided,
    condition: row.item.condition,
    restoredToStock: row.item.restoredToStock,
    unitPrice: row.item.unitPrice,
    voidAmount: row.item.voidAmount,
    unitCost: includeProfit ? row.item.unitCost : null,
    totalCost: includeProfit ? row.item.totalCost : null,
    lossAmount: includeProfit ? row.item.lossAmount : null,
    createdAt: row.item.createdAt.toISOString(),
  };
}

export async function queryVoidItemsReport(
  db: DbClient,
  query: VoidListQuery,
  options: { readonly includeProfit: boolean },
): Promise<VoidListResponse> {
  const conditions = [];
  if (query.productId) conditions.push(eq(saleVoidItems.productId, query.productId));
  if (query.condition) conditions.push(eq(saleVoidItems.condition, query.condition));
  if (query.startDate) conditions.push(gte(saleVoids.voidDate, query.startDate));
  if (query.endDate) conditions.push(lte(saleVoids.voidDate, query.endDate));

  const q = query.search?.trim();
  if (q) {
    conditions.push(
      or(
        ilike(saleVoids.voidNumber, `%${q}%`),
        ilike(sales.invoiceNumber, `%${q}%`),
        ilike(sales.customerNameSnapshot, `%${q}%`),
        ilike(saleVoidItems.productNameSnapshot, `%${q}%`),
        ilike(saleVoids.reason, `%${q}%`),
      ),
    );
  }

  const rows = await db
    .select({
      item: saleVoidItems,
      header: saleVoids,
      sale: sales,
    })
    .from(saleVoidItems)
    .innerJoin(saleVoids, eq(saleVoidItems.saleVoidId, saleVoids.id))
    .innerJoin(sales, eq(saleVoidItems.saleId, sales.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(saleVoidItems.createdAt))
    .limit(query.limit)
    .offset(query.offset);

  let totalQtyVoided = 0;
  let totalRestoredQty = 0;
  let totalDamagedQty = 0;
  let totalVoidAmountCents = 0;
  let totalLossAmountCents = 0;

  for (const r of rows) {
    const qty = Number(r.item.qtyVoided);
    totalQtyVoided += qty;
    if (r.item.restoredToStock) {
      totalRestoredQty += qty;
    } else {
      totalDamagedQty += qty;
    }
    totalVoidAmountCents += toCents(r.item.voidAmount);
    totalLossAmountCents += toCents(r.item.lossAmount);
  }

  return {
    items: rows.map((r) => mapVoidItemRow(r, options.includeProfit)),
    summary: {
      totalVoidItems: rows.length,
      totalQtyVoided: totalQtyVoided.toFixed(3),
      totalRestoredQty: totalRestoredQty.toFixed(3),
      totalDamagedQty: totalDamagedQty.toFixed(3),
      totalVoidAmount: fromCentsToDecimal(totalVoidAmountCents),
      totalLossAmount: options.includeProfit ? fromCentsToDecimal(totalLossAmountCents) : null,
    },
  };
}

export function createSalesService(db: DbClient): SalesServiceContract {
  return {
    async listSales(query, options) {
      const conditions = [];
      if (query.startDate) conditions.push(gte(sales.saleDate, query.startDate));
      if (query.endDate) conditions.push(lte(sales.saleDate, query.endDate));
      if (query.status) conditions.push(eq(sales.status, query.status));

      const rows = await db
        .select()
        .from(sales)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(sales.saleDate), desc(sales.createdAt))
        .limit(query.limit)
        .offset(query.offset);

      return rows.map((row) => toSaleListRow(row, options.includeProfit));
    },

    async getSaleDetail(id, options) {
      const [sale] = await db.select().from(sales).where(eq(sales.id, id)).limit(1);
      if (!sale) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Nota penjualan tidak ditemukan.');
      }

      const items = await db.select().from(saleItems).where(eq(saleItems.saleId, id));
      const itemIds = items.map((i) => i.id);

      const [batchRows, voidRows, mentoringRows, creatorRows, voidActorRows, tokenRows, reviewRows] =
        await Promise.all([
          itemIds.length > 0
            ? db
                .select({
                  saleItemId: saleItemBatches.saleItemId,
                  batchId: saleItemBatches.batchId,
                  batchCode: productBatches.batchCode,
                  qty: saleItemBatches.qty,
                  unitCost: saleItemBatches.unitCost,
                  totalCost: saleItemBatches.totalCost,
                })
                .from(saleItemBatches)
                .innerJoin(productBatches, eq(saleItemBatches.batchId, productBatches.id))
                .where(inArray(saleItemBatches.saleItemId, itemIds))
            : Promise.resolve([]),
          db
            .select({
              item: saleVoidItems,
              header: saleVoids,
              sale: sales,
            })
            .from(saleVoidItems)
            .innerJoin(saleVoids, eq(saleVoidItems.saleVoidId, saleVoids.id))
            .innerJoin(sales, eq(saleVoidItems.saleId, sales.id))
            .where(eq(saleVoidItems.saleId, id))
            .orderBy(desc(saleVoidItems.createdAt)),
          db
            .select({
              id: mentoringRecords.id,
              mentoringNumber: mentoringRecords.mentoringNumber,
              productNameSnapshot: mentoringRecords.productNameSnapshot,
              durationMonthsSnapshot: mentoringRecords.durationMonthsSnapshot,
              startDate: mentoringRecords.startDate,
              endDate: mentoringRecords.endDate,
              status: mentoringRecords.status,
            })
            .from(mentoringRecords)
            .where(eq(mentoringRecords.saleId, id)),
          sale.createdBy
            ? db
                .select({ name: users.name })
                .from(users)
                .where(eq(users.id, sale.createdBy))
                .limit(1)
            : Promise.resolve([]),
          sale.voidedBy
            ? db
                .select({ name: users.name })
                .from(users)
                .where(eq(users.id, sale.voidedBy))
                .limit(1)
            : Promise.resolve([]),
          db
            .select({
              token: reviewTokens.token,
              status: reviewTokens.status,
              expiresAt: reviewTokens.expiresAt,
              submittedAt: reviewTokens.submittedAt,
            })
            .from(reviewTokens)
            .where(eq(reviewTokens.saleId, id))
            .limit(1),
          db
            .select({ productId: cmsProductReviews.productId })
            .from(cmsProductReviews)
            .where(eq(cmsProductReviews.saleId, id)),
        ]);

      const activeProductIds = new Set<string>();
      const netQtyByProd = new Map<string, number>();
      for (const item of items) {
        const net = Math.max(0, Number(item.qty) - Number(item.voidedQty));
        netQtyByProd.set(item.productId, (netQtyByProd.get(item.productId) ?? 0) + net);
      }
      for (const [prodId, netQty] of netQtyByProd.entries()) {
        if (netQty > 1e-9) activeProductIds.add(prodId);
      }
      const reviewedProductIds = new Set(reviewRows.map((r) => r.productId));
      let reviewedProductsCount = 0;
      for (const prodId of activeProductIds) {
        if (reviewedProductIds.has(prodId)) reviewedProductsCount += 1;
      }
      const totalReviewableProductsCount = activeProductIds.size;

      const batchesByItemId = new Map<string, typeof batchRows>();
      for (const row of batchRows) {
        const list = batchesByItemId.get(row.saleItemId) ?? [];
        list.push(row);
        batchesByItemId.set(row.saleItemId, list);
      }

      return {
        sale: {
          ...toSaleListRow(sale, options.includeProfit),
          createdByName: creatorRows[0]?.name ?? null,
          voidedByName: voidActorRows[0]?.name ?? null,
          voidedAt: sale.voidedAt ? sale.voidedAt.toISOString() : null,
          voidReason: sale.voidReason,
        },
        items: items.map((item) => {
          const remaining = Math.max(0, Number(item.qty) - Number(item.voidedQty));
          const netSubtotalCents = Math.max(
            0,
            toCents(item.subtotal) - toCents(item.voidedSubtotal),
          );
          const netCogsCents = Math.max(0, toCents(item.totalCogs) - toCents(item.voidedCogs));
          const netProfitCents = netSubtotalCents - netCogsCents;
          return {
            id: item.id,
            productId: item.productId,
            productNameSnapshot: item.productNameSnapshot,
            productTypeSnapshot: item.productTypeSnapshot,
            unitSnapshot: item.unitSnapshot,
            qty: item.qty,
            voidedQty: item.voidedQty,
            remainingQty: remaining.toFixed(3),
            unitPrice: item.unitPrice,
            subtotal: item.subtotal,
            netSubtotal: fromCentsToDecimal(netSubtotalCents),
            totalCogs: options.includeProfit ? item.totalCogs : null,
            netCogs: options.includeProfit ? fromCentsToDecimal(netCogsCents) : null,
            profit: options.includeProfit ? item.profit : null,
            netProfit: options.includeProfit ? fromCentsToDecimal(netProfitCents) : null,
            batches: (batchesByItemId.get(item.id) ?? []).map((b) => ({
              batchId: b.batchId,
              batchCode: b.batchCode,
              qty: b.qty,
              unitCost: options.includeProfit ? b.unitCost : null,
              totalCost: options.includeProfit ? b.totalCost : null,
            })),
          };
        }),
        voidItems: voidRows.map((row) => mapVoidItemRow(row, options.includeProfit)),
        mentoringRecords: mentoringRows,
        reviewToken: tokenRows[0]
          ? {
              token: tokenRows[0].token,
              status: tokenRows[0].status,
              expiresAt: tokenRows[0].expiresAt.toISOString(),
              submittedAt: tokenRows[0].submittedAt ? tokenRows[0].submittedAt.toISOString() : null,
              reviewedProductsCount,
              totalReviewableProductsCount,
            }
          : null,
      };
    },

    async createSale(input, userId, options) {
      return db.transaction(async (tx) => {
        const uniqueProductIds = Array.from(new Set(input.items.map((i) => i.productId)));
        const productRows = await tx
          .select()
          .from(products)
          .where(inArray(products.id, uniqueProductIds))
          .for('update');

        const productById = new Map(productRows.map((p) => [p.id, p]));
        const batchRows = await tx
          .select()
          .from(productBatches)
          .where(
            and(
              inArray(productBatches.productId, uniqueProductIds),
              eq(productBatches.isActive, true),
            ),
          )
          .orderBy(asc(productBatches.receivedAt), asc(productBatches.createdAt))
          .for('update');

        const batchesByProduct = new Map<
          string,
          {
            id: string;
            batchCode: string;
            remainingQty: number;
            unitCost: number;
            sellingPrice: number;
          }[]
        >();
        for (const b of batchRows) {
          const list = batchesByProduct.get(b.productId) ?? [];
          list.push({
            id: b.id,
            batchCode: b.batchCode,
            remainingQty: Number(b.remainingQty),
            unitCost: Number(b.unitCost),
            sellingPrice: Number(b.sellingPrice),
          });
          batchesByProduct.set(b.productId, list);
        }

        let totalAmountCents = 0;
        let totalCostCents = 0;

        interface PreparedItem {
          product: typeof products.$inferSelect;
          qty: number;
          unitPriceCents: number;
          subtotalCents: number;
          totalCogsCents: number;
          profitCents: number;
          allocations: ReturnType<typeof allocateBatchesForSaleItem>['allocations'];
        }

        const preparedByCartIdx: PreparedItem[][] = input.items.map(() => []);
        const indexedItems = input.items.map((item, idx) => ({ item, idx }));
        // Proses item yang mengunci batch spesifik lebih dulu agar item FIFO di keranjang yang sama
        // tidak menyerobot stok batch yang sudah dipilih secara eksplisit.
        const processingOrder = [
          ...indexedItems.filter((entry) => Boolean(entry.item.preferredBatchId)),
          ...indexedItems.filter((entry) => !entry.item.preferredBatchId),
        ];

        for (const { item, idx } of processingOrder) {
          const prod = productById.get(item.productId);
          if (!prod || !prod.isActive) {
            throw new DomainError(
              ERROR_CODE.NotFound,
              404,
              `Produk (${item.productId}) tidak ditemukan atau tidak aktif.`,
            );
          }

          assertValidProductQty(prod.productType as ProductType, item.qty, prod.name);

          const overridePriceCents =
            item.unitPrice !== undefined ? toCents(item.unitPrice) : undefined;
          const fallbackSellingPriceCents = toCents(prod.sellingPrice);
          const productBatchesPool = batchesByProduct.get(prod.id) ?? [];

          if (productBatchesPool.length > 0) {
            const allocRes = allocateBatchesForSaleItem(
              productBatchesPool,
              item.qty,
              item.preferredBatchId,
            );

            for (const alloc of allocRes.allocations) {
              const target = productBatchesPool.find((b) => b.id === alloc.batchId);
              if (target) {
                target.remainingQty = Math.max(0, target.remainingQty - alloc.qtyTaken);
              }
            }

            const pricedGroups = groupAllocationsBySellingPrice(
              allocRes.allocations,
              fallbackSellingPriceCents,
              overridePriceCents,
            );

            for (const group of pricedGroups) {
              const profitCents = computeSimpleProfitCents(
                group.subtotalCents,
                group.totalCogsCents,
              );
              totalAmountCents += group.subtotalCents;
              totalCostCents += group.totalCogsCents;
              preparedByCartIdx[idx]?.push({
                product: prod,
                qty: group.qty,
                unitPriceCents: group.unitPriceCents,
                subtotalCents: group.subtotalCents,
                totalCogsCents: group.totalCogsCents,
                profitCents,
                allocations: group.allocations,
              });
            }
          } else {
            const availableDirect = Number(prod.stockQty);
            if (availableDirect + 1e-9 < item.qty) {
              throw new DomainError(
                ERROR_CODE.InsufficientStock,
                422,
                `Stok '${prod.name}' (${String(availableDirect)}) tidak mencukupi.`,
              );
            }
            const unitPriceCents = overridePriceCents ?? fallbackSellingPriceCents;
            const subtotalCents = Math.round(item.qty * unitPriceCents);
            const itemCogsCents = Math.round(item.qty * toCents(prod.lastPurchasePrice));
            const profitCents = computeSimpleProfitCents(subtotalCents, itemCogsCents);

            totalAmountCents += subtotalCents;
            totalCostCents += itemCogsCents;

            preparedByCartIdx[idx]?.push({
              product: prod,
              qty: item.qty,
              unitPriceCents,
              subtotalCents,
              totalCogsCents: itemCogsCents,
              profitCents,
              allocations: [],
            });
          }
        }

        const preparedItems: PreparedItem[] = preparedByCartIdx.flat();

        const totalProfitCents = computeSimpleProfitCents(totalAmountCents, totalCostCents);
        const totalAmountNumber = fromCentsToNumber(totalAmountCents);
        const paidAmountCents =
          input.paidAmount !== undefined ? toCents(input.paidAmount) : totalAmountCents;

        if (paidAmountCents < totalAmountCents) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            `Nominal pembayaran (${fromCentsToDecimal(paidAmountCents)}) tidak boleh kurang dari total belanja (${totalAmountNumber.toFixed(2)}).`,
          );
        }

        const invoiceNumber = await nextDocumentNumber(tx, 'SALE', 'INV', input.saleDate);

        const [createdSale] = await tx
          .insert(sales)
          .values({
            invoiceNumber,
            customerNameSnapshot: input.customerName.trim() || 'Pelanggan Umum',
            customerPhoneSnapshot: input.customerPhone?.trim() || null,
            customerAddressSnapshot: input.customerAddress?.trim() || null,
            saleDate: input.saleDate,
            totalAmount: fromCentsToDecimal(totalAmountCents),
            totalCost: fromCentsToDecimal(totalCostCents),
            totalProfit: fromCentsToDecimal(totalProfitCents),
            paymentMethod: input.paymentMethod,
            paidAmount: fromCentsToDecimal(paidAmountCents),
            status: SALE_STATUS.Completed,
            notes: input.notes?.trim() || null,
            createdBy: userId,
          })
          .returning();

        if (!createdSale) {
          throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal menyimpan transaksi POS.');
        }

        let mentoringCreatedCount = 0;
        const createdItemSummaries: {
          readonly id: string;
          readonly productId: string;
          readonly productName: string;
          readonly baseUnit: string;
          readonly qty: number;
          readonly unitPrice: number;
          readonly subtotal: number;
        }[] = [];

        const mentoringCandidatesByProduct = new Map<
          string,
          {
            product: typeof products.$inferSelect;
            firstSaleItemId: string;
            totalQty: number;
          }
        >();

        for (const pItem of preparedItems) {
          const [createdSaleItem] = await tx
            .insert(saleItems)
            .values({
              saleId: createdSale.id,
              productId: pItem.product.id,
              productNameSnapshot: pItem.product.name,
              productTypeSnapshot: pItem.product.productType,
              unitSnapshot: pItem.product.baseUnit,
              qty: pItem.qty.toFixed(3),
              unitPrice: fromCentsToDecimal(pItem.unitPriceCents),
              subtotal: fromCentsToDecimal(pItem.subtotalCents),
              totalCogs: fromCentsToDecimal(pItem.totalCogsCents),
              profit: fromCentsToDecimal(pItem.profitCents),
            })
            .returning();

          if (createdSaleItem) {
            createdItemSummaries.push({
              id: createdSaleItem.id,
              productId: pItem.product.id,
              productName: pItem.product.name,
              baseUnit: pItem.product.baseUnit,
              qty: pItem.qty,
              unitPrice: fromCentsToNumber(pItem.unitPriceCents),
              subtotal: fromCentsToNumber(pItem.subtotalCents),
            });

            const existingCandidate = mentoringCandidatesByProduct.get(pItem.product.id);
            if (existingCandidate) {
              existingCandidate.totalQty += pItem.qty;
            } else {
              mentoringCandidatesByProduct.set(pItem.product.id, {
                product: pItem.product,
                firstSaleItemId: createdSaleItem.id,
                totalQty: pItem.qty,
              });
            }
          }

          const nextProductStock = Math.max(0, Number(pItem.product.stockQty) - pItem.qty);
          pItem.product.stockQty = nextProductStock.toFixed(3);

          await tx
            .update(products)
            .set({ stockQty: nextProductStock.toFixed(3), updatedAt: new Date() })
            .where(eq(products.id, pItem.product.id));

          if (pItem.allocations.length > 0 && createdSaleItem) {
            for (const alloc of pItem.allocations) {
              await tx.insert(saleItemBatches).values({
                saleItemId: createdSaleItem.id,
                batchId: alloc.batchId,
                qty: alloc.qtyTaken.toFixed(3),
                unitCost: alloc.unitCost.toFixed(2),
                totalCost: fromCentsToDecimal(alloc.totalCostCents),
              });

              const [currentBatch] = await tx
                .select({ remainingQty: productBatches.remainingQty })
                .from(productBatches)
                .where(eq(productBatches.id, alloc.batchId))
                .limit(1);

              const nextBatchRem = Math.max(
                0,
                Number(currentBatch?.remainingQty ?? 0) - alloc.qtyTaken,
              );

              await tx
                .update(productBatches)
                .set({
                  remainingQty: nextBatchRem.toFixed(3),
                  updatedAt: new Date(),
                })
                .where(eq(productBatches.id, alloc.batchId));

              await tx.insert(stockMovements).values({
                productId: pItem.product.id,
                batchId: alloc.batchId,
                movementType: STOCK_MOVEMENT_TYPE.SaleOut,
                qtyDelta: (-alloc.qtyTaken).toFixed(3),
                balanceAfter: nextProductStock.toFixed(3),
                unitCost: alloc.unitCost.toFixed(2),
                referenceType: 'SALE',
                referenceId: createdSale.id,
                notes: `Penjualan ${invoiceNumber} (${alloc.batchCode})`,
                createdBy: userId,
              });
            }
          } else {
            await tx.insert(stockMovements).values({
              productId: pItem.product.id,
              batchId: null,
              movementType: STOCK_MOVEMENT_TYPE.SaleOut,
              qtyDelta: (-pItem.qty).toFixed(3),
              balanceAfter: nextProductStock.toFixed(3),
              unitCost: pItem.product.lastPurchasePrice,
              referenceType: 'SALE',
              referenceId: createdSale.id,
              notes: `Penjualan ${invoiceNumber}`,
              createdBy: userId,
            });
          }
        }

        for (const candidate of mentoringCandidatesByProduct.values()) {
          if (
            isQualifiedForMentoring({
              hasMentoringBenefit: candidate.product.hasMentoringBenefit,
              durationMonths: candidate.product.mentoringDurationMonths,
              minQty: Number(candidate.product.mentoringMinQty),
              purchasedQty: candidate.totalQty,
            })
          ) {
            const mentoringNumber = await nextDocumentNumber(
              tx,
              'MENTORING',
              'PDM',
              input.saleDate,
            );
            const endDate = addMonthsIsoDate(
              input.saleDate,
              candidate.product.mentoringDurationMonths,
            );
            await tx.insert(mentoringRecords).values({
              mentoringNumber,
              saleId: createdSale.id,
              saleItemId: candidate.firstSaleItemId,
              productId: candidate.product.id,
              productNameSnapshot: candidate.product.name,
              unitSnapshot: candidate.product.baseUnit,
              qtyPurchased: candidate.totalQty.toFixed(3),
              minQtySnapshot: candidate.product.mentoringMinQty,
              durationMonthsSnapshot: candidate.product.mentoringDurationMonths,
              customerName: createdSale.customerNameSnapshot,
              customerPhone: createdSale.customerPhoneSnapshot,
              customerAddress: createdSale.customerAddressSnapshot,
              startDate: input.saleDate,
              endDate,
              status: MENTORING_STATUS.Active,
              notes: null,
              createdBy: userId,
            });
            mentoringCreatedCount += 1;
          }
        }

        for (const prodId of uniqueProductIds) {
          await syncProductActiveFifoPrices(tx, prodId);
        }

        const reviewTokenValue = randomBytes(24).toString('hex');
        const reviewExpiresAt = new Date(
          Date.now() + DEFAULT_REVIEW_TOKEN_DAYS * 24 * 60 * 60 * 1000,
        );
        await tx.insert(reviewTokens).values({
          saleId: createdSale.id,
          token: reviewTokenValue,
          status: REVIEW_TOKEN_STATUS.Active,
          expiresAt: reviewExpiresAt,
        });

        return {
          sale: toSaleListRow(createdSale, options?.includeProfit ?? true),
          mentoringCreatedCount,
          reviewToken: {
            token: reviewTokenValue,
            expiresAt: reviewExpiresAt.toISOString(),
          },
          items: createdItemSummaries,
        };
      });
    },

    async voidSale(saleId, input, userId, options) {
      return db.transaction(async (tx) => {
        const [sale] = await tx
          .select()
          .from(sales)
          .where(eq(sales.id, saleId))
          .for('update')
          .limit(1);
        if (!sale) {
          throw new DomainError(ERROR_CODE.NotFound, 404, 'Nota penjualan tidak ditemukan.');
        }
        if (sale.status === SALE_STATUS.Void) {
          throw new DomainError(
            ERROR_CODE.Conflict,
            409,
            'Seluruh item pada nota ini sudah dibatalkan (VOID).',
          );
        }

        const items = await tx.select().from(saleItems).where(eq(saleItems.saleId, sale.id));
        const itemById = new Map(items.map((i) => [i.id, i]));
        const itemIds = items.map((i) => i.id);
        const itemBatchRows =
          itemIds.length > 0
            ? await tx
                .select()
                .from(saleItemBatches)
                .where(inArray(saleItemBatches.saleItemId, itemIds))
            : [];

        const batchesBySaleItem = new Map<string, (typeof itemBatchRows)[number][]>();
        for (const row of itemBatchRows) {
          const list = batchesBySaleItem.get(row.saleItemId) ?? [];
          list.push(row);
          batchesBySaleItem.set(row.saleItemId, list);
        }

        // Jika `input.items` tidak dikirim (legacy/full void), void semua sisa qty dengan kondisi GOOD
        const requestedItems =
          input.items && input.items.length > 0
            ? input.items
            : items
                .map((i) => ({
                  saleItemId: i.id,
                  qty: Math.max(0, Number(i.qty) - Number(i.voidedQty)),
                  condition: VOID_ITEM_CONDITION.Good,
                }))
                .filter((x) => x.qty > 1e-9);

        if (requestedItems.length === 0) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            'Pilih minimal 1 item yang akan di-void.',
          );
        }

        const seenItemIds = new Set<string>();
        for (const reqItem of requestedItems) {
          if (seenItemIds.has(reqItem.saleItemId)) {
            throw new DomainError(
              ERROR_CODE.ValidationError,
              400,
              'Item transaksi tidak boleh duplikat dalam 1 permintaan void.',
            );
          }
          seenItemIds.add(reqItem.saleItemId);
        }

        const voidDate = new Date().toISOString().slice(0, 10);
        const voidNumber = await nextDocumentNumber(tx, 'SALE_VOID', 'VOID', voidDate);

        let batchTotalVoidAmountCents = 0;
        let batchTotalVoidCostCents = 0;
        let batchTotalLossCents = 0;

        interface PreparedVoidLine {
          readonly saleItem: (typeof items)[number];
          readonly product: typeof products.$inferSelect;
          readonly qtyVoided: number;
          readonly condition: string;
          readonly restoredToStock: boolean;
          readonly unitPriceCents: number;
          readonly voidAmountCents: number;
          readonly totalCostCents: number;
          readonly unitCostCents: number;
          readonly lossCents: number;
          readonly batchAllocations: ReturnType<typeof allocateSaleItemBatchesForVoid>['lines'];
        }

        const preparedLines: PreparedVoidLine[] = [];

        for (const reqItem of requestedItems) {
          const saleItem = itemById.get(reqItem.saleItemId);
          if (!saleItem) {
            throw new DomainError(
              ERROR_CODE.NotFound,
              404,
              'Item transaksi yang dipilih tidak ditemukan pada nota ini.',
            );
          }

          const remainingVoidable = Math.max(0, Number(saleItem.qty) - Number(saleItem.voidedQty));
          if (reqItem.qty <= 0 || reqItem.qty > remainingVoidable + 1e-9) {
            throw new DomainError(
              ERROR_CODE.ValidationError,
              400,
              `Jumlah void '${saleItem.productNameSnapshot}' (${String(reqItem.qty)}) melebihi sisa qty terjual (${String(remainingVoidable)}).`,
            );
          }

          if (saleItem.productTypeSnapshot === 'BIBIT_SAWIT' && !Number.isInteger(reqItem.qty)) {
            throw new DomainError(
              ERROR_CODE.ValidationError,
              400,
              `Jumlah void Bibit Sawit '${saleItem.productNameSnapshot}' harus bilangan bulat.`,
            );
          }

          const [prod] = await tx
            .select()
            .from(products)
            .where(eq(products.id, saleItem.productId))
            .limit(1);

          if (!prod) {
            throw new DomainError(
              ERROR_CODE.NotFound,
              404,
              `Produk '${saleItem.productNameSnapshot}' tidak ditemukan.`,
            );
          }

          const unitPriceCents = toCents(saleItem.unitPrice);
          const voidAmountCents = Math.round(reqItem.qty * unitPriceCents);

          const allocRows = batchesBySaleItem.get(saleItem.id) ?? [];
          let totalCostCents: number;
          let batchAllocations: ReturnType<typeof allocateSaleItemBatchesForVoid>['lines'] = [];

          if (allocRows.length > 0) {
            const allocResult = allocateSaleItemBatchesForVoid(
              allocRows.map((a) => ({
                saleItemBatchId: a.id,
                batchId: a.batchId,
                qtySold: Number(a.qty),
                alreadyVoidedQty: Number(a.voidedQty),
                unitCost: Number(a.unitCost),
              })),
              reqItem.qty,
            );
            batchAllocations = allocResult.lines;
            totalCostCents = allocResult.totalCostCents;
          } else {
            const avgCostCents =
              Number(saleItem.qty) > 0
                ? Math.round(toCents(saleItem.totalCogs) / Number(saleItem.qty))
                : toCents(prod.lastPurchasePrice);
            totalCostCents = Math.round(reqItem.qty * avgCostCents);
          }

          const unitCostCents =
            reqItem.qty > 0
              ? Math.round(totalCostCents / reqItem.qty)
              : toCents(prod.lastPurchasePrice);
          const restoredToStock = reqItem.condition === VOID_ITEM_CONDITION.Good;
          const lossCents = restoredToStock ? 0 : totalCostCents;

          batchTotalVoidAmountCents += voidAmountCents;
          batchTotalVoidCostCents += totalCostCents;
          batchTotalLossCents += lossCents;

          preparedLines.push({
            saleItem,
            product: prod,
            qtyVoided: reqItem.qty,
            condition: reqItem.condition,
            restoredToStock,
            unitPriceCents,
            voidAmountCents,
            totalCostCents,
            unitCostCents,
            lossCents,
            batchAllocations,
          });
        }

        const [createdVoid] = await tx
          .insert(saleVoids)
          .values({
            voidNumber,
            saleId: sale.id,
            voidDate,
            reason: input.reason.trim(),
            totalVoidAmount: fromCentsToDecimal(batchTotalVoidAmountCents),
            totalLossAmount: fromCentsToDecimal(batchTotalLossCents),
            createdBy: userId,
          })
          .returning();

        if (!createdVoid) {
          throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal mencatat data void.');
        }

        for (const line of preparedLines) {
          await tx.insert(saleVoidItems).values({
            saleVoidId: createdVoid.id,
            saleId: sale.id,
            saleItemId: line.saleItem.id,
            productId: line.product.id,
            productNameSnapshot: line.saleItem.productNameSnapshot,
            unitSnapshot: line.saleItem.unitSnapshot,
            qtyVoided: line.qtyVoided.toFixed(3),
            condition: line.condition,
            restoredToStock: line.restoredToStock,
            unitPrice: fromCentsToDecimal(line.unitPriceCents),
            voidAmount: fromCentsToDecimal(line.voidAmountCents),
            unitCost: fromCentsToDecimal(line.unitCostCents),
            totalCost: fromCentsToDecimal(line.totalCostCents),
            lossAmount: fromCentsToDecimal(line.lossCents),
          });

          const nextItemVoidedQty = Number(line.saleItem.voidedQty) + line.qtyVoided;
          const nextItemVoidedSubtotalCents =
            toCents(line.saleItem.voidedSubtotal) + line.voidAmountCents;
          const nextItemVoidedCogsCents = toCents(line.saleItem.voidedCogs) + line.totalCostCents;

          await tx
            .update(saleItems)
            .set({
              voidedQty: nextItemVoidedQty.toFixed(3),
              voidedSubtotal: fromCentsToDecimal(nextItemVoidedSubtotalCents),
              voidedCogs: fromCentsToDecimal(nextItemVoidedCogsCents),
            })
            .where(eq(saleItems.id, line.saleItem.id));

          // Update object in memory to evaluate whether whole invoice is now voided
          line.saleItem.voidedQty = nextItemVoidedQty.toFixed(3);

          for (const alloc of line.batchAllocations) {
            await tx
              .update(saleItemBatches)
              .set({ voidedQty: alloc.nextVoidedQty.toFixed(3) })
              .where(eq(saleItemBatches.id, alloc.saleItemBatchId));
          }

          if (line.restoredToStock) {
            const nextProductStock = Number(line.product.stockQty) + line.qtyVoided;
            await tx
              .update(products)
              .set({ stockQty: nextProductStock.toFixed(3), updatedAt: new Date() })
              .where(eq(products.id, line.product.id));

            if (line.batchAllocations.length > 0) {
              for (const alloc of line.batchAllocations) {
                const [batch] = await tx
                  .select({ remainingQty: productBatches.remainingQty })
                  .from(productBatches)
                  .where(eq(productBatches.id, alloc.batchId))
                  .limit(1);

                const nextBatchRem = Number(batch?.remainingQty ?? 0) + alloc.qtyVoided;
                await tx
                  .update(productBatches)
                  .set({ remainingQty: nextBatchRem.toFixed(3), updatedAt: new Date() })
                  .where(eq(productBatches.id, alloc.batchId));

                await tx.insert(stockMovements).values({
                  productId: line.product.id,
                  batchId: alloc.batchId,
                  movementType: STOCK_MOVEMENT_TYPE.SaleVoidIn,
                  qtyDelta: alloc.qtyVoided.toFixed(3),
                  balanceAfter: nextProductStock.toFixed(3),
                  unitCost: alloc.unitCost.toFixed(2),
                  referenceType: 'SALE_VOID',
                  referenceId: createdVoid.id,
                  notes: `Void ${sale.invoiceNumber} (${voidNumber}) — Masih Bisa Dijual: ${input.reason.trim()}`,
                  createdBy: userId,
                });
              }
            } else {
              await tx.insert(stockMovements).values({
                productId: line.product.id,
                batchId: null,
                movementType: STOCK_MOVEMENT_TYPE.SaleVoidIn,
                qtyDelta: line.qtyVoided.toFixed(3),
                balanceAfter: nextProductStock.toFixed(3),
                unitCost: fromCentsToDecimal(line.unitCostCents),
                referenceType: 'SALE_VOID',
                referenceId: createdVoid.id,
                notes: `Void ${sale.invoiceNumber} (${voidNumber}) — Masih Bisa Dijual: ${input.reason.trim()}`,
                createdBy: userId,
              });
            }
          }

          // Update mentoring status if remaining qty on this item falls below minimum
          const [mentoring] = await tx
            .select()
            .from(mentoringRecords)
            .where(eq(mentoringRecords.saleItemId, line.saleItem.id))
            .limit(1);

          if (mentoring && mentoring.status === MENTORING_STATUS.Active) {
            const remainingSoldQty = Math.max(0, Number(line.saleItem.qty) - nextItemVoidedQty);
            if (remainingSoldQty + 1e-9 < Number(mentoring.minQtySnapshot)) {
              await tx
                .update(mentoringRecords)
                .set({
                  qtyPurchased: remainingSoldQty.toFixed(3),
                  status: MENTORING_STATUS.Cancelled,
                  notes: `Dibatalkan otomatis karena item nota ${sale.invoiceNumber} di-VOID (${input.reason.trim()})`,
                  updatedBy: userId,
                  updatedAt: new Date(),
                })
                .where(eq(mentoringRecords.id, mentoring.id));
            } else {
              await tx
                .update(mentoringRecords)
                .set({
                  qtyPurchased: remainingSoldQty.toFixed(3),
                  updatedBy: userId,
                  updatedAt: new Date(),
                })
                .where(eq(mentoringRecords.id, mentoring.id));
            }
          }
        }

        const restoredProductIds = new Set(
          preparedLines
            .filter((l) => l.condition === VOID_ITEM_CONDITION.Good)
            .map((l) => l.product.id),
        );
        for (const prodId of restoredProductIds) {
          await syncProductActiveFifoPrices(tx, prodId);
        }

        const allFullyVoided = items.every((it) => Number(it.qty) - Number(it.voidedQty) <= 1e-9);
        const nextStatus = allFullyVoided ? SALE_STATUS.Void : SALE_STATUS.PartialVoid;
        const nextSaleVoidedAmountCents = toCents(sale.voidedAmount) + batchTotalVoidAmountCents;
        const nextSaleVoidedCostCents = toCents(sale.voidedCost) + batchTotalVoidCostCents;

        const [updatedSale] = await tx
          .update(sales)
          .set({
            status: nextStatus,
            voidedAmount: fromCentsToDecimal(nextSaleVoidedAmountCents),
            voidedCost: fromCentsToDecimal(nextSaleVoidedCostCents),
            voidedAt: new Date(),
            voidedBy: userId,
            voidReason: input.reason.trim(),
            updatedAt: new Date(),
          })
          .where(eq(sales.id, sale.id))
          .returning();

        if (nextStatus === SALE_STATUS.Void) {
          await tx
            .update(reviewTokens)
            .set({ status: REVIEW_TOKEN_STATUS.Cancelled })
            .where(
              and(
                eq(reviewTokens.saleId, sale.id),
                inArray(reviewTokens.status, [
                  REVIEW_TOKEN_STATUS.Active,
                  REVIEW_TOKEN_STATUS.Expired,
                ]),
              ),
            );
        } else {
          const remainingNetByProd = new Map<string, number>();
          for (const it of items) {
            const net = Math.max(0, Number(it.qty) - Number(it.voidedQty));
            remainingNetByProd.set(it.productId, (remainingNetByProd.get(it.productId) ?? 0) + net);
          }
          const remainingActiveProductIds = Array.from(remainingNetByProd.entries())
            .filter(([, qty]) => qty > 1e-9)
            .map(([prodId]) => prodId);

          if (remainingActiveProductIds.length > 0) {
            const existingReviews = await tx
              .select({ productId: cmsProductReviews.productId })
              .from(cmsProductReviews)
              .where(eq(cmsProductReviews.saleId, sale.id));
            const reviewedSet = new Set(existingReviews.map((r) => r.productId));
            const allRemainingReviewed = remainingActiveProductIds.every((prodId) =>
              reviewedSet.has(prodId),
            );
            if (allRemainingReviewed) {
              await tx
                .update(reviewTokens)
                .set({ status: REVIEW_TOKEN_STATUS.Used })
                .where(
                  and(
                    eq(reviewTokens.saleId, sale.id),
                    eq(reviewTokens.status, REVIEW_TOKEN_STATUS.Active),
                  ),
                );
            }
          }
        }

        return {
          sale: toSaleListRow(updatedSale ?? sale, options?.includeProfit ?? true),
          voidNumber,
          totalLossAmount:
            (options?.includeProfit ?? true) ? fromCentsToDecimal(batchTotalLossCents) : null,
        };
      });
    },

    async extendReviewToken(saleId, input, _userId) {
      return db.transaction(async (tx) => {
        // Kunci urutan baku: sales -> review_tokens (bebas deadlock dengan submitReviewsByToken & voidSale)
        const [sale] = await tx
          .select()
          .from(sales)
          .where(eq(sales.id, saleId))
          .for('update')
          .limit(1);

        if (!sale) {
          throw new DomainError(ERROR_CODE.NotFound, 404, 'Nota penjualan tidak ditemukan.');
        }

        if (sale.status === SALE_STATUS.Void) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            'Tidak dapat memperpanjang tautan ulasan untuk nota yang sudah dibatalkan (VOID).',
          );
        }

        const [existingToken] = await tx
          .select()
          .from(reviewTokens)
          .where(eq(reviewTokens.saleId, sale.id))
          .for('update')
          .limit(1);

        const [soldRows, reviewRows] = await Promise.all([
          tx
            .select({
              productId: saleItems.productId,
              qty: saleItems.qty,
              voidedQty: saleItems.voidedQty,
            })
            .from(saleItems)
            .where(eq(saleItems.saleId, sale.id)),
          tx
            .select({ productId: cmsProductReviews.productId })
            .from(cmsProductReviews)
            .where(eq(cmsProductReviews.saleId, sale.id)),
        ]);

        const netQtyByProd = new Map<string, number>();
        for (const r of soldRows) {
          const net = Math.max(0, Number(r.qty) - Number(r.voidedQty));
          netQtyByProd.set(r.productId, (netQtyByProd.get(r.productId) ?? 0) + net);
        }
        const activeProductIds = Array.from(netQtyByProd.entries())
          .filter(([, qty]) => qty > 1e-9)
          .map(([prodId]) => prodId);

        const reviewedSet = new Set(reviewRows.map((r) => r.productId));
        const reviewedProductsCount = activeProductIds.filter((pid) => reviewedSet.has(pid)).length;
        const totalReviewableProductsCount = activeProductIds.length;

        if (totalReviewableProductsCount === 0) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            'Tidak ada produk aktif yang dapat diulas pada nota ini.',
          );
        }

        if (reviewedProductsCount >= totalReviewableProductsCount) {
          throw new DomainError(
            ERROR_CODE.Conflict,
            409,
            'Seluruh produk pada nota ini sudah selesai diulas oleh pelanggan.',
          );
        }

        const now = new Date();
        const extraMs = input.extraDays * 24 * 60 * 60 * 1000;
        const maxHorizonMs = now.getTime() + 180 * 24 * 60 * 60 * 1000;

        if (!existingToken) {
          const newToken = randomBytes(24).toString('hex');
          const nextExpiresAt = new Date(Math.min(now.getTime() + extraMs, maxHorizonMs));
          await tx.insert(reviewTokens).values({
            saleId: sale.id,
            token: newToken,
            status: REVIEW_TOKEN_STATUS.Active,
            expiresAt: nextExpiresAt,
          });
          return {
            token: newToken,
            status: REVIEW_TOKEN_STATUS.Active,
            expiresAt: nextExpiresAt.toISOString(),
            submittedAt: null,
            reviewedProductsCount,
            totalReviewableProductsCount,
          };
        }

        const baseTime =
          existingToken.status === REVIEW_TOKEN_STATUS.Active &&
          existingToken.expiresAt.getTime() > now.getTime()
            ? existingToken.expiresAt.getTime()
            : now.getTime();
        if (
          !input.regenerateToken &&
          existingToken.status === REVIEW_TOKEN_STATUS.Active &&
          baseTime >= maxHorizonMs
        ) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            'Masa berlaku tautan ulasan sudah mencapai batas maksimal 180 hari dari hari ini.',
          );
        }
        const nextExpiresAt = new Date(Math.min(baseTime + extraMs, maxHorizonMs));
        const nextTokenValue = input.regenerateToken
          ? randomBytes(24).toString('hex')
          : existingToken.token;

        const [updated] = await tx
          .update(reviewTokens)
          .set({
            token: nextTokenValue,
            status: REVIEW_TOKEN_STATUS.Active,
            expiresAt: nextExpiresAt,
          })
          .where(eq(reviewTokens.id, existingToken.id))
          .returning();

        const finalRow = updated ?? existingToken;
        return {
          token: finalRow.token,
          status: finalRow.status,
          expiresAt: finalRow.expiresAt.toISOString(),
          submittedAt: finalRow.submittedAt ? finalRow.submittedAt.toISOString() : null,
          reviewedProductsCount,
          totalReviewableProductsCount,
        };
      });
    },

    async listSaleVoidItems(query, options) {
      return queryVoidItemsReport(db, query, options);
    },
  };
}
