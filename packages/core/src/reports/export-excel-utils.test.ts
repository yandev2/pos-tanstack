import {
  BATCH_AGE_STATUS,
  MENTORING_STATUS,
  SALE_STATUS,
  STOCK_OPNAME_REASON,
  SUPPLIER_TYPE,
  VOID_ITEM_CONDITION,
} from '@repo/contracts';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  RUPIAH_NUM_FMT,
  addReportTableSheet,
  columnIndexToLetter,
  computeMarginRatio,
  describeMentoringRemaining,
  formatIndoDate,
  labelBatchAgeStatus,
  labelMentoringStatus,
  labelOpnameReason,
  labelSaleStatus,
  labelStockStatus,
  labelSupplierType,
  labelVoidCondition,
  sanitizeExcelText,
  type ReportColumnDef,
} from './export-excel-utils.js';

describe('@repo/core export-excel-utils', () => {
  it('neutralizes Excel formula injection prefixes while preserving safe text', () => {
    expect(sanitizeExcelText('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)");
    expect(sanitizeExcelText('+cmd|/C calc')).toBe("'+cmd|/C calc");
    expect(sanitizeExcelText('-100')).toBe("'-100");
    expect(sanitizeExcelText('@HYPERLINK')).toBe("'@HYPERLINK");
    expect(sanitizeExcelText('Bibit Sawit DxP PPKS')).toBe('Bibit Sawit DxP PPKS');
  });

  it('formats dates and translates all database codes to Indonesian business labels', () => {
    expect(formatIndoDate('2026-12-15')).toBe('15 Des 2026');
    expect(formatIndoDate(null)).toBe('-');
    expect(labelSupplierType(SUPPLIER_TYPE.Internal)).toBe('Internal (Kebun Sendiri)');
    expect(labelBatchAgeStatus(BATCH_AGE_STATUS.OverAge)).toBe('Over-Age (Perlu Afkir)');
    expect(labelSaleStatus(SALE_STATUS.PartialVoid)).toBe('Void Sebagian');
    expect(labelVoidCondition(VOID_ITEM_CONDITION.Damaged)).toBe('Rusak / Afkir (Hangus)');
    expect(labelOpnameReason(STOCK_OPNAME_REASON.OverAgeCull)).toBe('Afkir Bibit Over-Age');
    expect(labelMentoringStatus(MENTORING_STATUS.Active)).toBe('Sedang Berjalan');
    expect(labelStockStatus(0, 10)).toBe('Stok Habis');
    expect(labelStockStatus(8, 10)).toBe('Stok Menipis');
    expect(labelStockStatus(25, 10)).toBe('Aman');
    expect(describeMentoringRemaining('2026-12-25', MENTORING_STATUS.Active, '2026-12-15')).toBe(
      'Sisa 10 hari',
    );
    expect(describeMentoringRemaining('2026-12-15', MENTORING_STATUS.Active, '2026-12-15')).toBe(
      'Berakhir hari ini',
    );
    expect(describeMentoringRemaining('2026-12-10', MENTORING_STATUS.Active, '2026-12-15')).toBe(
      'Lewat 5 hari',
    );
    expect(describeMentoringRemaining('2026-12-25', MENTORING_STATUS.Expired, '2026-12-15')).toBe(
      'Sudah Berakhir',
    );
    expect(columnIndexToLetter(1)).toBe('A');
    expect(columnIndexToLetter(26)).toBe('Z');
    expect(columnIndexToLetter(27)).toBe('AA');
    expect(computeMarginRatio(25_000, 100_000)).toBeCloseTo(0.25);
    expect(computeMarginRatio(10_000, 0)).toBe(0);
  });

  it('builds a styled multi-row report sheet with kop banner, SUM formulas, and valid xlsx output', async () => {
    interface SampleRow extends Record<string, string | number | null> {
      code: string;
      status: string;
      revenue: number;
    }

    const columns: ReportColumnDef<SampleRow>[] = [
      { header: 'Kode', key: 'code', totalMode: 'label' },
      {
        header: 'Status',
        key: 'status',
        semanticTone: (v) => (v === 'Selesai' ? 'success' : 'danger'),
      },
      { header: 'Omzet', key: 'revenue', numFmt: RUPIAH_NUM_FMT, totalMode: 'sum' },
    ];

    const workbook = new ExcelJS.Workbook();
    const rowCount = addReportTableSheet(workbook, {
      sheetName: 'Penjualan',
      reportTitle: 'LAPORAN PENJUALAN',
      banner: {
        storeName: 'Unit Bisnis Sawit',
        storeContactLine: 'Jl. Kebun No. 1',
        jobNumber: 'EXP-202612-0001',
        dateRangeText: 'Seluruh Periode (All-Time)',
        creatorName: 'Superadmin',
        generatedAtText: '15 Des 2026 15:00 WIB',
      },
      columns,
      rows: [
        { code: 'INV-001', status: 'Selesai', revenue: 150_000 },
        { code: '=EVIL', status: 'Dibatalkan (Void)', revenue: 50_000 },
      ],
    });

    expect(rowCount).toBe(2);
    const sheet = workbook.getWorksheet('Penjualan');
    expect(sheet).toBeDefined();
    expect(sheet?.getCell('A1').value).toBe('UNIT BISNIS SAWIT');
    expect(sheet?.getCell('A5').value).toBe('Kode');
    expect(sheet?.getCell('A7').value).toBe("'=EVIL");
    expect(sheet?.getCell('A8').value).toBe('GRAND TOTAL');
    expect(sheet?.getCell('C8').value).toEqual({
      formula: 'SUM(C6:C7)',
      result: 200_000,
    });

    const buf = await workbook.xlsx.writeBuffer();
    expect(buf.byteLength).toBeGreaterThan(500);
  });
});
