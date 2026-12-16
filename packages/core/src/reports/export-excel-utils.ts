import {
  BATCH_AGE_STATUS,
  MENTORING_STATUS,
  PAYMENT_METHOD,
  PRODUCT_TYPE,
  SALE_STATUS,
  STOCK_OPNAME_REASON,
  SUPPLIER_TYPE,
  VOID_ITEM_CONDITION,
} from '@repo/contracts';
import type ExcelJS from 'exceljs';

export const RUPIAH_NUM_FMT = '"Rp "#,##0;("Rp "#,##0);"-"';
export const QTY_NUM_FMT = '#,##0.###';
export const INT_NUM_FMT = '#,##0';
export const PERCENT_NUM_FMT = '0.0%';

export type SemanticTone = 'success' | 'warning' | 'danger' | 'neutral';

export interface SheetBannerContext {
  readonly storeName: string;
  readonly storeContactLine: string;
  readonly jobNumber: string;
  readonly dateRangeText: string;
  readonly creatorName: string;
  readonly generatedAtText: string;
}

export interface ReportColumnDef<TRow extends Record<string, string | number | null>> {
  readonly header: string;
  readonly key: keyof TRow & string;
  readonly width?: number;
  readonly align?: 'left' | 'center' | 'right';
  readonly numFmt?: string;
  readonly totalMode?: 'label' | 'sum' | 'custom';
  readonly customTotal?: (rows: readonly TRow[]) => string | number | null;
  readonly semanticTone?: (value: string | number | null, row: TRow) => SemanticTone | null;
}

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export function sanitizeExcelText(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function toNum(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function computeMarginRatio(profit: number, revenue: number): number {
  if (revenue <= 0) return 0;
  return profit / revenue;
}

export function formatIndoDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return iso;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const day = match[3];
  const monthLabel = MONTH_SHORT_ID[monthIdx];
  if (!monthLabel) return iso;
  return `${day} ${monthLabel} ${year}`;
}

export function labelProductType(type: string): string {
  if (type === PRODUCT_TYPE.BibitSawit) return 'Bibit Sawit';
  if (type === PRODUCT_TYPE.Pupuk) return 'Pupuk';
  return type;
}

export function labelSupplierType(type: string): string {
  if (type === SUPPLIER_TYPE.Internal) return 'Internal (Kebun Sendiri)';
  if (type === SUPPLIER_TYPE.External) return 'Eksternal (Pemasok Luar)';
  return type;
}

export function labelBatchAgeStatus(status: string): string {
  switch (status) {
    case BATCH_AGE_STATUS.Ready:
      return 'Siap Tanam';
    case BATCH_AGE_STATUS.NearOverAge:
      return 'Mendekati Over-Age';
    case BATCH_AGE_STATUS.OverAge:
      return 'Over-Age (Perlu Afkir)';
    case BATCH_AGE_STATUS.NotApplicable:
      return 'Tidak Berlaku';
    default:
      return status;
  }
}

export function labelPaymentMethod(method: string): string {
  if (method === PAYMENT_METHOD.BankTransfer) return 'Transfer Bank';
  if (method === PAYMENT_METHOD.Cash) return 'Tunai';
  return method;
}

export function labelSaleStatus(status: string): string {
  switch (status) {
    case SALE_STATUS.Completed:
      return 'Selesai';
    case SALE_STATUS.PartialVoid:
      return 'Void Sebagian';
    case SALE_STATUS.Void:
      return 'Dibatalkan (Void)';
    default:
      return status;
  }
}

export function labelVoidCondition(condition: string): string {
  if (condition === VOID_ITEM_CONDITION.Good) {
    return 'Masih Bisa Dijual (Stok Kembali)';
  }
  if (condition === VOID_ITEM_CONDITION.Damaged) {
    return 'Rusak / Afkir (Hangus)';
  }
  return condition;
}

export function labelOpnameReason(reason: string): string {
  switch (reason) {
    case STOCK_OPNAME_REASON.PhysicalCount:
      return 'Opname Rutin / Hitung Fisik';
    case STOCK_OPNAME_REASON.SeedlingDead:
      return 'Bibit Sawit Mati';
    case STOCK_OPNAME_REASON.OverAgeCull:
      return 'Afkir Bibit Over-Age';
    case STOCK_OPNAME_REASON.FertilizerDamaged:
      return 'Pupuk Rusak / Sobek / Susut';
    case STOCK_OPNAME_REASON.InternalUse:
      return 'Pemakaian Internal';
    default:
      return reason;
  }
}

export function labelMentoringStatus(status: string): string {
  switch (status) {
    case MENTORING_STATUS.Active:
      return 'Sedang Berjalan';
    case MENTORING_STATUS.Expired:
      return 'Berakhir / Selesai';
    case MENTORING_STATUS.Cancelled:
      return 'Dibatalkan';
    default:
      return status;
  }
}

export function labelStockStatus(stockQty: number, minStock: number): string {
  if (stockQty <= 0) return 'Stok Habis';
  if (stockQty <= minStock) return 'Stok Menipis';
  return 'Aman';
}

export function describeMentoringRemaining(
  endDateIso: string,
  status: string,
  todayIso: string,
): string {
  if (status === MENTORING_STATUS.Expired) return 'Sudah Berakhir';
  if (status === MENTORING_STATUS.Cancelled) return 'Dibatalkan';
  const endMs = Date.parse(`${endDateIso.slice(0, 10)}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(endMs) || !Number.isFinite(todayMs)) return '-';
  const diffDays = Math.round((endMs - todayMs) / 86_400_000);
  if (diffDays > 0) return `Sisa ${diffDays} hari`;
  if (diffDays === 0) return 'Berakhir hari ini';
  return `Lewat ${Math.abs(diffDays)} hari`;
}

export function columnIndexToLetter(index: number): string {
  let n = index;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
};

const SEMANTIC_STYLE_MAP: Record<
  SemanticTone,
  { readonly bg: string; readonly fg: string; readonly bold: boolean }
> = {
  success: { bg: 'FFDCFCE7', fg: 'FF166534', bold: true },
  warning: { bg: 'FFFEF3C7', fg: 'FF92400E', bold: true },
  danger: { bg: 'FFFEE2E2', fg: 'FF991B1B', bold: true },
  neutral: { bg: 'FFF1F5F9', fg: 'FF334155', bold: false },
};

export function applySemanticCellStyle(cell: ExcelJS.Cell, tone: SemanticTone): void {
  const palette = SEMANTIC_STYLE_MAP[tone];
  cell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: palette.bg },
  };
  cell.font = {
    size: 10,
    bold: palette.bold,
    color: { argb: palette.fg },
  };
}

export function configurePrintLayout(sheet: ExcelJS.Worksheet): void {
  sheet.pageSetup = {
    paperSize: 9, // A4
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.35,
      right: 0.35,
      top: 0.45,
      bottom: 0.45,
      header: 0.2,
      footer: 0.2,
    },
  };
}

export function writeSheetBanner(
  sheet: ExcelJS.Worksheet,
  colCount: number,
  reportTitle: string,
  banner: SheetBannerContext,
): void {
  const lastCol = columnIndexToLetter(Math.max(2, colCount));

  sheet.mergeCells(`A1:${lastCol}1`);
  const titleCell = sheet.getCell('A1');
  titleCell.value = sanitizeExcelText(banner.storeName.toUpperCase());
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF14532D' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(1).height = 24;

  sheet.mergeCells(`A2:${lastCol}2`);
  const subCell = sheet.getCell('A2');
  subCell.value = sanitizeExcelText(
    banner.storeContactLine ? `${reportTitle}  |  ${banner.storeContactLine}` : reportTitle,
  );
  subCell.font = { bold: true, size: 10.5, color: { argb: 'FF0F172A' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(2).height = 20;

  sheet.mergeCells(`A3:${lastCol}3`);
  const metaCell = sheet.getCell('A3');
  metaCell.value = sanitizeExcelText(
    `Kode: ${banner.jobNumber}  •  Periode: ${banner.dateRangeText}  •  Dibuat oleh: ${banner.creatorName}  •  Waktu Cetak: ${banner.generatedAtText}`,
  );
  metaCell.font = { size: 9.5, italic: true, color: { argb: 'FF475569' } };
  metaCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(3).height = 18;

  sheet.getRow(4).height = 8;
}

export function addReportTableSheet<TRow extends Record<string, string | number | null>>(
  workbook: ExcelJS.Workbook,
  options: {
    readonly sheetName: string;
    readonly reportTitle: string;
    readonly banner: SheetBannerContext;
    readonly columns: readonly ReportColumnDef<TRow>[];
    readonly rows: readonly TRow[];
  },
): number {
  const { sheetName, reportTitle, banner, columns, rows } = options;
  const safeName = sheetName.slice(0, 31);
  const sheet = workbook.addWorksheet(safeName);

  writeSheetBanner(sheet, columns.length, reportTitle, banner);
  configurePrintLayout(sheet);

  const headerRowIndex = 5;
  const headerRow = sheet.getRow(headerRowIndex);
  headerRow.height = 26;

  columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.header;
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF14532D' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: col.align ?? (col.numFmt ? 'right' : 'left'),
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  sheet.views = [{ state: 'frozen', ySplit: headerRowIndex }];
  if (columns.length > 0) {
    sheet.autoFilter = {
      from: { row: headerRowIndex, column: 1 },
      to: { row: headerRowIndex, column: columns.length },
    };
  }

  const dataStartRow = headerRowIndex + 1;

  if (rows.length === 0) {
    const lastCol = columnIndexToLetter(Math.max(1, columns.length));
    sheet.mergeCells(`A${dataStartRow}:${lastCol}${dataStartRow}`);
    const emptyCell = sheet.getCell(`A${dataStartRow}`);
    emptyCell.value = 'Tidak ada data pada periode/filter yang dipilih.';
    emptyCell.font = { italic: true, size: 10, color: { argb: 'FF64748B' } };
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(dataStartRow).height = 24;
  } else {
    rows.forEach((rowData, rowOffset) => {
      const excelRow = sheet.getRow(dataStartRow + rowOffset);
      excelRow.height = 20;
      const isEven = rowOffset % 2 === 1;

      columns.forEach((col, colOffset) => {
        const cell = excelRow.getCell(colOffset + 1);
        const rawValue = rowData[col.key] ?? null;
        cell.value = typeof rawValue === 'string' ? sanitizeExcelText(rawValue) : rawValue;
        cell.font = { size: 10, color: { argb: 'FF0F172A' } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: col.align ?? (col.numFmt ? 'right' : 'left'),
        };
        if (col.numFmt && typeof rawValue === 'number') {
          cell.numFmt = col.numFmt;
        }
        cell.border = THIN_BORDER;
        if (isEven) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF8FAFC' },
          };
        }
        const tone = col.semanticTone ? col.semanticTone(rawValue, rowData) : null;
        if (tone) {
          applySemanticCellStyle(cell, tone);
        }
      });
    });

    const hasTotalRow = columns.some((c) => Boolean(c.totalMode));
    if (hasTotalRow) {
      const dataEndRow = dataStartRow + rows.length - 1;
      const totalRowIndex = dataEndRow + 1;
      const totalRow = sheet.getRow(totalRowIndex);
      totalRow.height = 24;

      columns.forEach((col, colOffset) => {
        const cell = totalRow.getCell(colOffset + 1);
        const colLetter = columnIndexToLetter(colOffset + 1);

        if (col.totalMode === 'label') {
          cell.value = 'GRAND TOTAL';
        } else if (col.totalMode === 'sum') {
          const sumVal = rows.reduce((acc, r) => acc + toNum(r[col.key]), 0);
          cell.value = {
            formula: `SUM(${colLetter}${dataStartRow}:${colLetter}${dataEndRow})`,
            result: sumVal,
          };
          if (col.numFmt) cell.numFmt = col.numFmt;
        } else if (col.totalMode === 'custom' && col.customTotal) {
          const val = col.customTotal(rows);
          cell.value = typeof val === 'string' ? sanitizeExcelText(val) : val;
          if (col.numFmt && typeof val === 'number') cell.numFmt = col.numFmt;
        } else {
          cell.value = '';
        }

        cell.font = { bold: true, size: 10, color: { argb: 'FF14532D' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFECFDF5' },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: col.align ?? (col.numFmt ? 'right' : 'left'),
        };
        cell.border = {
          top: { style: 'medium', color: { argb: 'FF14532D' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'double', color: { argb: 'FF14532D' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      });
    }
  }

  // Auto-size columns cleanly based on headers and sampled data
  columns.forEach((col, colOffset) => {
    let maxLen = col.header.length;
    const sampleLimit = Math.min(rows.length, 250);
    for (let i = 0; i < sampleLimit; i += 1) {
      const val = rows[i]?.[col.key];
      if (val !== null && val !== undefined) {
        const displayLen =
          typeof val === 'number' && col.numFmt === RUPIAH_NUM_FMT
            ? `Rp ${Math.round(val).toLocaleString('id-ID')}`.length + 2
            : String(val).length;
        maxLen = Math.max(maxLen, displayLen);
      }
    }
    const targetCol = sheet.getColumn(colOffset + 1);
    targetCol.width = Math.min(44, Math.max(col.width ?? 12, maxLen + 4));
  });

  return rows.length;
}
