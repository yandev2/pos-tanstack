import { createProductSchema, createStockInboundSchema, SUPPLIER_TYPE } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import {
  buildSawitProductCreateInput,
  resolveSawitSeedOptions,
  SAWIT_BATCH_1_CATALOG,
} from './seed-sawit-batch1.js';

describe('@repo/core seed-sawit-batch1 catalog & options', () => {
  it('contains all 9 sawit varieties with exact Batch 1 quantities totaling 132,000 pokok and no photos', () => {
    expect(SAWIT_BATCH_1_CATALOG).toHaveLength(9);

    const expectedByVariety: Record<string, number> = {
      'PPKS 540': 27_000,
      'PPKS 540 NG': 10_000,
      'PPKS Dumpy': 35_000,
      'SJ 2': 10_000,
      'SK 5': 10_000,
      'Socfin Lamme': 10_000,
      'PPKS 239': 5_000,
      'PPKS Simalungun': 10_000,
      'PPKS Yangambi': 15_000,
    };

    const actualByVariety = Object.fromEntries(
      SAWIT_BATCH_1_CATALOG.map((item) => [item.variety, item.qty]),
    );
    expect(actualByVariety).toEqual(expectedByVariety);

    const totalQty = SAWIT_BATCH_1_CATALOG.reduce((sum, item) => sum + item.qty, 0);
    expect(totalQty).toBe(132_000);

    // Uniqueness checks
    expect(new Set(SAWIT_BATCH_1_CATALOG.map((i) => i.sku)).size).toBe(9);
    expect(new Set(SAWIT_BATCH_1_CATALOG.map((i) => i.slug)).size).toBe(9);
    expect(new Set(SAWIT_BATCH_1_CATALOG.map((i) => i.batchCode)).size).toBe(9);

    // Every product must validate cleanly against createProductSchema with null images & 0 initialStock
    for (const spec of SAWIT_BATCH_1_CATALOG) {
      const payload = buildSawitProductCreateInput(spec);
      const parsed = createProductSchema.safeParse(payload);
      expect(parsed.success, `Invalid product schema for ${spec.variety}`).toBe(true);
      expect(payload.initialStock).toBe(0);
      expect(payload.imageUrl).toBeNull();
      expect(payload.secondaryImageUrl).toBeNull();
    }

    // Inbound payload must validate cleanly against createStockInboundSchema
    const fakeUuid = '11111111-1111-4111-8111-111111111111';
    const inboundParsed = createStockInboundSchema.safeParse({
      supplierType: SUPPLIER_TYPE.Internal,
      supplierName: 'Pembibitan Internal — Batch 1',
      inboundDate: '2026-12-29',
      notes: 'Pencatatan stok awal Bibit Sawit Batch 1',
      items: SAWIT_BATCH_1_CATALOG.map((spec) => ({
        productId: fakeUuid,
        qty: spec.qty,
        unitCost: spec.unitCost,
        sellingPrice: spec.sellingPrice,
        batchCode: spec.batchCode,
        ageMonthsAtReceipt: 12,
        notes: `Batch 1 ${spec.variety}`,
      })),
    });
    expect(inboundParsed.success).toBe(true);
  });

  it('parses and validates optional CLI overrides safely', () => {
    const defaults = resolveSawitSeedOptions([]);
    expect(defaults.inboundDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(defaults.ageMonthsAtReceipt).toBe(12);
    expect(defaults.supplierType).toBe(SUPPLIER_TYPE.Internal);
    expect(defaults.supplierName).toBe('Pembibitan Internal — Batch 1');

    const custom = resolveSawitSeedOptions([
      '--date=2026-11-15',
      '--age=6',
      '--supplier-type=EXTERNAL',
      '--supplier-name=PPKS Medan Resmi',
    ]);
    expect(custom).toEqual({
      inboundDate: '2026-11-15',
      ageMonthsAtReceipt: 6,
      supplierType: SUPPLIER_TYPE.External,
      supplierName: 'PPKS Medan Resmi',
    });

    expect(() => resolveSawitSeedOptions(['--date=29-12-2026'])).toThrow();
    expect(() => resolveSawitSeedOptions(['--age=99'])).toThrow();
    expect(() => resolveSawitSeedOptions(['--supplier-type=INVALID'])).toThrow();
  });
});
