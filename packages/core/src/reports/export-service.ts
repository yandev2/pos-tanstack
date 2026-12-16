import {
  ALL_EXPORT_MODULES,
  BATCH_AGE_STATUS,
  ERROR_CODE,
  EXPORT_JOB_STATUS,
  EXPORT_MODULE,
  EXPORT_MODULE_CATALOG,
  EXPORT_RETENTION_DAYS,
  MENTORING_STATUS,
  PAYMENT_METHOD,
  PERMISSION,
  PRODUCT_TYPE,
  REVIEW_STATUS,
  SALE_STATUS,
  USER_ROLE,
  VOID_ITEM_CONDITION,
  type CreateExportJobInput,
  type ExportModule,
} from '@repo/contracts';
import {
  appSettings,
  cmsProductReviews,
  cmsSettings,
  exportJobs,
  inboundEntries,
  inboundItems,
  mentoringRecords,
  productBatches,
  products,
  rolePermissions,
  saleItemBatches,
  saleItems,
  saleVoidItems,
  saleVoids,
  sales,
  stockOpnames,
  users,
  type DbClient,
} from '@repo/db';
import type { StorageProvider } from '@repo/storage';
import { and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import {
  DomainError,
  sanitizePublicErrorMessage,
  toSafeUserErrorMessage,
} from '../common/errors.js';
import { toCents } from '../common/money.js';
import { nextDocumentNumber } from '../common/sequence.js';
import { evaluateSeedlingBatchAgeStatus } from '../inventory/batch-engine.js';
import {
  INT_NUM_FMT,
  PERCENT_NUM_FMT,
  QTY_NUM_FMT,
  RUPIAH_NUM_FMT,
  addReportTableSheet,
  applySemanticCellStyle,
  computeMarginRatio,
  configurePrintLayout,
  describeMentoringRemaining,
  formatIndoDate,
  labelBatchAgeStatus,
  labelMentoringStatus,
  labelOpnameReason,
  labelPaymentMethod,
  labelProductType,
  labelSaleStatus,
  labelStockStatus,
  labelSupplierType,
  labelVoidCondition,
  sanitizeExcelText,
  toNum,
  writeSheetBanner,
  type ReportColumnDef,
  type SemanticTone,
  type SheetBannerContext,
} from './export-excel-utils.js';

export const XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' as const;

const RETENTION_MS = EXPORT_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

export interface ExportJobListItem {
  readonly id: string;
  readonly jobNumber: string;
  readonly modules: readonly ExportModule[];
  readonly includeAllModules: boolean;
  readonly dateFrom: string | null;
  readonly dateTo: string | null;
  readonly status: string;
  readonly totalRows: number;
  readonly fileName: string;
  readonly fileSizeBytes: number | null;
  readonly errorMessage: string | null;
  readonly createdByName: string | null;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly expiresAt: string | null;
  readonly expiredAt: string | null;
  readonly createdAt: string;
}

export interface ExportServiceLogger {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

export interface ExportServiceContract {
  listExportJobs(limit?: number): Promise<readonly ExportJobListItem[]>;
  enqueueExportJob(
    input: CreateExportJobInput,
    user: { readonly id: string; readonly name: string; readonly permissions: readonly string[] },
  ): Promise<ExportJobListItem>;
  downloadExportFile(id: string): Promise<{
    readonly fileName: string;
    readonly contentType: string;
    readonly body: Uint8Array;
  }>;
  deleteExportJob(id: string): Promise<void>;
  purgeExpiredExports(): Promise<number>;
  recoverAndStartBackgroundWorkers(): Promise<void>;
  stopBackgroundWorkers(): void;
}

function parseModulesJson(raw: unknown): ExportModule[] {
  if (!Array.isArray(raw)) return [];
  const validSet = new Set<string>(ALL_EXPORT_MODULES);
  return raw.filter((item): item is ExportModule => typeof item === 'string' && validSet.has(item));
}

function toJobListItem(
  row: typeof exportJobs.$inferSelect,
  createdByName: string | null,
): ExportJobListItem {
  return {
    id: row.id,
    jobNumber: row.jobNumber,
    modules: parseModulesJson(row.modulesJson),
    includeAllModules: row.includeAllModules,
    dateFrom: row.dateFrom,
    dateTo: row.dateTo,
    status: row.status,
    totalRows: row.totalRows,
    fileName: row.fileName,
    fileSizeBytes: row.fileSizeBytes,
    errorMessage: row.errorMessage
      ? sanitizePublicErrorMessage(
          row.errorMessage,
          'Proses export gagal karena kendala internal server. Silakan coba ulang.',
        )
      : null,
    createdByName,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    expiredAt: row.expiredAt ? row.expiredAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function centsToRupiah(cents: number): number {
  return Math.round(cents) / 100;
}

interface SummarySectionRow {
  readonly label: string;
  readonly value: string | number;
  readonly note: string;
  readonly numFmt?: string;
  readonly tone?: SemanticTone;
}

function writeSummarySection(
  sheet: ExcelJS.Worksheet,
  startRow: number,
  sectionTitle: string,
  items: readonly SummarySectionRow[],
): number {
  let cursor = startRow;

  sheet.mergeCells(`A${cursor}:E${cursor}`);
  const secCell = sheet.getCell(`A${cursor}`);
  secCell.value = sectionTitle;
  secCell.font = { bold: true, size: 10.5, color: { argb: 'FFFFFFFF' } };
  secCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
  secCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(cursor).height = 22;
  cursor += 1;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!item) continue;
    const row = sheet.getRow(cursor);
    row.height = 20;

    sheet.mergeCells(`A${cursor}:B${cursor}`);
    const labelCell = sheet.getCell(`A${cursor}`);
    labelCell.value = sanitizeExcelText(item.label);
    labelCell.font = { size: 10, color: { argb: 'FF0F172A' } };
    labelCell.alignment = { vertical: 'middle', horizontal: 'left' };

    const valueCell = sheet.getCell(`C${cursor}`);
    valueCell.value = typeof item.value === 'string' ? sanitizeExcelText(item.value) : item.value;
    valueCell.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
    valueCell.alignment = {
      vertical: 'middle',
      horizontal: typeof item.value === 'number' ? 'right' : 'left',
    };
    if (item.numFmt && typeof item.value === 'number') {
      valueCell.numFmt = item.numFmt;
    }

    sheet.mergeCells(`D${cursor}:E${cursor}`);
    const noteCell = sheet.getCell(`D${cursor}`);
    noteCell.value = sanitizeExcelText(item.note);
    noteCell.font = { size: 9.5, italic: true, color: { argb: 'FF475569' } };
    noteCell.alignment = { vertical: 'middle', horizontal: 'left' };

    const bg = i % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
    for (let c = 1; c <= 5; c += 1) {
      const cell = row.getCell(c);
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    }

    if (item.tone) {
      applySemanticCellStyle(valueCell, item.tone);
    }

    cursor += 1;
  }

  return cursor + 1;
}

export function createExportService(
  db: DbClient,
  deps: {
    readonly storageProvider: Required<StorageProvider>;
    readonly logger?: ExportServiceLogger;
  },
): ExportServiceContract {
  const { storageProvider, logger } = deps;
  let isProcessing = false;
  let sweepTimer: ReturnType<typeof setInterval> | null = null;

  async function resolveUserPermissions(userId: string | null): Promise<{
    readonly canViewCost: boolean;
    readonly canViewProfit: boolean;
  }> {
    if (!userId) return { canViewCost: false, canViewProfit: false };
    const [u] = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!u) return { canViewCost: false, canViewProfit: false };
    if (u.role === USER_ROLE.Superadmin) {
      return { canViewCost: true, canViewProfit: true };
    }
    const permRows = await db
      .select({ permission: rolePermissions.permission })
      .from(rolePermissions)
      .where(eq(rolePermissions.role, u.role));
    const permSet = new Set(permRows.map((r) => r.permission));
    return {
      canViewCost: permSet.has(PERMISSION.ProductsViewCost),
      canViewProfit: permSet.has(PERMISSION.ProfitReportView),
    };
  }

  async function buildWorkbookBuffer(
    job: typeof exportJobs.$inferSelect,
    creatorName: string | null,
  ): Promise<{ readonly buffer: Uint8Array; readonly totalRows: number }> {
    const modules = parseModulesJson(job.modulesJson);
    const { canViewCost, canViewProfit } = await resolveUserPermissions(job.createdBy);
    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);

    // Fetch store metadata + core analytical snapshots in parallel for Executive Summary & enrichment
    const saleConds = [];
    if (job.dateFrom) saleConds.push(gte(sales.saleDate, job.dateFrom));
    if (job.dateTo) saleConds.push(lte(sales.saleDate, job.dateTo));

    const voidConds = [];
    if (job.dateFrom) voidConds.push(gte(saleVoids.voidDate, job.dateFrom));
    if (job.dateTo) voidConds.push(lte(saleVoids.voidDate, job.dateTo));

    const opnameConds = [];
    if (job.dateFrom) opnameConds.push(gte(stockOpnames.opnameDate, job.dateFrom));
    if (job.dateTo) opnameConds.push(lte(stockOpnames.opnameDate, job.dateTo));

    const mentoringConds = [];
    if (job.dateFrom) mentoringConds.push(gte(mentoringRecords.startDate, job.dateFrom));
    if (job.dateTo) mentoringConds.push(lte(mentoringRecords.startDate, job.dateTo));

    const [
      storeRows,
      cmsRows,
      allProducts,
      allBatches,
      periodSales,
      periodSaleItems,
      periodVoidItems,
      periodOpnames,
      periodMentoring,
      approvedReviews,
    ] = await Promise.all([
      db.select().from(appSettings).limit(1),
      db.select().from(cmsSettings).limit(1),
      db.select().from(products).orderBy(asc(products.name)),
      db
        .select({
          batch: productBatches,
          productName: products.name,
          sku: products.sku,
          unit: products.baseUnit,
          productType: products.productType,
          maxAgeMonths: products.maxAgeMonths,
        })
        .from(productBatches)
        .innerJoin(products, eq(productBatches.productId, products.id))
        .orderBy(desc(productBatches.receivedAt), asc(productBatches.batchCode)),
      db
        .select({
          sale: sales,
          cashierName: users.name,
        })
        .from(sales)
        .leftJoin(users, eq(sales.createdBy, users.id))
        .where(saleConds.length > 0 ? and(...saleConds) : undefined)
        .orderBy(desc(sales.saleDate), desc(sales.createdAt)),
      db
        .select({
          saleId: sales.id,
          invoiceNumber: sales.invoiceNumber,
          saleDate: sales.saleDate,
          saleStatus: sales.status,
          customerName: sales.customerNameSnapshot,
          item: saleItems,
          sku: products.sku,
        })
        .from(saleItems)
        .innerJoin(sales, eq(saleItems.saleId, sales.id))
        .innerJoin(products, eq(saleItems.productId, products.id))
        .where(saleConds.length > 0 ? and(...saleConds) : undefined)
        .orderBy(desc(sales.saleDate), desc(sales.createdAt)),
      db
        .select({
          voidEntry: saleVoids,
          voidItem: saleVoidItems,
          invoiceNumber: sales.invoiceNumber,
          customerName: sales.customerNameSnapshot,
          staffName: users.name,
        })
        .from(saleVoidItems)
        .innerJoin(saleVoids, eq(saleVoidItems.saleVoidId, saleVoids.id))
        .innerJoin(sales, eq(saleVoids.saleId, sales.id))
        .leftJoin(users, eq(saleVoids.createdBy, users.id))
        .where(voidConds.length > 0 ? and(...voidConds) : undefined)
        .orderBy(desc(saleVoids.voidDate), desc(saleVoids.createdAt)),
      db
        .select({
          opname: stockOpnames,
          productName: products.name,
          sku: products.sku,
          unit: products.baseUnit,
          batchCode: productBatches.batchCode,
          staffName: users.name,
        })
        .from(stockOpnames)
        .innerJoin(products, eq(stockOpnames.productId, products.id))
        .leftJoin(productBatches, eq(stockOpnames.batchId, productBatches.id))
        .leftJoin(users, eq(stockOpnames.createdBy, users.id))
        .where(opnameConds.length > 0 ? and(...opnameConds) : undefined)
        .orderBy(desc(stockOpnames.opnameDate), desc(stockOpnames.createdAt)),
      db
        .select({
          rec: mentoringRecords,
          invoiceNumber: sales.invoiceNumber,
          creatorName: users.name,
        })
        .from(mentoringRecords)
        .innerJoin(sales, eq(mentoringRecords.saleId, sales.id))
        .leftJoin(users, eq(mentoringRecords.createdBy, users.id))
        .where(mentoringConds.length > 0 ? and(...mentoringConds) : undefined)
        .orderBy(desc(mentoringRecords.startDate), desc(mentoringRecords.createdAt)),
      db
        .select({
          productId: cmsProductReviews.productId,
          rating: cmsProductReviews.rating,
        })
        .from(cmsProductReviews)
        .where(eq(cmsProductReviews.status, REVIEW_STATUS.Approved)),
    ]);

    const store = storeRows[0];
    const cms = cmsRows[0];
    const storeName = cms?.siteName || store?.storeName || 'Unit Bisnis Bibit Sawit & Pupuk';
    const contactParts = [
      cms?.storeAddress || store?.storeAddress,
      cms?.whatsappAdmin || store?.storeWhatsapp
        ? `WA: ${cms?.whatsappAdmin || store?.storeWhatsapp}`
        : null,
      cms?.email,
    ].filter((part): part is string => Boolean(part && part.trim()));

    const dateRangeText =
      job.dateFrom && job.dateTo
        ? `${formatIndoDate(job.dateFrom)} s/d ${formatIndoDate(job.dateTo)}`
        : job.dateFrom
          ? `Mulai ${formatIndoDate(job.dateFrom)}`
          : job.dateTo
            ? `Sampai ${formatIndoDate(job.dateTo)}`
            : 'Seluruh Periode (All-Time)';

    const generatedAtText = `${now.toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })} WIB`;

    const banner: SheetBannerContext = {
      storeName,
      storeContactLine: contactParts.join(' • '),
      jobNumber: job.jobNumber,
      dateRangeText,
      creatorName: creatorName ?? 'Sistem',
      generatedAtText,
    };

    // ── Pre-compute cross-module aggregations for Executive Summary & Enrichment ──
    const batchStatsByProduct = new Map<
      string,
      { activeCount: number; costValCents: number; sellValCents: number }
    >();
    let totalActiveBatches = 0;
    let totalAssetCostCents = 0;
    let totalAssetSellCents = 0;
    let readySeedlingBatches = 0;
    let nearOverAgeBatches = 0;
    let overAgeBatches = 0;

    for (const row of allBatches) {
      const remQty = toNum(row.batch.remainingQty);
      if (row.batch.isActive && remQty > 0) {
        totalActiveBatches += 1;
        const costValCents = Math.round(remQty * toCents(row.batch.unitCost));
        const sellValCents = Math.round(remQty * toCents(row.batch.sellingPrice));
        totalAssetCostCents += costValCents;
        totalAssetSellCents += sellValCents;

        const prev = batchStatsByProduct.get(row.batch.productId) ?? {
          activeCount: 0,
          costValCents: 0,
          sellValCents: 0,
        };
        prev.activeCount += 1;
        prev.costValCents += costValCents;
        prev.sellValCents += sellValCents;
        batchStatsByProduct.set(row.batch.productId, prev);

        if (row.productType === PRODUCT_TYPE.BibitSawit && row.batch.plantedAt) {
          const ageEval = evaluateSeedlingBatchAgeStatus({
            plantedAt: new Date(row.batch.plantedAt),
            maxAgeMonths: row.maxAgeMonths,
            now,
          });
          if (ageEval.status === BATCH_AGE_STATUS.Ready) readySeedlingBatches += 1;
          else if (ageEval.status === BATCH_AGE_STATUS.NearOverAge) nearOverAgeBatches += 1;
          else if (ageEval.status === BATCH_AGE_STATUS.OverAge) overAgeBatches += 1;
        }
      }
    }

    const reviewByProduct = new Map<string, { sum: number; count: number }>();
    for (const rev of approvedReviews) {
      const prev = reviewByProduct.get(rev.productId) ?? { sum: 0, count: 0 };
      prev.sum += rev.rating;
      prev.count += 1;
      reviewByProduct.set(rev.productId, prev);
    }

    const itemCountBySale = new Map<string, number>();
    const soldStatsByProduct = new Map<
      string,
      {
        productName: string;
        productType: string;
        unit: string;
        netQty: number;
        netRevCents: number;
        netCostCents: number;
      }
    >();

    let totalNetUnitsSold = 0;
    let bibitNetRevCents = 0;
    let bibitNetProfitCents = 0;
    let pupukNetRevCents = 0;
    let pupukNetProfitCents = 0;

    for (const r of periodSaleItems) {
      itemCountBySale.set(r.saleId, (itemCountBySale.get(r.saleId) ?? 0) + 1);
      if (r.saleStatus === SALE_STATUS.Void) continue;

      const netQty = Math.max(0, toNum(r.item.qty) - toNum(r.item.voidedQty));
      const netRevCents = Math.max(0, toCents(r.item.subtotal) - toCents(r.item.voidedSubtotal));
      const netCostCents = Math.max(0, toCents(r.item.totalCogs) - toCents(r.item.voidedCogs));
      const netProfitCents = netRevCents - netCostCents;

      if (netQty > 0) {
        totalNetUnitsSold += netQty;
        if (r.item.productTypeSnapshot === PRODUCT_TYPE.BibitSawit) {
          bibitNetRevCents += netRevCents;
          bibitNetProfitCents += netProfitCents;
        } else {
          pupukNetRevCents += netRevCents;
          pupukNetProfitCents += netProfitCents;
        }

        const prev = soldStatsByProduct.get(r.item.productId) ?? {
          productName: r.item.productNameSnapshot,
          productType: r.item.productTypeSnapshot,
          unit: r.item.unitSnapshot,
          netQty: 0,
          netRevCents: 0,
          netCostCents: 0,
        };
        prev.netQty += netQty;
        prev.netRevCents += netRevCents;
        prev.netCostCents += netCostCents;
        soldStatsByProduct.set(r.item.productId, prev);
      }
    }

    let activeSalesCount = 0;
    let fullVoidSalesCount = 0;
    let grossRevenueCents = 0;
    let totalVoidAmountCents = 0;
    let netRevenueCents = 0;
    let netCostCents = 0;
    let cashSalesCount = 0;
    let cashNetRevCents = 0;
    let transferSalesCount = 0;
    let transferNetRevCents = 0;

    for (const { sale } of periodSales) {
      const totalCentsVal = toCents(sale.totalAmount);
      const voidAmtCents = toCents(sale.voidedAmount);
      const totalCostVal = toCents(sale.totalCost);
      const voidCostVal = toCents(sale.voidedCost);

      if (sale.status === SALE_STATUS.Void) {
        fullVoidSalesCount += 1;
        grossRevenueCents += totalCentsVal;
        totalVoidAmountCents += totalCentsVal;
        continue;
      }

      activeSalesCount += 1;
      const saleNetRev = Math.max(0, totalCentsVal - voidAmtCents);
      const saleNetCost = Math.max(0, totalCostVal - voidCostVal);
      grossRevenueCents += totalCentsVal;
      totalVoidAmountCents += voidAmtCents;
      netRevenueCents += saleNetRev;
      netCostCents += saleNetCost;

      if (sale.paymentMethod === PAYMENT_METHOD.BankTransfer) {
        transferSalesCount += 1;
        transferNetRevCents += saleNetRev;
      } else {
        cashSalesCount += 1;
        cashNetRevCents += saleNetRev;
      }
    }
    const netProfitCents = netRevenueCents - netCostCents;

    let opnameDamagedUnits = 0;
    let opnameLossCents = 0;
    for (const r of periodOpnames) {
      const delta = toNum(r.opname.qtyDelta);
      if (delta < 0) {
        opnameDamagedUnits += Math.abs(delta);
        opnameLossCents += toCents(r.opname.totalValue);
      }
    }

    let voidDamagedUnits = 0;
    let voidLossCents = 0;
    for (const r of periodVoidItems) {
      if (r.voidItem.condition === VOID_ITEM_CONDITION.Damaged) {
        voidDamagedUnits += toNum(r.voidItem.qtyVoided);
        voidLossCents += toCents(r.voidItem.lossAmount);
      }
    }

    const activeProducts = allProducts.filter((p) => p.isActive);
    const activeBibitCount = activeProducts.filter(
      (p) => p.productType === PRODUCT_TYPE.BibitSawit,
    ).length;
    const activePupukCount = activeProducts.filter(
      (p) => p.productType === PRODUCT_TYPE.Pupuk,
    ).length;
    const lowStockProductsCount = activeProducts.filter((p) => {
      const qty = toNum(p.stockQty);
      return qty > 0 && qty <= toNum(p.minStock);
    }).length;
    const outOfStockProductsCount = activeProducts.filter((p) => toNum(p.stockQty) <= 0).length;

    const activeMentoringCount = periodMentoring.filter(
      (m) => m.rec.status === MENTORING_STATUS.Active,
    ).length;
    const completedMentoringCount = periodMentoring.filter(
      (m) => m.rec.status === MENTORING_STATUS.Expired,
    ).length;
    const cancelledMentoringCount = periodMentoring.filter(
      (m) => m.rec.status === MENTORING_STATUS.Cancelled,
    ).length;

    const topProducts = Array.from(soldStatsByProduct.values())
      .sort((a, b) => b.netRevCents - a.netRevCents)
      .slice(0, 5);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = banner.creatorName;
    workbook.created = now;

    // Create Executive Summary first so it is always Tab 1
    const summarySheet = workbook.addWorksheet('Ringkasan Eksekutif');
    configurePrintLayout(summarySheet);
    writeSheetBanner(summarySheet, 5, 'RINGKASAN EKSEKUTIF LAPORAN OPERASIONAL & BISNIS', banner);
    summarySheet.getColumn(1).width = 24;
    summarySheet.getColumn(2).width = 20;
    summarySheet.getColumn(3).width = 24;
    summarySheet.getColumn(4).width = 24;
    summarySheet.getColumn(5).width = 22;

    const moduleCounts: { sheetName: string; count: number }[] = [];
    let totalRows = 0;

    // ── Build Selected Module Sheets ───────────────────────────────────────────
    for (const mod of modules) {
      if (mod === EXPORT_MODULE.Products) {
        interface ProductExportRow extends Record<string, string | number | null> {
          sku: string;
          name: string;
          productType: string;
          baseUnit: string;
          stockQty: number;
          minStock: number;
          stockStatus: string;
          activeBatchCount: number;
          lastPurchasePrice: number | null;
          sellingPrice: number;
          unitMargin: number | null;
          assetCostVal: number | null;
          assetSellVal: number;
          periodSoldQty: number;
          mentoringInfo: string;
          reviewSummary: string;
          showOnWeb: string;
          isActive: string;
        }

        const dataRows: ProductExportRow[] = allProducts.map((p) => {
          const stockQty = toNum(p.stockQty);
          const minStock = toNum(p.minStock);
          const buyPrice = toNum(p.lastPurchasePrice);
          const sellPrice = toNum(p.sellingPrice);
          const bStats = batchStatsByProduct.get(p.id);
          const sold = soldStatsByProduct.get(p.id);
          const rev = reviewByProduct.get(p.id);
          const assetCostVal = bStats
            ? centsToRupiah(bStats.costValCents)
            : Math.round(stockQty * buyPrice);
          const assetSellVal = bStats
            ? centsToRupiah(bStats.sellValCents)
            : Math.round(stockQty * sellPrice);

          return {
            sku: p.sku,
            name: p.name,
            productType: labelProductType(p.productType),
            baseUnit: p.baseUnit,
            stockQty,
            minStock,
            stockStatus: labelStockStatus(stockQty, minStock),
            activeBatchCount: bStats?.activeCount ?? 0,
            lastPurchasePrice: canViewCost ? buyPrice : null,
            sellingPrice: sellPrice,
            unitMargin: canViewCost ? sellPrice - buyPrice : null,
            assetCostVal: canViewCost ? assetCostVal : null,
            assetSellVal,
            periodSoldQty: sold?.netQty ?? 0,
            mentoringInfo: p.hasMentoringBenefit
              ? `Ya (${p.mentoringDurationMonths} Bln, Min. ${toNum(p.mentoringMinQty)} ${p.baseUnit})`
              : 'Tidak',
            reviewSummary:
              rev && rev.count > 0
                ? `${(rev.sum / rev.count).toFixed(1)} ★ (${rev.count} ulasan)`
                : 'Belum ada ulasan',
            showOnWeb: p.showOnWeb ? 'Tampil' : 'Tersembunyi',
            isActive: p.isActive ? 'Aktif' : 'Nonaktif',
          };
        });

        const cols: ReportColumnDef<ProductExportRow>[] = [
          { header: 'SKU', key: 'sku', width: 16, align: 'center', totalMode: 'label' },
          { header: 'Nama Produk', key: 'name', width: 30 },
          { header: 'Kategori', key: 'productType', width: 14, align: 'center' },
          { header: 'Satuan', key: 'baseUnit', width: 10, align: 'center' },
          {
            header: 'Stok Total',
            key: 'stockQty',
            width: 13,
            numFmt: QTY_NUM_FMT,
            totalMode: 'sum',
          },
          { header: 'Min. Stok', key: 'minStock', width: 12, numFmt: QTY_NUM_FMT },
          {
            header: 'Status Stok',
            key: 'stockStatus',
            width: 15,
            align: 'center',
            semanticTone: (v) =>
              v === 'Stok Habis' ? 'danger' : v === 'Stok Menipis' ? 'warning' : 'success',
          },
          {
            header: 'Batch Aktif',
            key: 'activeBatchCount',
            width: 12,
            numFmt: INT_NUM_FMT,
            totalMode: 'sum',
          },
          ...(canViewCost
            ? [
                {
                  header: 'Harga Beli FIFO (Rp)',
                  key: 'lastPurchasePrice' as const,
                  width: 20,
                  numFmt: RUPIAH_NUM_FMT,
                },
              ]
            : []),
          {
            header: 'Harga Jual Aktif (Rp)',
            key: 'sellingPrice',
            width: 20,
            numFmt: RUPIAH_NUM_FMT,
          },
          ...(canViewCost
            ? [
                {
                  header: 'Untung / Unit (Rp)',
                  key: 'unitMargin' as const,
                  width: 19,
                  numFmt: RUPIAH_NUM_FMT,
                },
                {
                  header: 'Valuasi Modal Stok (Rp)',
                  key: 'assetCostVal' as const,
                  width: 22,
                  numFmt: RUPIAH_NUM_FMT,
                  totalMode: 'sum' as const,
                },
              ]
            : []),
          {
            header: 'Potensi Nilai Jual (Rp)',
            key: 'assetSellVal',
            width: 22,
            numFmt: RUPIAH_NUM_FMT,
            totalMode: 'sum',
          },
          {
            header: 'Terjual (Periode)',
            key: 'periodSoldQty',
            width: 16,
            numFmt: QTY_NUM_FMT,
            totalMode: 'sum',
          },
          { header: 'Benefit Pendampingan', key: 'mentoringInfo', width: 26 },
          { header: 'Rating Ulasan', key: 'reviewSummary', width: 18, align: 'center' },
          { header: 'Etalase Web', key: 'showOnWeb', width: 13, align: 'center' },
          {
            header: 'Status Produk',
            key: 'isActive',
            width: 13,
            align: 'center',
            semanticTone: (v) => (v === 'Aktif' ? 'success' : 'neutral'),
          },
        ];

        const count = addReportTableSheet(workbook, {
          sheetName: 'Produk & Stok',
          reportTitle: 'LAPORAN MASTER PRODUK, VALUASI STOK & PERFORMA PENJUALAN',
          banner,
          columns: cols,
          rows: dataRows,
        });
        moduleCounts.push({ sheetName: 'Produk & Stok', count });
        totalRows += count;
      } else if (mod === EXPORT_MODULE.Batches) {
        interface BatchExportRow extends Record<string, string | number | null> {
          batchCode: string;
          sku: string;
          productName: string;
          sourceType: string;
          supplierName: string;
          receivedAt: string;
          plantedAt: string;
          ageMonths: number | null;
          ageStatus: string;
          initialQty: number;
          usedQty: number;
          remainingQty: number;
          remainingPct: number;
          unit: string;
          unitCost: number | null;
          sellingPrice: number;
          unitProfit: number | null;
          remainingCostVal: number | null;
          remainingSellVal: number;
          status: string;
          notes: string;
        }

        const dataRows: BatchExportRow[] = allBatches.map(
          ({ batch, productName, sku, unit, productType, maxAgeMonths }) => {
            const ageEval =
              productType === PRODUCT_TYPE.BibitSawit && batch.plantedAt
                ? evaluateSeedlingBatchAgeStatus({
                    plantedAt: new Date(batch.plantedAt),
                    maxAgeMonths,
                    now,
                  })
                : { currentAgeMonths: null, status: BATCH_AGE_STATUS.NotApplicable };

            const initQty = toNum(batch.initialQty);
            const remQty = toNum(batch.remainingQty);
            const usedQty = Math.max(0, initQty - remQty);
            const costUnit = toNum(batch.unitCost);
            const sellUnit = toNum(batch.sellingPrice);

            return {
              batchCode: batch.batchCode,
              sku,
              productName,
              sourceType: labelSupplierType(batch.sourceType),
              supplierName: batch.supplierName ?? '-',
              receivedAt: formatIndoDate(batch.receivedAt),
              plantedAt: formatIndoDate(batch.plantedAt),
              ageMonths: ageEval.currentAgeMonths,
              ageStatus: labelBatchAgeStatus(ageEval.status),
              initialQty: initQty,
              usedQty,
              remainingQty: remQty,
              remainingPct: initQty > 0 ? remQty / initQty : 0,
              unit,
              unitCost: canViewCost ? costUnit : null,
              sellingPrice: sellUnit,
              unitProfit: canViewCost ? sellUnit - costUnit : null,
              remainingCostVal: canViewCost ? Math.round(remQty * costUnit) : null,
              remainingSellVal: Math.round(remQty * sellUnit),
              status: batch.isActive && remQty > 0 ? 'Aktif' : remQty <= 0 ? 'Habis' : 'Nonaktif',
              notes: batch.notes ?? '-',
            };
          },
        );

        const cols: ReportColumnDef<BatchExportRow>[] = [
          { header: 'Kode Batch', key: 'batchCode', width: 20, totalMode: 'label' },
          { header: 'SKU', key: 'sku', width: 15, align: 'center' },
          { header: 'Produk', key: 'productName', width: 28 },
          { header: 'Tipe Pemasok', key: 'sourceType', width: 22 },
          { header: 'Nama Pemasok', key: 'supplierName', width: 22 },
          { header: 'Tgl Masuk', key: 'receivedAt', width: 14, align: 'center' },
          { header: 'Tgl Semai', key: 'plantedAt', width: 14, align: 'center' },
          { header: 'Umur (Bln)', key: 'ageMonths', width: 12, numFmt: INT_NUM_FMT },
          {
            header: 'Status Umur Bibit',
            key: 'ageStatus',
            width: 22,
            align: 'center',
            semanticTone: (v) =>
              v === 'Over-Age (Perlu Afkir)'
                ? 'danger'
                : v === 'Mendekati Over-Age'
                  ? 'warning'
                  : v === 'Siap Tanam'
                    ? 'success'
                    : 'neutral',
          },
          {
            header: 'Qty Masuk',
            key: 'initialQty',
            width: 13,
            numFmt: QTY_NUM_FMT,
            totalMode: 'sum',
          },
          {
            header: 'Qty Terpakai',
            key: 'usedQty',
            width: 13,
            numFmt: QTY_NUM_FMT,
            totalMode: 'sum',
          },
          {
            header: 'Qty Sisa',
            key: 'remainingQty',
            width: 13,
            numFmt: QTY_NUM_FMT,
            totalMode: 'sum',
          },
          { header: 'Sisa (%)', key: 'remainingPct', width: 11, numFmt: PERCENT_NUM_FMT },
          { header: 'Satuan', key: 'unit', width: 10, align: 'center' },
          ...(canViewCost
            ? [
                {
                  header: 'Harga Beli / Unit (Rp)',
                  key: 'unitCost' as const,
                  width: 20,
                  numFmt: RUPIAH_NUM_FMT,
                },
              ]
            : []),
          {
            header: 'Harga Jual / Unit (Rp)',
            key: 'sellingPrice',
            width: 20,
            numFmt: RUPIAH_NUM_FMT,
          },
          ...(canViewCost
            ? [
                {
                  header: 'Est. Untung / Unit (Rp)',
                  key: 'unitProfit' as const,
                  width: 20,
                  numFmt: RUPIAH_NUM_FMT,
                },
                {
                  header: 'Valuasi Modal Sisa (Rp)',
                  key: 'remainingCostVal' as const,
                  width: 22,
                  numFmt: RUPIAH_NUM_FMT,
                  totalMode: 'sum' as const,
                },
              ]
            : []),
          {
            header: 'Potensi Jual Sisa (Rp)',
            key: 'remainingSellVal',
            width: 22,
            numFmt: RUPIAH_NUM_FMT,
            totalMode: 'sum',
          },
          {
            header: 'Status Batch',
            key: 'status',
            width: 13,
            align: 'center',
            semanticTone: (v) =>
              v === 'Aktif' ? 'success' : v === 'Habis' ? 'neutral' : 'warning',
          },
          { header: 'Catatan', key: 'notes', width: 26 },
        ];

        const count = addReportTableSheet(workbook, {
          sheetName: 'Batch Stok',
          reportTitle: 'LAPORAN BATCH STOK, UMUR BIBIT & VALUASI SISA',
          banner,
          columns: cols,
          rows: dataRows,
        });
        moduleCounts.push({ sheetName: 'Batch Stok', count });
        totalRows += count;
      } else if (mod === EXPORT_MODULE.Inbound) {
        const conds = [];
        if (job.dateFrom) conds.push(gte(inboundEntries.inboundDate, job.dateFrom));
        if (job.dateTo) conds.push(lte(inboundEntries.inboundDate, job.dateTo));
        const rows = await db
          .select({
            entry: inboundEntries,
            item: inboundItems,
            creatorName: users.name,
          })
          .from(inboundItems)
          .innerJoin(inboundEntries, eq(inboundItems.inboundId, inboundEntries.id))
          .leftJoin(users, eq(inboundEntries.createdBy, users.id))
          .where(conds.length > 0 ? and(...conds) : undefined)
          .orderBy(desc(inboundEntries.inboundDate), desc(inboundEntries.createdAt));

        interface InboundExportRow extends Record<string, string | number | null> {
          inboundNumber: string;
          inboundDate: string;
          supplierType: string;
          supplierName: string;
          productName: string;
          batchCode: string;
          plantedAt: string;
          qty: number;
          unit: string;
          unitCost: number | null;
          subtotalCost: number | null;
          sellingPrice: number;
          potentialSellTotal: number;
          estMarginPct: number | null;
          creatorName: string;
          notes: string;
        }

        const dataRows: InboundExportRow[] = rows.map(({ entry, item, creatorName: staff }) => {
          const qty = toNum(item.qty);
          const costUnit = toNum(item.unitCost);
          const sellUnit = toNum(item.sellingPrice);
          const subtotalCost = toNum(item.subtotal);
          const potentialSellTotal = Math.round(qty * sellUnit);

          return {
            inboundNumber: entry.inboundNumber,
            inboundDate: formatIndoDate(entry.inboundDate),
            supplierType: labelSupplierType(entry.supplierType),
            supplierName: entry.supplierName,
            productName: item.productNameSnapshot,
            batchCode: item.batchCode,
            plantedAt: formatIndoDate(item.plantedAt),
            qty,
            unit: item.unitSnapshot,
            unitCost: canViewCost ? costUnit : null,
            subtotalCost: canViewCost ? subtotalCost : null,
            sellingPrice: sellUnit,
            potentialSellTotal,
            estMarginPct: canViewCost
              ? computeMarginRatio(potentialSellTotal - subtotalCost, potentialSellTotal)
              : null,
            creatorName: staff ?? 'Sistem',
            notes: entry.notes ?? '-',
          };
        });

        const cols: ReportColumnDef<InboundExportRow>[] = [
          { header: 'No. Barang Masuk', key: 'inboundNumber', width: 20, totalMode: 'label' },
          { header: 'Tanggal Masuk', key: 'inboundDate', width: 14, align: 'center' },
          { header: 'Tipe Pemasok', key: 'supplierType', width: 22 },
          { header: 'Nama Pemasok', key: 'supplierName', width: 22 },
          { header: 'Produk', key: 'productName', width: 28 },
          { header: 'Kode Batch', key: 'batchCode', width: 20 },
          { header: 'Tgl Semai', key: 'plantedAt', width: 14, align: 'center' },
          { header: 'Qty Masuk', key: 'qty', width: 13, numFmt: QTY_NUM_FMT, totalMode: 'sum' },
          { header: 'Satuan', key: 'unit', width: 10, align: 'center' },
          ...(canViewCost
            ? [
                {
                  header: 'Harga Beli / Unit (Rp)',
                  key: 'unitCost' as const,
                  width: 20,
                  numFmt: RUPIAH_NUM_FMT,
                },
                {
                  header: 'Total Modal (Rp)',
                  key: 'subtotalCost' as const,
                  width: 20,
                  numFmt: RUPIAH_NUM_FMT,
                  totalMode: 'sum' as const,
                },
              ]
            : []),
          {
            header: 'Harga Jual / Unit (Rp)',
            key: 'sellingPrice',
            width: 20,
            numFmt: RUPIAH_NUM_FMT,
          },
          {
            header: 'Potensi Nilai Jual (Rp)',
            key: 'potentialSellTotal',
            width: 22,
            numFmt: RUPIAH_NUM_FMT,
            totalMode: 'sum',
          },
          ...(canViewCost
            ? [
                {
                  header: 'Est. Margin (%)',
                  key: 'estMarginPct' as const,
                  width: 15,
                  numFmt: PERCENT_NUM_FMT,
                  totalMode: 'custom' as const,
                  customTotal: (all: readonly InboundExportRow[]) => {
                    const totCost = all.reduce((s, r) => s + toNum(r.subtotalCost), 0);
                    const totSell = all.reduce((s, r) => s + toNum(r.potentialSellTotal), 0);
                    return computeMarginRatio(totSell - totCost, totSell);
                  },
                },
              ]
            : []),
          { header: 'Petugas Input', key: 'creatorName', width: 18 },
          { header: 'Catatan', key: 'notes', width: 26 },
        ];

        const count = addReportTableSheet(workbook, {
          sheetName: 'Barang Masuk',
          reportTitle: 'LAPORAN RIWAYAT BARANG MASUK & PENGADAAN STOK',
          banner,
          columns: cols,
          rows: dataRows,
        });
        moduleCounts.push({ sheetName: 'Barang Masuk', count });
        totalRows += count;
      } else if (mod === EXPORT_MODULE.Sales) {
        interface SaleExportRow extends Record<string, string | number | null> {
          invoiceNumber: string;
          saleDate: string;
          customerName: string;
          customerPhone: string;
          customerAddress: string;
          paymentMethod: string;
          status: string;
          itemCount: number;
          grossAmount: number;
          voidedAmount: number;
          netAmount: number;
          netCost: number | null;
          netProfit: number | null;
          marginPct: number | null;
          paidAmount: number;
          cashierName: string;
          notes: string;
        }

        const dataRows: SaleExportRow[] = periodSales.map(({ sale, cashierName }) => {
          const isFullVoid = sale.status === SALE_STATUS.Void;
          const grossCents = toCents(sale.totalAmount);
          const voidAmtCents = isFullVoid ? grossCents : toCents(sale.voidedAmount);
          const netRevCents = isFullVoid ? 0 : Math.max(0, grossCents - voidAmtCents);
          const netCostValCents = isFullVoid
            ? 0
            : Math.max(0, toCents(sale.totalCost) - toCents(sale.voidedCost));
          const netProfCents = netRevCents - netCostValCents;

          const netAmount = centsToRupiah(netRevCents);
          const netCost = centsToRupiah(netCostValCents);
          const netProfit = centsToRupiah(netProfCents);

          return {
            invoiceNumber: sale.invoiceNumber,
            saleDate: formatIndoDate(sale.saleDate),
            customerName: sale.customerNameSnapshot,
            customerPhone: sale.customerPhoneSnapshot ?? '-',
            customerAddress: sale.customerAddressSnapshot ?? '-',
            paymentMethod: labelPaymentMethod(sale.paymentMethod),
            status: labelSaleStatus(sale.status),
            itemCount: itemCountBySale.get(sale.id) ?? 0,
            grossAmount: centsToRupiah(grossCents),
            voidedAmount: centsToRupiah(voidAmtCents),
            netAmount,
            netCost: canViewProfit ? netCost : null,
            netProfit: canViewProfit ? netProfit : null,
            marginPct: canViewProfit ? computeMarginRatio(netProfit, netAmount) : null,
            paidAmount: toNum(sale.paidAmount),
            cashierName: cashierName ?? 'Sistem',
            notes: sale.voidReason ? `[Void] ${sale.voidReason}` : (sale.notes ?? '-'),
          };
        });

        const cols: ReportColumnDef<SaleExportRow>[] = [
          { header: 'No. Nota', key: 'invoiceNumber', width: 20, totalMode: 'label' },
          { header: 'Tanggal', key: 'saleDate', width: 14, align: 'center' },
          { header: 'Pelanggan', key: 'customerName', width: 22 },
          { header: 'No. WhatsApp', key: 'customerPhone', width: 16 },
          { header: 'Alamat / Kebun', key: 'customerAddress', width: 26 },
          { header: 'Metode Bayar', key: 'paymentMethod', width: 15, align: 'center' },
          {
            header: 'Status Nota',
            key: 'status',
            width: 18,
            align: 'center',
            semanticTone: (v) =>
              v === 'Selesai' ? 'success' : v === 'Void Sebagian' ? 'warning' : 'danger',
          },
          {
            header: 'Jml Item',
            key: 'itemCount',
            width: 10,
            numFmt: INT_NUM_FMT,
            totalMode: 'sum',
          },
          {
            header: 'Omzet Kotor (Rp)',
            key: 'grossAmount',
            width: 20,
            numFmt: RUPIAH_NUM_FMT,
            totalMode: 'sum',
          },
          {
            header: 'Potongan Void (Rp)',
            key: 'voidedAmount',
            width: 19,
            numFmt: RUPIAH_NUM_FMT,
            totalMode: 'sum',
          },
          {
            header: 'Omzet Bersih (Rp)',
            key: 'netAmount',
            width: 20,
            numFmt: RUPIAH_NUM_FMT,
            totalMode: 'sum',
          },
          ...(canViewProfit
            ? [
                {
                  header: 'Modal Bersih (Rp)',
                  key: 'netCost' as const,
                  width: 20,
                  numFmt: RUPIAH_NUM_FMT,
                  totalMode: 'sum' as const,
                },
                {
                  header: 'Keuntungan Bersih (Rp)',
                  key: 'netProfit' as const,
                  width: 22,
                  numFmt: RUPIAH_NUM_FMT,
                  totalMode: 'sum' as const,
                  semanticTone: (v: string | number | null) =>
                    typeof v === 'number' && v > 0
                      ? ('success' as const)
                      : typeof v === 'number' && v < 0
                        ? ('danger' as const)
                        : null,
                },
                {
                  header: 'Margin (%)',
                  key: 'marginPct' as const,
                  width: 13,
                  numFmt: PERCENT_NUM_FMT,
                  totalMode: 'custom' as const,
                  customTotal: (all: readonly SaleExportRow[]) => {
                    const totNet = all.reduce((s, r) => s + toNum(r.netAmount), 0);
                    const totProf = all.reduce((s, r) => s + toNum(r.netProfit), 0);
                    return computeMarginRatio(totProf, totNet);
                  },
                },
              ]
            : []),
          { header: 'Nominal Bayar (Rp)', key: 'paidAmount', width: 20, numFmt: RUPIAH_NUM_FMT },
          { header: 'Kasir', key: 'cashierName', width: 18 },
          { header: 'Catatan / Alasan Void', key: 'notes', width: 28 },
        ];

        const count = addReportTableSheet(workbook, {
          sheetName: 'Penjualan',
          reportTitle: 'LAPORAN TRANSAKSI PENJUALAN & KEUNTUNGAN BERSIH',
          banner,
          columns: cols,
          rows: dataRows,
        });
        moduleCounts.push({ sheetName: 'Penjualan', count });
        totalRows += count;
      } else if (mod === EXPORT_MODULE.SaleItems) {
        // Fetch batch allocations for sold items so each line shows exact batches deducted
        const saleItemIds = periodSaleItems.map((r) => r.item.id);
        const batchLabelsBySaleItem = new Map<string, string[]>();
        if (saleItemIds.length > 0) {
          const allocRows = await db
            .select({
              saleItemId: saleItemBatches.saleItemId,
              qty: saleItemBatches.qty,
              batchCode: productBatches.batchCode,
            })
            .from(saleItemBatches)
            .innerJoin(productBatches, eq(saleItemBatches.batchId, productBatches.id))
            .where(inArray(saleItemBatches.saleItemId, saleItemIds));
          for (const alloc of allocRows) {
            const list = batchLabelsBySaleItem.get(alloc.saleItemId) ?? [];
            list.push(`${alloc.batchCode} (${toNum(alloc.qty)})`);
            batchLabelsBySaleItem.set(alloc.saleItemId, list);
          }
        }

        interface SaleItemExportRow extends Record<string, string | number | null> {
          invoiceNumber: string;
          saleDate: string;
          saleStatus: string;
          customerName: string;
          sku: string;
          productName: string;
          productType: string;
          batchCodes: string;
          qty: number;
          voidedQty: number;
          netQty: number;
          unit: string;
          unitPrice: number;
          grossSubtotal: number;
          voidedSubtotal: number;
          netSubtotal: number;
          netCogs: number | null;
          netProfit: number | null;
          marginPct: number | null;
        }

        const dataRows: SaleItemExportRow[] = periodSaleItems.map((r) => {
          const isFullVoid = r.saleStatus === SALE_STATUS.Void;
          const qty = toNum(r.item.qty);
          const voidQty = isFullVoid ? qty : toNum(r.item.voidedQty);
          const netQty = Math.max(0, qty - voidQty);

          const grossCents = toCents(r.item.subtotal);
          const voidSubCents = isFullVoid ? grossCents : toCents(r.item.voidedSubtotal);
          const netSubCents = isFullVoid ? 0 : Math.max(0, grossCents - voidSubCents);
          const netCogsCents = isFullVoid
            ? 0
            : Math.max(0, toCents(r.item.totalCogs) - toCents(r.item.voidedCogs));
          const netProfCents = netSubCents - netCogsCents;

          const netSubtotal = centsToRupiah(netSubCents);
          const netCogs = centsToRupiah(netCogsCents);
          const netProfit = centsToRupiah(netProfCents);

          return {
            invoiceNumber: r.invoiceNumber,
            saleDate: formatIndoDate(r.saleDate),
            saleStatus: labelSaleStatus(r.saleStatus),
            customerName: r.customerName,
            sku: r.sku,
            productName: r.item.productNameSnapshot,
            productType: labelProductType(r.item.productTypeSnapshot),
            batchCodes: (batchLabelsBySaleItem.get(r.item.id) ?? []).join(', ') || '-',
            qty,
            voidedQty: voidQty,
            netQty,
            unit: r.item.unitSnapshot,
            unitPrice: toNum(r.item.unitPrice),
            grossSubtotal: centsToRupiah(grossCents),
            voidedSubtotal: centsToRupiah(voidSubCents),
            netSubtotal,
            netCogs: canViewProfit ? netCogs : null,
            netProfit: canViewProfit ? netProfit : null,
            marginPct: canViewProfit ? computeMarginRatio(netProfit, netSubtotal) : null,
          };
        });

        const cols: ReportColumnDef<SaleItemExportRow>[] = [
          { header: 'No. Nota', key: 'invoiceNumber', width: 20, totalMode: 'label' },
          { header: 'Tanggal', key: 'saleDate', width: 14, align: 'center' },
          {
            header: 'Status Nota',
            key: 'saleStatus',
            width: 17,
            align: 'center',
            semanticTone: (v) =>
              v === 'Selesai' ? 'success' : v === 'Void Sebagian' ? 'warning' : 'danger',
          },
          { header: 'Pelanggan', key: 'customerName', width: 20 },
          { header: 'SKU', key: 'sku', width: 15, align: 'center' },
          { header: 'Produk', key: 'productName', width: 26 },
          { header: 'Kategori', key: 'productType', width: 13, align: 'center' },
          { header: 'Batch Dipotong', key: 'batchCodes', width: 24 },
          { header: 'Qty Jual', key: 'qty', width: 11, numFmt: QTY_NUM_FMT, totalMode: 'sum' },
          {
            header: 'Qty Void',
            key: 'voidedQty',
            width: 11,
            numFmt: QTY_NUM_FMT,
            totalMode: 'sum',
          },
          { header: 'Qty Bersih', key: 'netQty', width: 12, numFmt: QTY_NUM_FMT, totalMode: 'sum' },
          { header: 'Satuan', key: 'unit', width: 10, align: 'center' },
          { header: 'Harga Jual / Unit (Rp)', key: 'unitPrice', width: 20, numFmt: RUPIAH_NUM_FMT },
          {
            header: 'Subtotal Kotor (Rp)',
            key: 'grossSubtotal',
            width: 20,
            numFmt: RUPIAH_NUM_FMT,
            totalMode: 'sum',
          },
          {
            header: 'Potongan Void (Rp)',
            key: 'voidedSubtotal',
            width: 19,
            numFmt: RUPIAH_NUM_FMT,
            totalMode: 'sum',
          },
          {
            header: 'Subtotal Bersih (Rp)',
            key: 'netSubtotal',
            width: 20,
            numFmt: RUPIAH_NUM_FMT,
            totalMode: 'sum',
          },
          ...(canViewProfit
            ? [
                {
                  header: 'Modal Bersih (Rp)',
                  key: 'netCogs' as const,
                  width: 20,
                  numFmt: RUPIAH_NUM_FMT,
                  totalMode: 'sum' as const,
                },
                {
                  header: 'Keuntungan Bersih (Rp)',
                  key: 'netProfit' as const,
                  width: 22,
                  numFmt: RUPIAH_NUM_FMT,
                  totalMode: 'sum' as const,
                },
                {
                  header: 'Margin (%)',
                  key: 'marginPct' as const,
                  width: 13,
                  numFmt: PERCENT_NUM_FMT,
                  totalMode: 'custom' as const,
                  customTotal: (all: readonly SaleItemExportRow[]) => {
                    const totNet = all.reduce((s, r) => s + toNum(r.netSubtotal), 0);
                    const totProf = all.reduce((s, r) => s + toNum(r.netProfit), 0);
                    return computeMarginRatio(totProf, totNet);
                  },
                },
              ]
            : []),
        ];

        const count = addReportTableSheet(workbook, {
          sheetName: 'Detail Item Terjual',
          reportTitle: 'LAPORAN RINCIAN ITEM TERJUAL & ALOKASI BATCH FIFO',
          banner,
          columns: cols,
          rows: dataRows,
        });
        moduleCounts.push({ sheetName: 'Detail Item Terjual', count });
        totalRows += count;
      } else if (mod === EXPORT_MODULE.Voids) {
        interface VoidExportRow extends Record<string, string | number | null> {
          voidNumber: string;
          invoiceNumber: string;
          voidDate: string;
          customerName: string;
          productName: string;
          qtyVoided: number;
          unit: string;
          condition: string;
          restoredToStock: string;
          unitPrice: number;
          voidAmount: number;
          unitCost: number | null;
          totalCost: number | null;
          lossAmount: number | null;
          reason: string;
          staffName: string;
        }

        const dataRows: VoidExportRow[] = periodVoidItems.map((r) => ({
          voidNumber: r.voidEntry.voidNumber,
          invoiceNumber: r.invoiceNumber,
          voidDate: formatIndoDate(r.voidEntry.voidDate),
          customerName: r.customerName,
          productName: r.voidItem.productNameSnapshot,
          qtyVoided: toNum(r.voidItem.qtyVoided),
          unit: r.voidItem.unitSnapshot,
          condition: labelVoidCondition(r.voidItem.condition),
          restoredToStock: r.voidItem.restoredToStock ? 'Ya (Dikembalikan)' : 'Tidak (Hangus)',
          unitPrice: toNum(r.voidItem.unitPrice),
          voidAmount: toNum(r.voidItem.voidAmount),
          unitCost: canViewProfit ? toNum(r.voidItem.unitCost) : null,
          totalCost: canViewProfit ? toNum(r.voidItem.totalCost) : null,
          lossAmount: canViewProfit ? toNum(r.voidItem.lossAmount) : null,
          reason: r.voidEntry.reason,
          staffName: r.staffName ?? 'Sistem',
        }));

        const cols: ReportColumnDef<VoidExportRow>[] = [
          { header: 'No. Void', key: 'voidNumber', width: 20, totalMode: 'label' },
          { header: 'No. Nota Asal', key: 'invoiceNumber', width: 20 },
          { header: 'Tanggal Void', key: 'voidDate', width: 14, align: 'center' },
          { header: 'Pelanggan', key: 'customerName', width: 22 },
          { header: 'Produk', key: 'productName', width: 26 },
          {
            header: 'Qty Void',
            key: 'qtyVoided',
            width: 12,
            numFmt: QTY_NUM_FMT,
            totalMode: 'sum',
          },
          { header: 'Satuan', key: 'unit', width: 10, align: 'center' },
          {
            header: 'Kondisi Barang',
            key: 'condition',
            width: 28,
            align: 'center',
            semanticTone: (v) => (String(v ?? '').startsWith('Rusak') ? 'danger' : 'success'),
          },
          { header: 'Status Stok', key: 'restoredToStock', width: 18, align: 'center' },
          { header: 'Harga Jual / Unit (Rp)', key: 'unitPrice', width: 20, numFmt: RUPIAH_NUM_FMT },
          {
            header: 'Nilai Void (Rp)',
            key: 'voidAmount',
            width: 20,
            numFmt: RUPIAH_NUM_FMT,
            totalMode: 'sum',
          },
          ...(canViewProfit
            ? [
                {
                  header: 'Harga Beli / Unit (Rp)',
                  key: 'unitCost' as const,
                  width: 20,
                  numFmt: RUPIAH_NUM_FMT,
                },
                {
                  header: 'Total Modal Void (Rp)',
                  key: 'totalCost' as const,
                  width: 20,
                  numFmt: RUPIAH_NUM_FMT,
                  totalMode: 'sum' as const,
                },
                {
                  header: 'Kerugian Barang Rusak (Rp)',
                  key: 'lossAmount' as const,
                  width: 24,
                  numFmt: RUPIAH_NUM_FMT,
                  totalMode: 'sum' as const,
                  semanticTone: (v: string | number | null) =>
                    typeof v === 'number' && v > 0 ? ('danger' as const) : null,
                },
              ]
            : []),
          { header: 'Alasan Void', key: 'reason', width: 28 },
          { header: 'Petugas Void', key: 'staffName', width: 18 },
        ];

        const count = addReportTableSheet(workbook, {
          sheetName: 'Riwayat Void',
          reportTitle: 'LAPORAN PEMBATALAN TRANSAKSI (VOID) & KERUGIAN BARANG RUSAK',
          banner,
          columns: cols,
          rows: dataRows,
        });
        moduleCounts.push({ sheetName: 'Riwayat Void', count });
        totalRows += count;
      } else if (mod === EXPORT_MODULE.Opname) {
        interface OpnameExportRow extends Record<string, string | number | null> {
          opnameNumber: string;
          opnameDate: string;
          sku: string;
          productName: string;
          batchCode: string;
          reason: string;
          systemQty: number;
          physicalQty: number;
          qtyDelta: number;
          unit: string;
          impactType: string;
          unitCost: number | null;
          lossValue: number | null;
          surplusValue: number | null;
          staffName: string;
          notes: string;
        }

        const dataRows: OpnameExportRow[] = periodOpnames.map((r) => {
          const delta = toNum(r.opname.qtyDelta);
          const totalVal = toNum(r.opname.totalValue);
          const impactType = delta < 0 ? 'Susut / Rusak' : delta > 0 ? 'Surplus' : 'Sesuai';
          return {
            opnameNumber: r.opname.opnameNumber,
            opnameDate: formatIndoDate(r.opname.opnameDate),
            sku: r.sku,
            productName: r.productName,
            batchCode: r.batchCode ?? '-',
            reason: labelOpnameReason(r.opname.reason),
            systemQty: toNum(r.opname.systemQty),
            physicalQty: toNum(r.opname.physicalQty),
            qtyDelta: delta,
            unit: r.unit,
            impactType,
            unitCost: canViewCost ? toNum(r.opname.unitCost) : null,
            lossValue: canViewCost ? (delta < 0 ? totalVal : 0) : null,
            surplusValue: canViewCost ? (delta > 0 ? totalVal : 0) : null,
            staffName: r.staffName ?? 'Sistem',
            notes: r.opname.notes ?? '-',
          };
        });

        const cols: ReportColumnDef<OpnameExportRow>[] = [
          { header: 'No. Opname', key: 'opnameNumber', width: 20, totalMode: 'label' },
          { header: 'Tanggal', key: 'opnameDate', width: 14, align: 'center' },
          { header: 'SKU', key: 'sku', width: 15, align: 'center' },
          { header: 'Produk', key: 'productName', width: 26 },
          { header: 'Kode Batch', key: 'batchCode', width: 18 },
          { header: 'Alasan Penyesuaian', key: 'reason', width: 26 },
          { header: 'Stok Sistem', key: 'systemQty', width: 13, numFmt: QTY_NUM_FMT },
          { header: 'Stok Fisik', key: 'physicalQty', width: 13, numFmt: QTY_NUM_FMT },
          { header: 'Selisih', key: 'qtyDelta', width: 12, numFmt: QTY_NUM_FMT, totalMode: 'sum' },
          { header: 'Satuan', key: 'unit', width: 10, align: 'center' },
          {
            header: 'Jenis Dampak',
            key: 'impactType',
            width: 15,
            align: 'center',
            semanticTone: (v) =>
              v === 'Susut / Rusak' ? 'danger' : v === 'Surplus' ? 'success' : 'neutral',
          },
          ...(canViewCost
            ? [
                {
                  header: 'Harga Beli / Unit (Rp)',
                  key: 'unitCost' as const,
                  width: 20,
                  numFmt: RUPIAH_NUM_FMT,
                },
                {
                  header: 'Kerugian (Rp)',
                  key: 'lossValue' as const,
                  width: 20,
                  numFmt: RUPIAH_NUM_FMT,
                  totalMode: 'sum' as const,
                  semanticTone: (v: string | number | null) =>
                    typeof v === 'number' && v > 0 ? ('danger' as const) : null,
                },
                {
                  header: 'Surplus (Rp)',
                  key: 'surplusValue' as const,
                  width: 20,
                  numFmt: RUPIAH_NUM_FMT,
                  totalMode: 'sum' as const,
                  semanticTone: (v: string | number | null) =>
                    typeof v === 'number' && v > 0 ? ('success' as const) : null,
                },
              ]
            : []),
          { header: 'Petugas Opname', key: 'staffName', width: 18 },
          { header: 'Catatan', key: 'notes', width: 28 },
        ];

        const count = addReportTableSheet(workbook, {
          sheetName: 'Opname Stok',
          reportTitle: 'LAPORAN OPNAME STOK, PENYESUAIAN FISIK & NILAI KERUGIAN',
          banner,
          columns: cols,
          rows: dataRows,
        });
        moduleCounts.push({ sheetName: 'Opname Stok', count });
        totalRows += count;
      } else if (mod === EXPORT_MODULE.Mentoring) {
        interface MentoringExportRow extends Record<string, string | number | null> {
          mentoringNumber: string;
          invoiceNumber: string;
          customerName: string;
          customerPhone: string;
          customerAddress: string;
          productName: string;
          qtyPurchased: number;
          minQtySnapshot: number;
          unit: string;
          durationMonths: number;
          startDate: string;
          endDate: string;
          status: string;
          remainingInfo: string;
          creatorName: string;
          notes: string;
        }

        const dataRows: MentoringExportRow[] = periodMentoring.map((r) => ({
          mentoringNumber: r.rec.mentoringNumber,
          invoiceNumber: r.invoiceNumber,
          customerName: r.rec.customerName,
          customerPhone: r.rec.customerPhone ?? '-',
          customerAddress: r.rec.customerAddress ?? '-',
          productName: r.rec.productNameSnapshot,
          qtyPurchased: toNum(r.rec.qtyPurchased),
          minQtySnapshot: toNum(r.rec.minQtySnapshot),
          unit: r.rec.unitSnapshot,
          durationMonths: r.rec.durationMonthsSnapshot,
          startDate: formatIndoDate(r.rec.startDate),
          endDate: formatIndoDate(r.rec.endDate),
          status: labelMentoringStatus(r.rec.status),
          remainingInfo: describeMentoringRemaining(r.rec.endDate, r.rec.status, todayIso),
          creatorName: r.creatorName ?? 'Sistem',
          notes: r.rec.notes ?? '-',
        }));

        const cols: ReportColumnDef<MentoringExportRow>[] = [
          { header: 'No. Pendampingan', key: 'mentoringNumber', width: 20, totalMode: 'label' },
          { header: 'No. Nota', key: 'invoiceNumber', width: 20 },
          { header: 'Pelanggan', key: 'customerName', width: 22 },
          { header: 'No. WhatsApp', key: 'customerPhone', width: 16 },
          { header: 'Alamat / Lokasi Kebun', key: 'customerAddress', width: 26 },
          { header: 'Produk', key: 'productName', width: 26 },
          {
            header: 'Qty Beli',
            key: 'qtyPurchased',
            width: 12,
            numFmt: QTY_NUM_FMT,
            totalMode: 'sum',
          },
          { header: 'Min. Syarat', key: 'minQtySnapshot', width: 12, numFmt: QTY_NUM_FMT },
          { header: 'Satuan', key: 'unit', width: 10, align: 'center' },
          { header: 'Durasi (Bln)', key: 'durationMonths', width: 12, numFmt: INT_NUM_FMT },
          { header: 'Tgl Mulai', key: 'startDate', width: 14, align: 'center' },
          { header: 'Tgl Berakhir', key: 'endDate', width: 14, align: 'center' },
          {
            header: 'Status Program',
            key: 'status',
            width: 16,
            align: 'center',
            semanticTone: (v) =>
              v === 'Sedang Berjalan' ? 'success' : v === 'Dibatalkan' ? 'danger' : 'neutral',
          },
          { header: 'Sisa Waktu / Jatuh Tempo', key: 'remainingInfo', width: 20, align: 'center' },
          { header: 'Petugas', key: 'creatorName', width: 18 },
          { header: 'Catatan Pendampingan', key: 'notes', width: 28 },
        ];

        const count = addReportTableSheet(workbook, {
          sheetName: 'Pendampingan',
          reportTitle: 'LAPORAN PROGRAM PENDAMPINGAN PELANGGAN',
          banner,
          columns: cols,
          rows: dataRows,
        });
        moduleCounts.push({ sheetName: 'Pendampingan', count });
        totalRows += count;
      }
    }

    // ── Populate Executive Summary Sheet (Tab 1) ───────────────────────────────
    let cursor = 5;

    const netRevRp = centsToRupiah(netRevenueCents);
    const netCostRp = centsToRupiah(netCostCents);
    const netProfitRp = centsToRupiah(netProfitCents);
    const overallMargin = computeMarginRatio(netProfitRp, netRevRp);
    const cashShare = netRevenueCents > 0 ? cashNetRevCents / netRevenueCents : 0;
    const transferShare = netRevenueCents > 0 ? transferNetRevCents / netRevenueCents : 0;

    cursor = writeSummarySection(
      summarySheet,
      cursor,
      'A. RINGKASAN KINERJA PENJUALAN & KEUNTUNGAN',
      [
        {
          label: 'Transaksi Aktif (Selesai & Void Sebagian)',
          value: activeSalesCount,
          note: `${fullVoidSalesCount} nota dibatalkan penuh (Void)`,
          numFmt: INT_NUM_FMT,
          tone: 'success',
        },
        {
          label: 'Total Unit Terjual Bersih',
          value: totalNetUnitsSold,
          note: 'Total kuantitas barang terjual dikurangi item void',
          numFmt: QTY_NUM_FMT,
        },
        {
          label: 'Omzet Kotor (Gross Sales)',
          value: centsToRupiah(grossRevenueCents),
          note: 'Total nilai transaksi sebelum dikurangi void',
          numFmt: RUPIAH_NUM_FMT,
        },
        {
          label: 'Total Potongan Void',
          value: centsToRupiah(totalVoidAmountCents),
          note: 'Akumulasi nilai pembatalan penuh & void sebagian',
          numFmt: RUPIAH_NUM_FMT,
          ...(totalVoidAmountCents > 0 ? { tone: 'warning' as const } : {}),
        },
        {
          label: 'Omzet Bersih (Net Sales)',
          value: netRevRp,
          note: 'Omzet aktual yang diterima usaha pada periode laporan',
          numFmt: RUPIAH_NUM_FMT,
          tone: 'success',
        },
        ...(canViewProfit
          ? [
              {
                label: 'Total Modal / HPP Bersih',
                value: netCostRp,
                note: 'Harga beli batch FIFO dari barang terjual bersih',
                numFmt: RUPIAH_NUM_FMT,
              },
              {
                label: 'Keuntungan Bersih (Net Profit)',
                value: netProfitRp,
                note: 'Omzet Bersih dikurangi Modal / HPP Bersih',
                numFmt: RUPIAH_NUM_FMT,
                tone: netProfitRp >= 0 ? ('success' as const) : ('danger' as const),
              },
              {
                label: 'Margin Keuntungan Rata-Rata',
                value: overallMargin,
                note: 'Rasio Keuntungan Bersih dibanding Omzet Bersih',
                numFmt: PERCENT_NUM_FMT,
                tone: overallMargin >= 0.2 ? ('success' as const) : ('warning' as const),
              },
            ]
          : []),
        {
          label: 'Pembayaran Tunai (Cash)',
          value: centsToRupiah(cashNetRevCents),
          note: `${cashSalesCount} nota (${(cashShare * 100).toFixed(1)}% dari omzet bersih)`,
          numFmt: RUPIAH_NUM_FMT,
        },
        {
          label: 'Pembayaran Transfer Bank',
          value: centsToRupiah(transferNetRevCents),
          note: `${transferSalesCount} nota (${(transferShare * 100).toFixed(1)}% dari omzet bersih)`,
          numFmt: RUPIAH_NUM_FMT,
        },
        {
          label: 'Kontribusi Kategori Bibit Sawit',
          value: centsToRupiah(bibitNetRevCents),
          note: canViewProfit
            ? `Keuntungan: Rp ${Math.round(centsToRupiah(bibitNetProfitCents)).toLocaleString('id-ID')}`
            : 'Total omzet bersih produk Bibit Sawit',
          numFmt: RUPIAH_NUM_FMT,
        },
        {
          label: 'Kontribusi Kategori Pupuk',
          value: centsToRupiah(pupukNetRevCents),
          note: canViewProfit
            ? `Keuntungan: Rp ${Math.round(centsToRupiah(pupukNetProfitCents)).toLocaleString('id-ID')}`
            : 'Total omzet bersih produk Pupuk',
          numFmt: RUPIAH_NUM_FMT,
        },
      ],
    );

    cursor = writeSummarySection(
      summarySheet,
      cursor,
      'B. KESEHATAN INVENTORI & VALUASI ASET GUDANG',
      [
        {
          label: 'Total Produk Aktif',
          value: activeProducts.length,
          note: `${activeBibitCount} Bibit Sawit · ${activePupukCount} Pupuk`,
          numFmt: INT_NUM_FMT,
        },
        {
          label: 'Produk Stok Menipis / Habis',
          value: `${lowStockProductsCount} menipis · ${outOfStockProductsCount} habis`,
          note: 'Perlu pemantauan barang masuk / restock',
          tone:
            outOfStockProductsCount > 0
              ? 'danger'
              : lowStockProductsCount > 0
                ? 'warning'
                : 'success',
        },
        {
          label: 'Total Batch Stok Aktif (Sisa > 0)',
          value: totalActiveBatches,
          note: `Bibit: ${readySeedlingBatches} Siap Tanam · ${nearOverAgeBatches} Mendekati Over-Age · ${overAgeBatches} Over-Age`,
          numFmt: INT_NUM_FMT,
          ...(overAgeBatches > 0
            ? { tone: 'danger' as const }
            : nearOverAgeBatches > 0
              ? { tone: 'warning' as const }
              : {}),
        },
        ...(canViewCost
          ? [
              {
                label: 'Total Valuasi Aset Modal Gudang',
                value: centsToRupiah(totalAssetCostCents),
                note: 'Akumulasi (Qty Sisa × Harga Beli) seluruh batch aktif',
                numFmt: RUPIAH_NUM_FMT,
              },
            ]
          : []),
        {
          label: 'Potensi Nilai Jual Stok Gudang',
          value: centsToRupiah(totalAssetSellCents),
          note: 'Estimasi omzet jika seluruh stok batch aktif terjual',
          numFmt: RUPIAH_NUM_FMT,
          tone: 'success',
        },
      ],
    );

    const totalCombinedLossRp = centsToRupiah(opnameLossCents + voidLossCents);
    cursor = writeSummarySection(
      summarySheet,
      cursor,
      'C. PENGAWASAN KERUGIAN & PROGRAM PENDAMPINGAN',
      [
        {
          label: 'Barang Rusak / Hilang (Opname Stok)',
          value: opnameDamagedUnits,
          note: canViewCost
            ? `Nilai kerugian modal: Rp ${Math.round(centsToRupiah(opnameLossCents)).toLocaleString('id-ID')}`
            : 'Total unit selisih minus pada periode laporan',
          numFmt: QTY_NUM_FMT,
          ...(opnameDamagedUnits > 0 ? { tone: 'warning' as const } : {}),
        },
        {
          label: 'Barang Rusak / Afkir (Void Transaksi)',
          value: voidDamagedUnits,
          note: canViewProfit
            ? `Nilai kerugian modal: Rp ${Math.round(centsToRupiah(voidLossCents)).toLocaleString('id-ID')}`
            : 'Total unit void yang tidak dapat dijual kembali',
          numFmt: QTY_NUM_FMT,
          ...(voidDamagedUnits > 0 ? { tone: 'warning' as const } : {}),
        },
        ...(canViewCost || canViewProfit
          ? [
              {
                label: 'Total Akumulasi Kerugian Operasional',
                value: totalCombinedLossRp,
                note: 'Gabungan kerugian Opname Stok + Void Barang Rusak',
                numFmt: RUPIAH_NUM_FMT,
                tone: totalCombinedLossRp > 0 ? ('danger' as const) : ('success' as const),
              },
            ]
          : []),
        {
          label: 'Program Pendampingan Pelanggan',
          value: `${activeMentoringCount} berjalan · ${completedMentoringCount} selesai`,
          note: `${cancelledMentoringCount} dibatalkan (pada periode filter)`,
          tone: activeMentoringCount > 0 ? 'success' : 'neutral',
        },
      ],
    );

    // Section D: Top 5 Products Table
    summarySheet.mergeCells(`A${cursor}:E${cursor}`);
    const topTitle = summarySheet.getCell(`A${cursor}`);
    topTitle.value = 'D. TOP 5 PRODUK TERLARIS (BERDASARKAN OMZET BERSIH)';
    topTitle.font = { bold: true, size: 10.5, color: { argb: 'FFFFFFFF' } };
    topTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
    topTitle.alignment = { vertical: 'middle', horizontal: 'left' };
    summarySheet.getRow(cursor).height = 22;
    cursor += 1;

    const topHeaders = [
      'Produk',
      'Kategori',
      'Qty Terjual Bersih',
      'Omzet Bersih (Rp)',
      canViewProfit ? 'Keuntungan Bersih (Rp)' : 'Satuan',
    ];
    const topHeaderRow = summarySheet.getRow(cursor);
    topHeaderRow.height = 20;
    topHeaders.forEach((h, i) => {
      const cell = topHeaderRow.getCell(i + 1);
      cell.value = h;
      cell.font = { bold: true, size: 9.5, color: { argb: 'FF14532D' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
      cell.alignment = { vertical: 'middle', horizontal: i >= 2 ? 'right' : 'left' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FF14532D' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });
    cursor += 1;

    if (topProducts.length === 0) {
      summarySheet.mergeCells(`A${cursor}:E${cursor}`);
      const c = summarySheet.getCell(`A${cursor}`);
      c.value = 'Belum ada transaksi penjualan pada periode laporan ini.';
      c.font = { italic: true, size: 9.5, color: { argb: 'FF64748B' } };
      c.alignment = { vertical: 'middle', horizontal: 'center' };
      summarySheet.getRow(cursor).height = 20;
      cursor += 2;
    } else {
      topProducts.forEach((tp, idx) => {
        const row = summarySheet.getRow(cursor);
        row.height = 20;
        const profRp = centsToRupiah(tp.netRevCents - tp.netCostCents);
        const vals: (string | number)[] = [
          `${idx + 1}. ${tp.productName}`,
          labelProductType(tp.productType),
          tp.netQty,
          centsToRupiah(tp.netRevCents),
          canViewProfit ? profRp : tp.unit,
        ];
        vals.forEach((v, i) => {
          const cell = row.getCell(i + 1);
          cell.value = typeof v === 'string' ? sanitizeExcelText(v) : v;
          cell.font = { size: 9.5, color: { argb: 'FF0F172A' } };
          cell.alignment = { vertical: 'middle', horizontal: i >= 2 ? 'right' : 'left' };
          if (i === 2) cell.numFmt = QTY_NUM_FMT;
          if (i === 3 || (i === 4 && canViewProfit)) cell.numFmt = RUPIAH_NUM_FMT;
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          };
        });
        cursor += 1;
      });
      cursor += 1;
    }

    // Section E: Included Sheets Manifest
    writeSummarySection(summarySheet, cursor, 'E. DAFTAR SHEET MODUL YANG DISERTAKAN', [
      ...moduleCounts.map((mc) => ({
        label: `Sheet: ${mc.sheetName}`,
        value: mc.count,
        note: `Berisi ${mc.count.toLocaleString('id-ID')} baris data terformat + baris total`,
        numFmt: INT_NUM_FMT,
      })),
      {
        label: 'TOTAL SELURUH BARIS DATA',
        value: totalRows,
        note: `File berlaku ${EXPORT_RETENTION_DAYS} hari sejak waktu generate`,
        numFmt: INT_NUM_FMT,
        tone: 'success',
      },
    ]);

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return {
      buffer: new Uint8Array(arrayBuffer),
      totalRows,
    };
  }

  async function processNextPendingJob(): Promise<void> {
    if (isProcessing) return;
    isProcessing = true;
    try {
      while (true) {
        const [nextJob] = await db
          .select()
          .from(exportJobs)
          .where(eq(exportJobs.status, EXPORT_JOB_STATUS.Queued))
          .orderBy(asc(exportJobs.createdAt))
          .limit(1);

        if (!nextJob) break;

        const startedAt = new Date();
        const [claimed] = await db
          .update(exportJobs)
          .set({
            status: EXPORT_JOB_STATUS.Processing,
            startedAt,
            errorMessage: null,
          })
          .where(
            and(eq(exportJobs.id, nextJob.id), eq(exportJobs.status, EXPORT_JOB_STATUS.Queued)),
          )
          .returning();

        if (!claimed) continue;

        try {
          let creatorName: string | null = null;
          if (claimed.createdBy) {
            const [u] = await db
              .select({ name: users.name })
              .from(users)
              .where(eq(users.id, claimed.createdBy))
              .limit(1);
            creatorName = u?.name ?? null;
          }

          const { buffer, totalRows } = await buildWorkbookBuffer(claimed, creatorName);
          const ym = startedAt.toISOString().slice(0, 7);
          const storageKey = `exports/${ym}/${claimed.id}.xlsx`;

          await storageProvider.put({
            key: storageKey,
            body: buffer,
            contentType: XLSX_MIME_TYPE,
          });

          const completedAt = new Date();
          const expiresAt = new Date(completedAt.getTime() + RETENTION_MS);

          await db
            .update(exportJobs)
            .set({
              status: EXPORT_JOB_STATUS.Completed,
              totalRows,
              storageKey,
              fileSizeBytes: buffer.byteLength,
              completedAt,
              expiresAt,
              errorMessage: null,
            })
            .where(eq(exportJobs.id, claimed.id));

          logger?.info(
            {
              jobId: claimed.id,
              jobNumber: claimed.jobNumber,
              totalRows,
              bytes: buffer.byteLength,
            },
            'Background export job completed',
          );
        } catch (err) {
          const safeMessage = toSafeUserErrorMessage(
            err,
            'Proses export gagal karena kendala internal server. Silakan coba lagi atau hubungi administrator.',
          );
          await db
            .update(exportJobs)
            .set({
              status: EXPORT_JOB_STATUS.Failed,
              errorMessage: safeMessage,
              completedAt: new Date(),
            })
            .where(eq(exportJobs.id, claimed.id));

          logger?.error({ err, jobId: claimed.id }, 'Background export job failed');
        }
      }
    } finally {
      isProcessing = false;
    }
  }

  function scheduleProcessing(): void {
    setImmediate(() => {
      void processNextPendingJob();
    });
  }

  async function expireSingleJob(job: typeof exportJobs.$inferSelect): Promise<void> {
    if (job.storageKey) {
      try {
        await storageProvider.delete(job.storageKey);
      } catch (err) {
        logger?.warn({ err, storageKey: job.storageKey }, 'Failed to delete expired export file');
      }
    }
    await db
      .update(exportJobs)
      .set({
        status: EXPORT_JOB_STATUS.Expired,
        storageKey: null,
        fileSizeBytes: null,
        expiredAt: new Date(),
      })
      .where(eq(exportJobs.id, job.id));
  }

  return {
    async listExportJobs(limit = 50) {
      const safeLimit = Math.min(100, Math.max(1, limit));
      const rows = await db
        .select({
          job: exportJobs,
          creatorName: users.name,
        })
        .from(exportJobs)
        .leftJoin(users, eq(exportJobs.createdBy, users.id))
        .orderBy(desc(exportJobs.createdAt))
        .limit(safeLimit);

      return rows.map((r) => toJobListItem(r.job, r.creatorName ?? null));
    },

    async enqueueExportJob(input, user) {
      const uniqueModules = Array.from(new Set(input.modules));
      const includeAllModules = uniqueModules.length === EXPORT_MODULE_CATALOG.length;

      const created = await db.transaction(async (tx) => {
        const todayIso = new Date().toISOString().slice(0, 10);
        const jobNumber = await nextDocumentNumber(tx, 'EXPORT', 'EXP', todayIso);
        const dateStamp = todayIso.replace(/-/g, '');
        const fileName = `rekap-laporan-${dateStamp}-${jobNumber.toLowerCase()}.xlsx`;

        const [row] = await tx
          .insert(exportJobs)
          .values({
            jobNumber,
            modulesJson: uniqueModules,
            includeAllModules,
            dateFrom: input.dateFrom || null,
            dateTo: input.dateTo || null,
            status: EXPORT_JOB_STATUS.Queued,
            fileName,
            createdBy: user.id,
          })
          .returning();

        if (!row) {
          throw new DomainError(
            ERROR_CODE.InternalError,
            400,
            'Gagal membuat antrean export laporan.',
          );
        }
        return row;
      });

      scheduleProcessing();
      return toJobListItem(created, user.name);
    },

    async downloadExportFile(id) {
      const [job] = await db.select().from(exportJobs).where(eq(exportJobs.id, id)).limit(1);
      if (!job) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Riwayat export tidak ditemukan.');
      }

      if (job.status === EXPORT_JOB_STATUS.Expired) {
        throw new DomainError(
          ERROR_CODE.NotFound,
          404,
          `File export telah melewati batas retensi ${EXPORT_RETENTION_DAYS} hari dan sudah dihapus otomatis.`,
        );
      }

      if (job.status !== EXPORT_JOB_STATUS.Completed || !job.storageKey) {
        throw new DomainError(
          ERROR_CODE.Conflict,
          409,
          'File export belum siap diunduh atau gagal dibuat.',
        );
      }

      if (job.expiresAt && job.expiresAt.getTime() <= Date.now()) {
        await expireSingleJob(job);
        throw new DomainError(
          ERROR_CODE.NotFound,
          404,
          `File export telah melewati batas retensi ${EXPORT_RETENTION_DAYS} hari dan dihapus otomatis.`,
        );
      }

      if (!storageProvider.get) {
        throw new DomainError(
          ERROR_CODE.InternalError,
          400,
          'Storage provider tidak mendukung pembacaan file.',
        );
      }

      const fileData = await storageProvider.get(job.storageKey);
      if (!fileData) {
        throw new DomainError(
          ERROR_CODE.NotFound,
          404,
          'File fisik export tidak ditemukan di storage.',
        );
      }

      return {
        fileName: job.fileName,
        contentType: XLSX_MIME_TYPE,
        body: fileData.body,
      };
    },

    async deleteExportJob(id) {
      const [job] = await db.select().from(exportJobs).where(eq(exportJobs.id, id)).limit(1);
      if (!job) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Riwayat export tidak ditemukan.');
      }
      if (job.storageKey) {
        try {
          await storageProvider.delete(job.storageKey);
        } catch (err) {
          logger?.warn(
            { err, storageKey: job.storageKey },
            'Failed deleting export file on job delete',
          );
        }
      }
      await db.delete(exportJobs).where(eq(exportJobs.id, id));
    },

    async purgeExpiredExports() {
      const now = new Date();
      const expiredRows = await db
        .select()
        .from(exportJobs)
        .where(
          and(eq(exportJobs.status, EXPORT_JOB_STATUS.Completed), lte(exportJobs.expiresAt, now)),
        )
        .limit(100);

      for (const job of expiredRows) {
        await expireSingleJob(job);
      }

      if (expiredRows.length > 0) {
        logger?.info(
          { count: expiredRows.length },
          'Purged expired export files (>7 days retention)',
        );
      }
      return expiredRows.length;
    },

    async recoverAndStartBackgroundWorkers() {
      // Scrub any legacy raw technical error messages persisted before sanitization hardening
      const failedJobs = await db
        .select({ id: exportJobs.id, errorMessage: exportJobs.errorMessage })
        .from(exportJobs)
        .where(eq(exportJobs.status, EXPORT_JOB_STATUS.Failed));

      for (const fj of failedJobs) {
        if (!fj.errorMessage) continue;
        const safe = sanitizePublicErrorMessage(
          fj.errorMessage,
          'Proses export gagal karena kendala internal server. Silakan coba ulang.',
        );
        if (safe !== fj.errorMessage) {
          await db.update(exportJobs).set({ errorMessage: safe }).where(eq(exportJobs.id, fj.id));
        }
      }

      await db
        .update(exportJobs)
        .set({ status: EXPORT_JOB_STATUS.Queued, startedAt: null })
        .where(eq(exportJobs.status, EXPORT_JOB_STATUS.Processing));

      const [queued] = await db
        .select({ id: exportJobs.id })
        .from(exportJobs)
        .where(inArray(exportJobs.status, [EXPORT_JOB_STATUS.Queued]))
        .limit(1);

      if (queued) {
        scheduleProcessing();
      }

      try {
        await this.purgeExpiredExports();
      } catch (err) {
        logger?.error({ err }, 'Initial export retention sweep failed');
      }

      if (!sweepTimer) {
        sweepTimer = setInterval(() => {
          void this.purgeExpiredExports().catch((err) => {
            logger?.error({ err }, 'Scheduled export retention sweep failed');
          });
        }, SWEEP_INTERVAL_MS);
        sweepTimer.unref();
      }
    },

    stopBackgroundWorkers() {
      if (sweepTimer) {
        clearInterval(sweepTimer);
        sweepTimer = null;
      }
    },
  };
}
