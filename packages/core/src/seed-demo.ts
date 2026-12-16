import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAYMENT_METHOD, PRODUCT_TYPE, STOCK_OPNAME_REASON, SUPPLIER_TYPE } from '@repo/contracts';
import { createDbClient, productBatches, products, users } from '@repo/db';
import { getServerEnv } from '@repo/env/server';
import { createLogger } from '@repo/logger';
import { eq } from 'drizzle-orm';
import { createInboundService } from './inventory/inbound-service.js';
import { createOpnameService } from './inventory/opname-service.js';
import { createProductService } from './inventory/product-service.js';
import { createSalesService } from './sales/sales-service.js';

const logger = createLogger({ service: 'seed-demo' });

function daysAgoIso(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export async function runDemoSeed(): Promise<void> {
  const env = getServerEnv();
  if (env.NODE_ENV === 'production') {
    throw new Error('Demo seeder is strictly forbidden in production environment.');
  }

  const { db, sql } = createDbClient(env.DATABASE_URL);

  try {
    const [existingSawit] = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.sku, 'SAWIT-DXP-01'))
      .limit(1);

    if (existingSawit) {
      logger.info('Demo data (SAWIT-DXP-01) already exists — skipping duplicate seed.');
      return;
    }

    const [superUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, 'superadmin@pos-sawit.test'))
      .limit(1);

    if (!superUser) {
      throw new Error('Jalankan db:seed terlebih dahulu sebelum seed-demo.');
    }

    const productSvc = createProductService(db);
    const inboundSvc = createInboundService(db);
    const opnameSvc = createOpnameService(db);
    const salesSvc = createSalesService(db);

    const bibit = await productSvc.createProduct(
      {
        sku: 'SAWIT-DXP-01',
        slug: 'bibit-sawit-dxp-unggulan',
        name: 'Bibit Sawit DxP Unggul Siap Tanam',
        productType: PRODUCT_TYPE.BibitSawit,
        baseUnit: 'Pokok',
        maxAgeMonths: 18,
        initialStock: 0,
        minStock: 30,
        purchasePrice: 30000,
        sellingPrice: 55000,
        shortDescription: 'Bibit sawit unggul bersertifikat dengan kelompok umur terukur.',
        showOnWeb: true,
        isFeatured: true,
        hasMentoringBenefit: true,
        mentoringDurationMonths: 12,
        mentoringMinQty: 5,
      },
      superUser.id,
    );

    const pupuk = await productSvc.createProduct(
      {
        sku: 'PUPUK-NPK-01',
        slug: 'pupuk-npk-15-15-15',
        name: 'Pupuk NPK Sawit 15-15-15 (50Kg)',
        productType: PRODUCT_TYPE.Pupuk,
        baseUnit: 'Sak',
        initialStock: 0,
        minStock: 10,
        purchasePrice: 15000,
        sellingPrice: 20000,
        shortDescription: 'Pupuk NPK majemuk seimbang untuk fase pertumbuhan kelapa sawit.',
        showOnWeb: true,
        isFeatured: true,
        hasMentoringBenefit: false,
        mentoringDurationMonths: 0,
        mentoringMinQty: 1,
      },
      superUser.id,
    );

    // Barang Masuk 1: Pembibitan Internal
    await inboundSvc.createStockInbound(
      {
        supplierType: SUPPLIER_TYPE.Internal,
        supplierName: 'Pembibitan Blok A Kebun Inti',
        inboundDate: daysAgoIso(10),
        notes: 'Batch awal bibit siap tanam',
        items: [
          {
            productId: bibit.id,
            qty: 120,
            unitCost: 30000,
            sellingPrice: 55000,
            ageMonthsAtReceipt: 12,
          },
        ],
      },
      superUser.id,
    );

    // Barang Masuk 2: Pupuk Batch 1 (Rp 10.000) & Batch 2 (Rp 15.000) dari Pemasok External
    await inboundSvc.createStockInbound(
      {
        supplierType: SUPPLIER_TYPE.External,
        supplierName: 'CV Tani Makmur Jaya',
        inboundDate: daysAgoIso(9),
        notes: 'Pengiriman pupuk tahap pertama',
        items: [{ productId: pupuk.id, qty: 20, unitCost: 10000, sellingPrice: 15000 }],
      },
      superUser.id,
    );

    await inboundSvc.createStockInbound(
      {
        supplierType: SUPPLIER_TYPE.External,
        supplierName: 'PT Pupuk Nusantara',
        inboundDate: daysAgoIso(4),
        notes: 'Pengiriman pupuk tahap kedua (harga naik)',
        items: [{ productId: pupuk.id, qty: 30, unitCost: 15000, sellingPrice: 22000 }],
      },
      superUser.id,
    );

    // 1 Sampel Opname Stok Pupuk (sesuaikan fisik)
    const pupukBatches = await db
      .select()
      .from(productBatches)
      .where(eq(productBatches.productId, pupuk.id));
    if (pupukBatches[0]) {
      await opnameSvc.createStockOpname(
        {
          opnameDate: daysAgoIso(3),
          productId: pupuk.id,
          batchId: pupukBatches[0].id,
          physicalStock: 18,
          reason: STOCK_OPNAME_REASON.FertilizerDamaged,
          notes: '2 sak sobek saat bongkar',
        },
        superUser.id,
      );
    }

    // Penjualan 7 hari terakhir
    for (let dayOffset = 6; dayOffset >= 0; dayOffset -= 1) {
      await salesSvc.createSale(
        {
          saleDate: daysAgoIso(dayOffset),
          customerName: `Pelanggan Kebun #${String(7 - dayOffset)}`,
          paymentMethod: dayOffset % 2 === 0 ? PAYMENT_METHOD.Cash : PAYMENT_METHOD.BankTransfer,
          items: [
            { productId: bibit.id, qty: 5 + (dayOffset % 3) },
            { productId: pupuk.id, qty: 2 },
          ],
        },
        superUser.id,
      );
    }

    logger.info('Demo seed completed cleanly.');
  } finally {
    await sql.end();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runDemoSeed().catch((err: unknown) => {
    logger.fatal({ err }, 'Demo seed failed');
    process.exitCode = 1;
  });
}
