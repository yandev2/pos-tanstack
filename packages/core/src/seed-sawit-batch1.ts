import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PRODUCT_TYPE,
  SUPPLIER_TYPE,
  USER_ROLE,
  type CreateProductInput,
  type SupplierType,
} from '@repo/contracts';
import { createDbClient, productBatches, products, users } from '@repo/db';
import { getServerEnv } from '@repo/env/server';
import { createLogger } from '@repo/logger';
import { and, asc, eq, or } from 'drizzle-orm';
import { createInboundService } from './inventory/inbound-service.js';
import { createProductService } from './inventory/product-service.js';

const logger = createLogger({ service: 'seed-sawit-batch1' });

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const DEFAULT_SAWIT_UNIT_COST = 32_000;
export const DEFAULT_SAWIT_SELLING_PRICE = 55_000;
export const DEFAULT_SAWIT_MIN_STOCK = 500;
export const DEFAULT_SAWIT_MAX_AGE_MONTHS = 18;
export const DEFAULT_SAWIT_MENTORING_MONTHS = 12;
export const DEFAULT_SAWIT_MENTORING_MIN_QTY = 100;
export const DEFAULT_SAWIT_AGE_MONTHS_AT_RECEIPT = 12;
export const DEFAULT_SAWIT_SUPPLIER_NAME = 'Pembibitan Internal — Batch 1';

export interface SawitBatch1ProductSpec {
  readonly variety: string;
  readonly sku: string;
  readonly slug: string;
  readonly name: string;
  readonly batchCode: string;
  readonly qty: number;
  readonly unitCost: number;
  readonly sellingPrice: number;
  readonly badgeLabel: string;
  readonly isFeatured: boolean;
  readonly shortDescription: string;
  readonly descriptionHtml: string;
  readonly specificationsHtml: string;
  readonly careInstructionsHtml: string;
  readonly highlights: readonly [string, string, string];
}

export const SAWIT_BATCH_1_CATALOG: readonly SawitBatch1ProductSpec[] = [
  {
    variety: 'PPKS 540',
    sku: 'SAWIT-PPKS-540',
    slug: 'bibit-sawit-ppks-540',
    name: 'Bibit Sawit DxP PPKS 540',
    batchCode: 'BATCH-1-PPKS-540',
    qty: 27_000,
    unitCost: DEFAULT_SAWIT_UNIT_COST,
    sellingPrice: DEFAULT_SAWIT_SELLING_PRICE,
    badgeLabel: 'Favorit Pekebun',
    isFeatured: true,
    shortDescription:
      'Varietas unggulan DxP PPKS 540 berkarakter cepat berbuah dengan mesokarp tebal dan rendemen minyak CPO tinggi.',
    descriptionHtml:
      '<p><strong>Bibit Kelapa Sawit DxP PPKS 540</strong> merupakan salah satu varietas paling diminati pekebun karena sifatnya yang <strong>genjah (cepat berbuah)</strong>, daging buah tebal, dan potensi rendemen minyak sangat baik.</p><ul><li>Adaptif untuk lahan mineral datar hingga bergelombang dengan kultur teknis standar.</li><li>Potensi produksi TBS stabil sejak TM 1 hingga masa puncak produksi.</li><li>Diseleksi ketat di areal main nursery dengan catatan batch dan umur tanam transparan.</li></ul>',
    specificationsHtml:
      '<ul><li><strong>Varietas:</strong> DxP PPKS 540 (Tenera)</li><li><strong>Satuan:</strong> Pokok (Polybag Main Nursery)</li><li><strong>Kelompok Umur Siap Tanam:</strong> 12–18 bulan</li><li><strong>Kerapatan Tanam Anjuran:</strong> 136–143 pokok/hektare</li><li><strong>Potensi Rendemen CPO:</strong> ± 27%</li><li><strong>Status Foto &amp; Batch:</strong> Terdaftar resmi Batch 1 (FIFO)</li></ul>',
    careInstructionsHtml:
      '<ol><li>Siram bibit hingga media polybag lembap merata sebelum pemuatan dan segera setelah tiba di lokasi kebun.</li><li>Siapkan lubang tanam 60 × 60 × 60 cm dan aplikasikan pupuk dasar fosfat (RP) sesuai anjuran agronomi.</li><li>Lepas polybag dengan hati-hati agar bola tanah tidak pecah, padatkan tanah di sekeliling pangkal batang, lalu rawat piringan bebas gulma.</li></ol>',
    highlights: [
      'Cepat Berbuah & Rendemen Tinggi',
      'Vigor Seragam Siap Tanam',
      'Tercatat Resmi Batch 1 FIFO',
    ],
  },
  {
    variety: 'PPKS 540 NG',
    sku: 'SAWIT-PPKS-540-NG',
    slug: 'bibit-sawit-ppks-540-ng',
    name: 'Bibit Sawit DxP PPKS 540 NG',
    batchCode: 'BATCH-1-PPKS-540-NG',
    qty: 10_000,
    unitCost: DEFAULT_SAWIT_UNIT_COST,
    sellingPrice: DEFAULT_SAWIT_SELLING_PRICE,
    badgeLabel: 'Toleran Ganoderma',
    isFeatured: false,
    shortDescription:
      'Generasi pengembangan PPKS 540 yang dirancang lebih tangguh terhadap serangan Ganoderma sekaligus menjaga produktivitas tinggi.',
    descriptionHtml:
      '<p><strong>Bibit Kelapa Sawit DxP PPKS 540 NG</strong> adalah pengembangan dari lini PPKS 540 yang difokuskan untuk <strong>ketahanan lebih baik pada lahan replanting</strong> maupun area berisiko serangan <em>Ganoderma</em>.</p><ul><li>Mempertahankan karakter cepat berbuah dan persentase daging buah tebal khas seri 540.</li><li>Direkomendasikan untuk peremajaan kebun generasi kedua dan ketiga.</li><li>Bibit sehat berakar kuat hasil seleksi ketat tahap main nursery.</li></ul>',
    specificationsHtml:
      '<ul><li><strong>Varietas:</strong> DxP PPKS 540 NG (Tenera)</li><li><strong>Satuan:</strong> Pokok (Polybag Main Nursery)</li><li><strong>Kelompok Umur Siap Tanam:</strong> 12–18 bulan</li><li><strong>Rekomendasi Lahan:</strong> Mineral &amp; area peremajaan (replanting)</li><li><strong>Kerapatan Tanam Anjuran:</strong> 143 pokok/hektare</li></ul>',
    careInstructionsHtml:
      '<ol><li>Pada lahan replanting, pastikan sanitasi sisa batang lapuk dilakukan dengan baik sebelum penanaman.</li><li>Aplikasikan agensia hayati (seperti <em>Trichoderma</em>) dan pupuk dasar di lubang tanam.</li><li>Jaga drainase piringan tetap baik dan lakukan pemupukan berimbang secara berkala.</li></ol>',
    highlights: [
      'Ideal untuk Lahan Replanting',
      'Ketahanan Ganoderma Lebih Baik',
      'Produktivitas Tinggi Khas Seri 540',
    ],
  },
  {
    variety: 'PPKS Dumpy',
    sku: 'SAWIT-PPKS-DUMPY',
    slug: 'bibit-sawit-ppks-dumpy',
    name: 'Bibit Sawit DxP PPKS Dumpy',
    batchCode: 'BATCH-1-PPKS-DUMPY',
    qty: 35_000,
    unitCost: DEFAULT_SAWIT_UNIT_COST,
    sellingPrice: DEFAULT_SAWIT_SELLING_PRICE,
    badgeLabel: 'Batang Rendah',
    isFeatured: true,
    shortDescription:
      'Varietas legendaris berbatang kekar dan pertumbuhan meninggi lambat sehingga masa panen ekonomis lebih panjang dan efisien.',
    descriptionHtml:
      '<p><strong>Bibit Kelapa Sawit DxP PPKS Dumpy</strong> dikenal luas berkat <strong>laju pertumbuhan meninggi yang lambat</strong>, batang besar kokoh, serta bobot tandan berat yang stabil hingga umur tua.</p><ul><li>Memudahkan tenaga panen dan menekan biaya panen dalam jangka panjang.</li><li>Bonggol kokoh dengan perakaran kuat, tahan rebah pada area terbuka.</li><li>Cocok untuk kebun rakyat maupun perkebunan skala luas yang mengutamakan umur ekonomis panjang.</li></ul>',
    specificationsHtml:
      '<ul><li><strong>Varietas:</strong> DxP PPKS Dumpy (Tenera)</li><li><strong>Satuan:</strong> Pokok (Polybag Main Nursery)</li><li><strong>Kelompok Umur Siap Tanam:</strong> 12–18 bulan</li><li><strong>Karakter Batang:</strong> Pertumbuhan meninggi lambat (± 40–55 cm/tahun)</li><li><strong>Kerapatan Tanam Anjuran:</strong> 130–136 pokok/hektare</li></ul>',
    careInstructionsHtml:
      '<ol><li>Atur jarak tanam sesuai tajuk lebar agar penerimaan cahaya matahari tiap pokok optimal.</li><li>Berikan penyiraman cukup sebelum pindah tanam dan hindari paparan terik berlebih saat pengangkutan.</li><li>Lakukan konsolidasi piringan serta pemupukan NPK dan Mg sesuai jadwal umur tanaman.</li></ol>',
    highlights: [
      'Pertumbuhan Meninggi Lambat',
      'Batang Kokoh & Tandan Berat',
      'Umur Panen Ekonomis Lebih Panjang',
    ],
  },
  {
    variety: 'SJ 2',
    sku: 'SAWIT-SJ-2',
    slug: 'bibit-sawit-sj-2',
    name: 'Bibit Sawit DxP SJ 2',
    batchCode: 'BATCH-1-SJ-2',
    qty: 10_000,
    unitCost: DEFAULT_SAWIT_UNIT_COST,
    sellingPrice: DEFAULT_SAWIT_SELLING_PRICE,
    badgeLabel: 'Sriwijaya Unggul',
    isFeatured: false,
    shortDescription:
      'Bibit unggul seri SJ 2 dengan daya adaptasi luas di lahan mineral maupun marginal serta potensi produksi tandan melimpah.',
    descriptionHtml:
      '<p><strong>Bibit Kelapa Sawit DxP SJ 2</strong> (Sriwijaya 2) merupakan varietas komersial unggul yang dikenal memiliki <strong>jumlah tandan banyak, ukuran buah seragam, dan daya adaptasi baik</strong> di berbagai agroekologi perkebunan Indonesia.</p><ul><li>Tahan terhadap variasi kondisi iklim dan tanah mineral dengan pemeliharaan standar.</li><li>Pertumbuhan vegetatif rapi dan cepat menutup kanopi.</li><li>Tersedia dalam kelompok umur terpantau untuk jadwal tanam kebun Anda.</li></ul>',
    specificationsHtml:
      '<ul><li><strong>Varietas:</strong> DxP SJ 2 (Sriwijaya 2)</li><li><strong>Satuan:</strong> Pokok (Polybag Main Nursery)</li><li><strong>Kelompok Umur Siap Tanam:</strong> 12–18 bulan</li><li><strong>Kerapatan Tanam Anjuran:</strong> 136–143 pokok/hektare</li><li><strong>Kesesuaian Lahan:</strong> Lahan mineral S1–S3</li></ul>',
    careInstructionsHtml:
      '<ol><li>Pastikan lahan bebas genangan air permanen dan lubang tanam telah disiapkan minimal 2 minggu sebelum tanam.</li><li>Aplikasikan pupuk dasar fosfat dan kompos organik bila tanah berpasir.</li><li>Lakukan pemantauan hama kumbang tanduk (<em>Oryctes</em>) secara rutin pada 6 bulan pertama.</li></ol>',
    highlights: [
      'Adaptasi Luas di Berbagai Lahan',
      'Jumlah Tandan Banyak & Stabil',
      'Seleksi Ketat Main Nursery',
    ],
  },
  {
    variety: 'SK 5',
    sku: 'SAWIT-SK-5',
    slug: 'bibit-sawit-sk-5',
    name: 'Bibit Sawit DxP SK 5',
    batchCode: 'BATCH-1-SK-5',
    qty: 10_000,
    unitCost: DEFAULT_SAWIT_UNIT_COST,
    sellingPrice: DEFAULT_SAWIT_SELLING_PRICE,
    badgeLabel: 'Kompak & Produktif',
    isFeatured: false,
    shortDescription:
      'Bibit varietas DxP SK 5 berpelepah rapi dengan pertumbuhan seragam dan performa hasil panen konsisten di berbagai tipe tanah.',
    descriptionHtml:
      '<p><strong>Bibit Kelapa Sawit DxP SK 5</strong> menawarkan keseimbangan antara <strong>vigor pertumbuhan yang seragam, tajuk rapi, dan potensi hasil panen tinggi</strong> untuk mendukung efisiensi perawatan kebun.</p><ul><li>Performa pertumbuhan awal cepat dengan batang tegap dan daun hijau sehat.</li><li>Mudah dalam pengelolaan pemangkasan (pruning) dan panen buah.</li><li>Dikelola secara transparan dengan pencatatan stok FIFO per batch.</li></ul>',
    specificationsHtml:
      '<ul><li><strong>Varietas:</strong> DxP SK 5 (Tenera)</li><li><strong>Satuan:</strong> Pokok (Polybag Main Nursery)</li><li><strong>Kelompok Umur Siap Tanam:</strong> 12–18 bulan</li><li><strong>Kerapatan Tanam Anjuran:</strong> 136–143 pokok/hektare</li></ul>',
    careInstructionsHtml:
      '<ol><li>Lakukan penyiraman penuh sehari sebelum bibit diangkut ke areal tanam.</li><li>Tanam pada awal musim penghujan atau saat kelembapan tanah cukup untuk mempercepat adaptasi akar.</li><li>Jaga piringan selebar 1–1,5 meter bebas gulma dan lakukan pemupukan rutin sesuai dosis umur.</li></ol>',
    highlights: [
      'Tajuk Rapi & Vigor Seragam',
      'Pertumbuhan Awal Cepat',
      'Efisien dalam Perawatan Kebun',
    ],
  },
  {
    variety: 'Socfin Lamme',
    sku: 'SAWIT-SOCFIN-LAMME',
    slug: 'bibit-sawit-socfin-lamme',
    name: 'Bibit Sawit DxP Socfin Lamme',
    batchCode: 'BATCH-1-SOCFIN-LAMME',
    qty: 10_000,
    unitCost: DEFAULT_SAWIT_UNIT_COST,
    sellingPrice: DEFAULT_SAWIT_SELLING_PRICE,
    badgeLabel: 'Genetik La Me',
    isFeatured: true,
    shortDescription:
      'Varietas keturunan La Me (Socfindo) yang terkenal tahan cekaman kekeringan, berpelepah kompak, dan produktif di lahan marginal.',
    descriptionHtml:
      '<p><strong>Bibit Kelapa Sawit DxP Socfin Lamme</strong> membawa keunggulan genetik tetua <strong>La Me</strong> yang tersohor akan <strong>toleransi terhadap musim kering, kerapatan tanam optimal, dan produksi tandan tinggi</strong>.</p><ul><li>Sangat cocok untuk wilayah dengan bulan kering lebih panjang maupun lahan bergelombang.</li><li>Pelepah relatif lebih pendek sehingga perawatan dan panen lebih efisien.</li><li>Kualitas bibit terseleksi ketat dengan catatan batch dan umur yang jelas.</li></ul>',
    specificationsHtml:
      '<ul><li><strong>Varietas:</strong> DxP Socfin Lamme (La Me)</li><li><strong>Satuan:</strong> Pokok (Polybag Main Nursery)</li><li><strong>Kelompok Umur Siap Tanam:</strong> 12–18 bulan</li><li><strong>Kerapatan Tanam Anjuran:</strong> 143 pokok/hektare</li><li><strong>Keunggulan Utama:</strong> Toleran cekaman kekeringan &amp; pelepah kompak</li></ul>',
    careInstructionsHtml:
      '<ol><li>Gunakan mulsa tandan kosong atau pelepah kering di sekitar piringan bila ditanam di area rawan kering.</li><li>Siram bibit sebelum pindah tanam dan pastikan leher akar sejajar dengan permukaan tanah.</li><li>Lakukan pemupukan seimbang N, P, K, Mg, dan Boron sesuai fase TBM.</li></ol>',
    highlights: [
      'Toleran Cekaman Kekeringan',
      'Pelepah Kompak & Efisien',
      'Produksi Tandan Tinggi & Stabil',
    ],
  },
  {
    variety: 'PPKS 239',
    sku: 'SAWIT-PPKS-239',
    slug: 'bibit-sawit-ppks-239',
    name: 'Bibit Sawit DxP PPKS 239',
    batchCode: 'BATCH-1-PPKS-239',
    qty: 5_000,
    unitCost: DEFAULT_SAWIT_UNIT_COST,
    sellingPrice: DEFAULT_SAWIT_SELLING_PRICE,
    badgeLabel: 'CPO & PKO Tinggi',
    isFeatured: false,
    shortDescription:
      'Varietas unggul PPKS 239 dengan potensi produksi minyak sawit (CPO) dan inti sawit (PKO) tinggi untuk hasil panen maksimal.',
    descriptionHtml:
      '<p><strong>Bibit Kelapa Sawit DxP PPKS 239</strong> dikembangkan untuk menghadirkan <strong>potensi produksi TBS tinggi disertai rendemen minyak (CPO) dan inti sawit (PKO) yang seimbang</strong>.</p><ul><li>Tandan buah besar dan padat dengan persentase buah jadi (fruit set) sangat baik.</li><li>Pertumbuhan vegetatif kuat, sangat responsif terhadap pemupukan tepat dosis.</li><li>Siap dikirim langsung ke kebun dengan pendampingan teknis budidaya.</li></ul>',
    specificationsHtml:
      '<ul><li><strong>Varietas:</strong> DxP PPKS 239 (Tenera)</li><li><strong>Satuan:</strong> Pokok (Polybag Main Nursery)</li><li><strong>Kelompok Umur Siap Tanam:</strong> 12–18 bulan</li><li><strong>Kerapatan Tanam Anjuran:</strong> 130–136 pokok/hektare</li><li><strong>Karakter Hasil:</strong> Potensi TBS, CPO, dan PKO tinggi</li></ul>',
    careInstructionsHtml:
      '<ol><li>Berikan pupuk dasar fosfat di lubang tanam untuk merangsang perkembangan akar serabut.</li><li>Hindari menanam terlalu dalam agar titik tumbuh tidak terganggu saat curah hujan tinggi.</li><li>Terapkan jadwal pemupukan TBM secara disiplin untuk mencapai potensi produksi maksimal.</li></ol>',
    highlights: [
      'Potensi CPO & Inti Sawit Tinggi',
      'Tandan Besar & Fruit Set Padat',
      'Responsif Terhadap Pemupukan',
    ],
  },
  {
    variety: 'PPKS Simalungun',
    sku: 'SAWIT-PPKS-SIMALUNGUN',
    slug: 'bibit-sawit-ppks-simalungun',
    name: 'Bibit Sawit DxP PPKS Simalungun',
    batchCode: 'BATCH-1-PPKS-SIMALUNGUN',
    qty: 10_000,
    unitCost: DEFAULT_SAWIT_UNIT_COST,
    sellingPrice: DEFAULT_SAWIT_SELLING_PRICE,
    badgeLabel: 'Cepat Panen',
    isFeatured: false,
    shortDescription:
      'Varietas populer PPKS Simalungun yang terkenal cepat memasuki masa panen dengan bobot tandan seragam dan stabil sepanjang tahun.',
    descriptionHtml:
      '<p><strong>Bibit Kelapa Sawit DxP PPKS Simalungun</strong> merupakan varietas favorit di berbagai sentra perkebunan karena <strong>cepat berbuah (mulai panen sekitar 28–30 bulan setelah tanam)</strong> dengan ukuran tandan kompak dan produktivitas stabil.</p><ul><li>Performa sangat baik di lahan mineral datar, bergelombang, hingga lahan berbukit.</li><li>Distribusi panen merata sepanjang tahun sehingga arus kas kebun lebih terjaga.</li><li>Kualitas bibit terseleksi ketat dengan catatan umur batch transparan.</li></ul>',
    specificationsHtml:
      '<ul><li><strong>Varietas:</strong> DxP PPKS Simalungun (Tenera)</li><li><strong>Satuan:</strong> Pokok (Polybag Main Nursery)</li><li><strong>Kelompok Umur Siap Tanam:</strong> 12–18 bulan</li><li><strong>Kerapatan Tanam Anjuran:</strong> 136–143 pokok/hektare</li><li><strong>Keunggulan Utama:</strong> Cepat masuk TM &amp; distribusi buah merata</li></ul>',
    careInstructionsHtml:
      '<ol><li>Pastikan bibit disiram cukup sebelum keberangkatan dan langsung ditanam maksimal 2 hari setelah tiba di lahan.</li><li>Lakukan kastrasi bunga awal pada masa TBM sesuai anjuran agar pertumbuhan batang semakin kokoh.</li><li>Lakukan pengendalian gulma piringan dan pemupukan rutin setiap 3–4 bulan.</li></ol>',
    highlights: [
      'Cepat Memasuki Masa Panen',
      'Distribusi Tandan Merata',
      'Cocok untuk Kebun Rakyat & Plasma',
    ],
  },
  {
    variety: 'PPKS Yangambi',
    sku: 'SAWIT-PPKS-YANGAMBI',
    slug: 'bibit-sawit-ppks-yangambi',
    name: 'Bibit Sawit DxP PPKS Yangambi',
    batchCode: 'BATCH-1-PPKS-YANGAMBI',
    qty: 15_000,
    unitCost: DEFAULT_SAWIT_UNIT_COST,
    sellingPrice: DEFAULT_SAWIT_SELLING_PRICE,
    badgeLabel: 'Potensi TBS Tinggi',
    isFeatured: true,
    shortDescription:
      'Varietas unggulan PPKS Yangambi dengan potensi produksi tandan buah segar (TBS) sangat tinggi dan ukuran tandan besar.',
    descriptionHtml:
      '<p><strong>Bibit Kelapa Sawit DxP PPKS Yangambi</strong> merupakan varietas klasik berproduktivitas tinggi yang unggul dalam <strong>bobot tandan besar, vigor pertumbuhan cepat, dan potensi tonase TBS per hektare yang sangat baik</strong>.</p><ul><li>Sangat cocok untuk lahan mineral subur dengan curah hujan merata sepanjang tahun.</li><li>Pertumbuhan tajuk cepat sehingga membantu menekan pertumbuhan gulma di gawangan.</li><li>Stok Batch 1 terpantau real-time dengan sistem pencatatan FIFO.</li></ul>',
    specificationsHtml:
      '<ul><li><strong>Varietas:</strong> DxP PPKS Yangambi (Tenera)</li><li><strong>Satuan:</strong> Pokok (Polybag Main Nursery)</li><li><strong>Kelompok Umur Siap Tanam:</strong> 12–18 bulan</li><li><strong>Kerapatan Tanam Anjuran:</strong> 130–136 pokok/hektare</li><li><strong>Keunggulan Utama:</strong> Bobot tandan besar &amp; tonase TBS tinggi</li></ul>',
    careInstructionsHtml:
      '<ol><li>Gunakan jarak tanam standar 9 × 9 × 9 meter segitiga sama sisi untuk ruang tumbuh tajuk yang optimal.</li><li>Berikan pupuk dasar fosfat serta pupuk organik di lubang tanam sebelum penanaman.</li><li>Jaga kecukupan unsur Kalium (K) dan Magnesium (Mg) guna menunjang pengisian tandan besar.</li></ol>',
    highlights: [
      'Potensi Tonase TBS Sangat Tinggi',
      'Bobot Tandan Besar & Padat',
      'Vigor Cepat & Stok Batch 1 Ready',
    ],
  },
];

export interface SawitBatch1SeedOptions {
  readonly inboundDate: string;
  readonly ageMonthsAtReceipt: number;
  readonly supplierType: SupplierType;
  readonly supplierName: string;
}

export interface SawitBatch1SeedResult {
  readonly createdProductsCount: number;
  readonly skippedProductsCount: number;
  readonly createdBatchesCount: number;
  readonly skippedBatchesCount: number;
  readonly totalSeededQty: number;
  readonly inboundNumber: string | null;
}

export function todayWibIso(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function resolveSawitSeedOptions(
  argv: readonly string[] = process.argv.slice(2),
): SawitBatch1SeedOptions {
  const args = new Map<string, string>();
  for (const token of argv) {
    if (!token.startsWith('--')) continue;
    const eqIdx = token.indexOf('=');
    if (eqIdx === -1) continue;
    const key = token.slice(2, eqIdx).trim().toLowerCase();
    const val = token.slice(eqIdx + 1).trim();
    if (key) args.set(key, val);
  }

  const inboundDate = args.get('date') || todayWibIso();
  if (!ISO_DATE_REGEX.test(inboundDate)) {
    throw new Error(`--date tidak valid ("${inboundDate}"). Gunakan format YYYY-MM-DD.`);
  }

  const rawAge = args.get('age');
  const ageMonthsAtReceipt =
    rawAge !== undefined && rawAge !== '' ? Number(rawAge) : DEFAULT_SAWIT_AGE_MONTHS_AT_RECEIPT;
  if (!Number.isInteger(ageMonthsAtReceipt) || ageMonthsAtReceipt < 0 || ageMonthsAtReceipt > 60) {
    throw new Error(`--age tidak valid ("${String(rawAge)}"). Gunakan bilangan bulat 0–60.`);
  }

  const rawSupplierType = (args.get('supplier-type') ?? SUPPLIER_TYPE.Internal).toUpperCase();
  if (rawSupplierType !== SUPPLIER_TYPE.Internal && rawSupplierType !== SUPPLIER_TYPE.External) {
    throw new Error(
      `--supplier-type tidak valid ("${rawSupplierType}"). Gunakan INTERNAL atau EXTERNAL.`,
    );
  }

  const supplierName = args.get('supplier-name') || DEFAULT_SAWIT_SUPPLIER_NAME;
  if (supplierName.length < 2 || supplierName.length > 160) {
    throw new Error('--supplier-name harus 2–160 karakter.');
  }

  return {
    inboundDate,
    ageMonthsAtReceipt,
    supplierType: rawSupplierType,
    supplierName,
  };
}

export function buildSawitProductCreateInput(spec: SawitBatch1ProductSpec): CreateProductInput {
  return {
    sku: spec.sku,
    slug: spec.slug,
    name: spec.name,
    productType: PRODUCT_TYPE.BibitSawit,
    baseUnit: 'Pokok',
    maxAgeMonths: DEFAULT_SAWIT_MAX_AGE_MONTHS,
    initialStock: 0,
    minStock: DEFAULT_SAWIT_MIN_STOCK,
    purchasePrice: spec.unitCost,
    sellingPrice: spec.sellingPrice,
    compareAtPrice: null,
    badgeLabel: spec.badgeLabel,
    shortDescription: spec.shortDescription,
    descriptionHtml: spec.descriptionHtml,
    specificationsHtml: spec.specificationsHtml,
    careInstructionsHtml: spec.careInstructionsHtml,
    highlights: [...spec.highlights],
    videoUrl: null,
    imageUrl: null,
    secondaryImageUrl: null,
    showOnWeb: true,
    isFeatured: spec.isFeatured,
    hasMentoringBenefit: true,
    mentoringDurationMonths: DEFAULT_SAWIT_MENTORING_MONTHS,
    mentoringMinQty: DEFAULT_SAWIT_MENTORING_MIN_QTY,
  };
}

export async function runSawitBatch1Seed(
  overrideOptions?: Partial<SawitBatch1SeedOptions>,
): Promise<SawitBatch1SeedResult> {
  const env = getServerEnv();
  const baseOptions = resolveSawitSeedOptions();
  const options: SawitBatch1SeedOptions = {
    inboundDate: overrideOptions?.inboundDate ?? baseOptions.inboundDate,
    ageMonthsAtReceipt: overrideOptions?.ageMonthsAtReceipt ?? baseOptions.ageMonthsAtReceipt,
    supplierType: overrideOptions?.supplierType ?? baseOptions.supplierType,
    supplierName: overrideOptions?.supplierName ?? baseOptions.supplierName,
  };

  const { db, sql } = createDbClient(env.DATABASE_URL);

  try {
    // Cari user aktif superadmin pertama (fallback ke user aktif mana saja) — aman di VPS walau email diubah
    const [superUser] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(and(eq(users.role, USER_ROLE.Superadmin), eq(users.isActive, true)))
      .orderBy(asc(users.createdAt))
      .limit(1);

    const [fallbackUser] = superUser
      ? [superUser]
      : await db
          .select({ id: users.id, email: users.email })
          .from(users)
          .where(eq(users.isActive, true))
          .orderBy(asc(users.createdAt))
          .limit(1);

    if (!fallbackUser) {
      throw new Error(
        'Belum ada akun pengguna aktif di database. Jalankan db:seed terlebih dahulu sebelum seed-sawit-batch1.',
      );
    }

    const productSvc = createProductService(db);
    const inboundSvc = createInboundService(db);

    let createdProductsCount = 0;
    let skippedProductsCount = 0;
    let skippedBatchesCount = 0;

    const pendingInboundItems: {
      readonly productId: string;
      readonly qty: number;
      readonly unitCost: number;
      readonly sellingPrice: number;
      readonly batchCode: string;
      readonly ageMonthsAtReceipt: number;
      readonly notes: string;
    }[] = [];

    logger.info(
      {
        actorEmail: fallbackUser.email,
        varieties: SAWIT_BATCH_1_CATALOG.length,
        inboundDate: options.inboundDate,
        ageMonthsAtReceipt: options.ageMonthsAtReceipt,
        supplierType: options.supplierType,
        supplierName: options.supplierName,
      },
      'Starting idempotent Sawit Batch 1 seed',
    );

    for (const spec of SAWIT_BATCH_1_CATALOG) {
      const [existingProduct] = await db
        .select({
          id: products.id,
          sku: products.sku,
          name: products.name,
          isActive: products.isActive,
        })
        .from(products)
        .where(or(eq(products.sku, spec.sku), eq(products.slug, spec.slug)))
        .limit(1);

      let productId: string;
      if (existingProduct) {
        productId = existingProduct.id;
        skippedProductsCount += 1;
        if (!existingProduct.isActive) {
          logger.warn(
            { sku: existingProduct.sku, name: existingProduct.name },
            'Produk sudah ada tetapi nonaktif — dilewati agar tidak mengganggu arsip admin',
          );
          skippedBatchesCount += 1;
          continue;
        }
      } else {
        const created = await productSvc.createProduct(
          buildSawitProductCreateInput(spec),
          fallbackUser.id,
        );
        productId = created.id;
        createdProductsCount += 1;
      }

      const [existingBatch] = await db
        .select({ id: productBatches.id })
        .from(productBatches)
        .where(
          and(
            eq(productBatches.productId, productId),
            eq(productBatches.batchCode, spec.batchCode),
          ),
        )
        .limit(1);

      if (existingBatch) {
        skippedBatchesCount += 1;
      } else {
        pendingInboundItems.push({
          productId,
          qty: spec.qty,
          unitCost: spec.unitCost,
          sellingPrice: spec.sellingPrice,
          batchCode: spec.batchCode,
          ageMonthsAtReceipt: options.ageMonthsAtReceipt,
          notes: `Stok awal Batch 1 varietas ${spec.variety} (${spec.qty.toLocaleString('id-ID')} Pokok)`,
        });
      }
    }

    let inboundNumber: string | null = null;
    let totalSeededQty = 0;

    if (pendingInboundItems.length > 0) {
      const createdInbound = await inboundSvc.createStockInbound(
        {
          supplierType: options.supplierType,
          supplierName: options.supplierName,
          inboundDate: options.inboundDate,
          notes: `Pencatatan stok awal Bibit Sawit Batch 1 (${String(pendingInboundItems.length)} varietas)`,
          items: pendingInboundItems,
        },
        fallbackUser.id,
      );
      inboundNumber = createdInbound.inbound.inboundNumber;
      totalSeededQty = pendingInboundItems.reduce((sum, item) => sum + item.qty, 0);
    }

    const result: SawitBatch1SeedResult = {
      createdProductsCount,
      skippedProductsCount,
      createdBatchesCount: pendingInboundItems.length,
      skippedBatchesCount,
      totalSeededQty,
      inboundNumber,
    };

    logger.info(result, 'Sawit Batch 1 seed completed cleanly');
    return result;
  } finally {
    await sql.end();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  runSawitBatch1Seed().catch((err: unknown) => {
    logger.fatal({ err }, 'Sawit Batch 1 seed failed');
    process.exitCode = 1;
  });
}
