import { randomBytes, scrypt } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { USER_ROLE } from '@repo/contracts';
import { createLogger } from '@repo/logger';
import { eq } from 'drizzle-orm';
import { createDbClient } from './client.js';
import {
  appSettings,
  cmsItems,
  cmsMenus,
  cmsPages,
  cmsProductReviews,
  cmsSettings,
  documentSequences,
  products,
  rolePermissions,
  users,
} from './schema/index.js';
import { DEFAULT_DOCUMENT_SEQUENCES, DEFAULT_ROLE_PERMISSIONS } from './seed-data.js';

const logger = createLogger({ service: 'db-seed' });

function hashSeedPassword(plainPassword: string): Promise<string> {
  return new Promise((resolvePromise, rejectPromise) => {
    const salt = randomBytes(16);
    scrypt(plainPassword, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) {
        rejectPromise(err);
        return;
      }
      resolvePromise(
        `$scrypt$N=16384,r=8,p=1$${salt.toString('base64')}$${derivedKey.toString('base64')}`,
      );
    });
  });
}

export async function runSeed(): Promise<void> {
  const { db, sql } = createDbClient();

  try {
    logger.info('Starting idempotent database seed for pos-tanstack');

    await db.transaction(async (tx) => {
      // 1. Seed Document Sequences
      for (const seq of DEFAULT_DOCUMENT_SEQUENCES) {
        await tx
          .insert(documentSequences)
          .values({
            code: seq.code,
            prefix: seq.prefix,
            lastNumber: 0,
          })
          .onConflictDoNothing({ target: documentSequences.code });
      }

      // 2. Seed Default Role Permissions (hanya jika role belum memiliki konfigurasi di DB)
      for (const role of [USER_ROLE.Superadmin, USER_ROLE.Pimpinan, USER_ROLE.Kasir]) {
        const existingPerms = await tx
          .select({ id: rolePermissions.id })
          .from(rolePermissions)
          .where(eq(rolePermissions.role, role))
          .limit(1);

        if (existingPerms.length === 0) {
          const perms = DEFAULT_ROLE_PERMISSIONS[role];
          if (perms.length > 0) {
            await tx
              .insert(rolePermissions)
              .values(perms.map((permission) => ({ role, permission })))
              .onConflictDoNothing();
          }
        }
      }

      // 3. Seed Default Users (Superadmin, Pimpinan, Kasir)
      const [superHash, pimpinanHash, kasirHash] = await Promise.all([
        hashSeedPassword('Super123!'),
        hashSeedPassword('Pimpinan123!'),
        hashSeedPassword('Kasir123!'),
      ]);

      await tx
        .insert(users)
        .values([
          {
            name: 'Superadmin Sistem',
            email: 'superadmin@pos-sawit.test',
            phone: '628110000001',
            passwordHash: superHash,
            role: USER_ROLE.Superadmin,
            isActive: true,
          },
          {
            name: 'Pimpinan Unit Bisnis',
            email: 'pimpinan@pos-sawit.test',
            phone: '628110000002',
            passwordHash: pimpinanHash,
            role: USER_ROLE.Pimpinan,
            isActive: true,
          },
          {
            name: 'Kasir Utama',
            email: 'kasir@pos-sawit.test',
            phone: '628110000003',
            passwordHash: kasirHash,
            role: USER_ROLE.Kasir,
            isActive: true,
          },
        ])
        .onConflictDoNothing({ target: users.email });

      // 4. Seed App & CMS Settings
      await tx
        .insert(appSettings)
        .values({
          id: 'default',
          storeName: 'Unit Bisnis Bibit Sawit & Pupuk',
          storeTagline: 'Bibit Sawit Unggul Bersertifikat & Pupuk Berkualitas',
          storeAddress: 'Jl. Poros Perkebunan No. 1, Kalimantan',
          storePhone: '628110000001',
          storeWhatsapp: '628110000001',
          receiptHeader: 'Terima kasih telah berbelanja di Unit Bisnis Bibit Sawit & Pupuk.',
          receiptFooter: 'Bibit yang sudah diterima harap segera ditanam sesuai anjuran.',
        })
        .onConflictDoNothing({ target: appSettings.id });

      await tx
        .insert(cmsSettings)
        .values({
          id: 'default',
          siteName: 'Unit Bisnis Bibit Sawit & Pupuk',
          tagline: 'Bibit Sawit Unggul Bersertifikat & Pupuk Berkualitas',
          whatsappAdmin: '628110000001',
          email: 'admin@pos-sawit.test',
          storeAddress: 'Jl. Poros Perkebunan No. 1, Kalimantan',
          openingHours: 'Senin - Sabtu, 08:00 - 17:00 WIB',
          copyrightText: `© ${String(new Date().getFullYear())} Unit Bisnis Bibit Sawit & Pupuk. Semua hak dilindungi.`,
          heroBadge: 'Bibit Sawit Terukur Umur & Pupuk Resmi',
          heroTitle: 'Bibit Sawit Unggul & Pupuk Asli Langsung dari Unit Pembibitan',
          heroSubtitle:
            'Tersedia berbagai kelompok umur bibit sawit siap tanam dan stok pupuk resmi dengan harga transparan serta layanan pendampingan ahli.',
          heroOverlayOpacity: 78,
          heroFloatingText: 'Stok Real-Time Terukur Batch & Siap Kirim ke Kebun',
          aboutBadge: 'Tentang Kami',
          aboutTitle: 'Unit Pembibitan & Sarana Kebun Terpercaya',
          aboutDescription:
            'Menyediakan bibit sawit bersertifikat dengan catatan umur tanam akurat dan pupuk resmi berkualitas, didukung layanan pendampingan teknis budidaya.',
          advantagesBadge: 'Keunggulan Produk Kami',
          advantagesTitle: 'Mengapa Memilih Produk Kami?',
          advantagesSubtitle:
            'Setiap batch bibit dan pupuk dikelola transparan mulai dari asal sumber hingga pengiriman ke lokasi kebun.',
          featuredBadge: 'Katalog Pilihan',
          featuredTitle: 'Produk Unggulan Unit Bisnis',
          testimonialsBadge: 'Testimoni',
          testimonialsTitle: 'Apa Kata Mitra & Petani?',
          testimonialsSubtitle:
            'Pengalaman nyata petani dan kelompok tani yang bermitra bersama unit bisnis kami.',
          faqBadge: 'Pertanyaan Umum',
          faqTitle: 'Pertanyaan yang Sering Diajukan',
          faqSubtitle:
            'Temukan jawaban cepat seputar pemesanan WhatsApp, stok batch FIFO, pengiriman, hingga program pendampingan ahli.',
          catalogBannerTitle: 'Katalog Bibit Sawit & Pupuk Resmi',
          catalogBannerSubtitle:
            'Cek ketersediaan stok live dan kirim rincian pesanan Anda langsung ke WhatsApp Admin.',
          catalogBannerOverlayOpacity: 78,
          bottomCtaTitle: 'Siap Mengoptimalkan Produktivitas Kebun Anda?',
          bottomCtaSubtitle:
            'Konsultasikan kebutuhan jumlah pokok bibit, dosis pupuk, dan program pendampingan ahli bersama tim kami.',
          bottomCtaButtonLabel: 'Hubungi via WhatsApp',
          highlightsJson: [
            {
              title: 'Bibit Bersertifikat & Terukur Umurnya',
              description: 'Setiap kelompok bibit tercatat umur tanamnya secara real-time.',
            },
            {
              title: 'Pupuk Resmi & Harga Transparan',
              description: 'Stok pupuk terjamin keasliannya dan langsung siap diambil.',
            },
            {
              title: 'Pesan Cepat via WhatsApp',
              description: 'Konsultasi kebutuhan kebun dan stok langsung dengan admin toko.',
            },
          ],
          socialLinksJson: {},
        })
        .onConflictDoNothing({ target: cmsSettings.id });

      const [existingCmsRow] = await tx
        .select()
        .from(cmsSettings)
        .where(eq(cmsSettings.id, 'default'))
        .limit(1);

      if (existingCmsRow && !existingCmsRow.heroBadge) {
        await tx
          .update(cmsSettings)
          .set({
            siteName: existingCmsRow.siteName || 'Unit Bisnis Bibit Sawit & Pupuk',
            tagline:
              existingCmsRow.tagline ?? 'Bibit Sawit Unggul Bersertifikat & Pupuk Berkualitas',
            email: existingCmsRow.email ?? 'admin@pos-sawit.test',
            copyrightText:
              existingCmsRow.copyrightText ??
              `© ${String(new Date().getFullYear())} Unit Bisnis Bibit Sawit & Pupuk. Semua hak dilindungi.`,
            heroBadge: 'Bibit Sawit Terukur Umur & Pupuk Resmi',
            heroFloatingText:
              existingCmsRow.heroFloatingText ??
              'Stok Real-Time Terukur Batch & Siap Kirim ke Kebun',
            aboutBadge: existingCmsRow.aboutBadge ?? 'Tentang Kami',
            aboutTitle: existingCmsRow.aboutTitle ?? 'Unit Pembibitan & Sarana Kebun Terpercaya',
            aboutDescription:
              existingCmsRow.aboutDescription ??
              'Menyediakan bibit sawit bersertifikat dengan catatan umur tanam akurat dan pupuk resmi berkualitas, didukung layanan pendampingan teknis budidaya.',
            advantagesBadge: existingCmsRow.advantagesBadge ?? 'Keunggulan Produk Kami',
            advantagesTitle: existingCmsRow.advantagesTitle ?? 'Mengapa Memilih Produk Kami?',
            advantagesSubtitle:
              existingCmsRow.advantagesSubtitle ??
              'Setiap batch bibit dan pupuk dikelola transparan mulai dari asal sumber hingga pengiriman ke lokasi kebun.',
            featuredBadge: existingCmsRow.featuredBadge ?? 'Katalog Pilihan',
            featuredTitle: existingCmsRow.featuredTitle ?? 'Produk Unggulan Unit Bisnis',
            testimonialsBadge: existingCmsRow.testimonialsBadge ?? 'Testimoni',
            testimonialsTitle: existingCmsRow.testimonialsTitle ?? 'Apa Kata Mitra & Petani?',
            testimonialsSubtitle:
              existingCmsRow.testimonialsSubtitle ??
              'Pengalaman nyata petani dan kelompok tani yang bermitra bersama unit bisnis kami.',
            faqBadge: existingCmsRow.faqBadge ?? 'Pertanyaan Umum',
            faqTitle: existingCmsRow.faqTitle ?? 'Pertanyaan yang Sering Diajukan',
            faqSubtitle:
              existingCmsRow.faqSubtitle ??
              'Temukan jawaban cepat seputar pemesanan WhatsApp, stok batch FIFO, pengiriman, hingga program pendampingan ahli.',
            catalogBannerTitle:
              existingCmsRow.catalogBannerTitle ?? 'Katalog Bibit Sawit & Pupuk Resmi',
            catalogBannerSubtitle:
              existingCmsRow.catalogBannerSubtitle ??
              'Cek ketersediaan stok live dan kirim rincian pesanan Anda langsung ke WhatsApp Admin.',
            bottomCtaTitle:
              existingCmsRow.bottomCtaTitle ?? 'Siap Mengoptimalkan Produktivitas Kebun Anda?',
            bottomCtaSubtitle:
              existingCmsRow.bottomCtaSubtitle ??
              'Konsultasikan kebutuhan jumlah pokok bibit, dosis pupuk, dan program pendampingan ahli bersama tim kami.',
            bottomCtaButtonLabel: existingCmsRow.bottomCtaButtonLabel ?? 'Hubungi via WhatsApp',
          })
          .where(eq(cmsSettings.id, 'default'));
      }

      const existingItems = await tx.select({ itemType: cmsItems.itemType }).from(cmsItems);
      const existingTypes = new Set(existingItems.map((i) => i.itemType));

      if (!existingTypes.has('PILLAR')) {
        await tx.insert(cmsItems).values([
          {
            itemType: 'PILLAR',
            title: 'Bibit Bersertifikat',
            subtitle: 'Asal kecambah unggul terjamin',
            content: 'Bibit Sawit DxP PPKS unggul dengan dokumen asal-usul jelas.',
            icon: 'Sprout',
            sortOrder: 1,
            isActive: true,
          },
          {
            itemType: 'PILLAR',
            title: 'Umur Tanam Terukur',
            subtitle: 'Pelacakan batch umur real-time',
            content: 'Setiap blok batch mencatat umur bulan tanam secara akurat.',
            icon: 'Clock',
            sortOrder: 2,
            isActive: true,
          },
          {
            itemType: 'PILLAR',
            title: 'Stok FIFO Akurat',
            subtitle: 'Kualitas pupuk & bibit selalu segar',
            content: 'Sistem batch FIFO memastikan perputaran stok terjaga.',
            icon: 'ShieldCheck',
            sortOrder: 3,
            isActive: true,
          },
          {
            itemType: 'PILLAR',
            title: 'Pendampingan Ahli',
            subtitle: 'Gratis konsultasi budidaya',
            content: 'Program pendampingan berkala untuk pembelian memenuhi syarat.',
            icon: 'Award',
            sortOrder: 4,
            isActive: true,
          },
          {
            itemType: 'PILLAR',
            title: 'Pesan via WhatsApp',
            subtitle: 'Respon cepat & kirim ke kebun',
            content: 'Order langsung ke WhatsApp Admin dengan estimasi harga jelas.',
            icon: 'Truck',
            sortOrder: 5,
            isActive: true,
          },
        ]);
      }

      if (!existingTypes.has('ADVANTAGE')) {
        await tx.insert(cmsItems).values([
          {
            itemType: 'ADVANTAGE',
            title: 'Kelompok Umur Bibit Siap Tanam',
            subtitle: 'Tersedia pilihan umur 12–18 bulan dengan pemantauan over-age ketat.',
            content: 'Bibit diseleksi ketat sebelum keluar dari areal pembibitan.',
            icon: 'Sprout',
            sortOrder: 1,
            isActive: true,
          },
          {
            itemType: 'ADVANTAGE',
            title: 'Pupuk Resmi & Harga Jelas per Batch',
            subtitle: 'Kejelasan sumber pemasok internal maupun external dengan stok live.',
            content: 'Harga dan ketersediaan tersinkron langsung dengan gudang.',
            icon: 'ShieldCheck',
            sortOrder: 2,
            isActive: true,
          },
          {
            itemType: 'ADVANTAGE',
            title: 'Benefit Pendampingan Agronomi',
            subtitle: 'Pembelian paket tertentu otomatis tercatat dalam jadwal pendampingan.',
            content: 'Tim kami memantau perkembangan tanaman kebun mitra.',
            icon: 'Award',
            sortOrder: 3,
            isActive: true,
          },
          {
            itemType: 'ADVANTAGE',
            title: 'Pengambilan atau Pengiriman Terjadwal',
            subtitle: 'Fleksibel ambil langsung di lokasi pembibitan atau antar ke lahan.',
            content: 'Koordinasi pengantaran langsung via WhatsApp Admin.',
            icon: 'Truck',
            sortOrder: 4,
            isActive: true,
          },
        ]);
      }

      if (!existingTypes.has('FAQ')) {
        await tx.insert(cmsItems).values([
          {
            itemType: 'FAQ',
            title: 'Bagaimana cara memesan bibit sawit atau pupuk?',
            content:
              'Pilih produk di katalog, masukkan ke keranjang WhatsApp, lalu klik tombol Pesan via WhatsApp Admin untuk konfirmasi stok dan jadwal pengiriman.',
            sortOrder: 1,
            isActive: true,
          },
          {
            itemType: 'FAQ',
            title: 'Apakah stok di etalase selalu akurat?',
            content:
              'Ya, seluruh data stok produk disinkronkan langsung dengan catatan barang masuk, opname stok, dan kasir toko secara real-time.',
            sortOrder: 2,
            isActive: true,
          },
          {
            itemType: 'FAQ',
            title: 'Bagaimana cara mendapatkan layanan Pendampingan Ahli?',
            content:
              'Produk bertanda Pendampingan Ahli otomatis memberikan hak pendampingan teknis apabila jumlah pembelian memenuhi kuota minimal yang tertera pada produk.',
            sortOrder: 3,
            isActive: true,
          },
          {
            itemType: 'FAQ',
            title: 'Apakah tersedia layanan antar langsung ke kebun?',
            content:
              'Ya, tersedia opsi ambil langsung di lokasi pembibitan maupun pengiriman armada ke kebun dengan jadwal yang dikonfirmasi melalui WhatsApp Admin.',
            sortOrder: 4,
            isActive: true,
          },
          {
            itemType: 'FAQ',
            title: 'Apakah bisa memilih kelompok umur bibit sawit?',
            content:
              'Bisa. Pada halaman detail produk bibit sawit, tersedia informasi kelompok umur batch aktif yang bisa dikonsultasikan saat pemesanan.',
            sortOrder: 5,
            isActive: true,
          },
        ]);
      }

      const existingMenus = await tx.select({ id: cmsMenus.id }).from(cmsMenus).limit(1);
      if (existingMenus.length === 0) {
        await tx.insert(cmsMenus).values([
          { location: 'HEADER', label: 'Beranda', targetUrl: '/', sortOrder: 1, isActive: true },
          {
            location: 'HEADER',
            label: 'Keunggulan',
            targetUrl: '/#keunggulan',
            sortOrder: 2,
            isActive: true,
          },
          {
            location: 'HEADER',
            label: 'Testimoni',
            targetUrl: '/#testimoni',
            sortOrder: 3,
            isActive: true,
          },
          { location: 'HEADER', label: 'FAQ', targetUrl: '/#faq', sortOrder: 4, isActive: true },
          {
            location: 'HEADER',
            label: 'Katalog Produk',
            targetUrl: '/produk',
            sortOrder: 5,
            isActive: true,
          },
          {
            location: 'FOOTER_MENU',
            label: 'Beranda',
            targetUrl: '/',
            sortOrder: 1,
            isActive: true,
          },
          {
            location: 'FOOTER_MENU',
            label: 'Katalog Produk',
            targetUrl: '/produk',
            sortOrder: 2,
            isActive: true,
          },
          {
            location: 'FOOTER_MENU',
            label: 'Tentang Kami',
            targetUrl: '/#tentang-kami',
            sortOrder: 3,
            isActive: true,
          },
        ]);
      }

      const existingPages = await tx.select({ id: cmsPages.id }).from(cmsPages).limit(1);
      if (existingPages.length === 0) {
        await tx.insert(cmsPages).values([
          {
            slug: 'profil-unit-bisnis',
            title: 'Profil Unit Pembibitan',
            content:
              '<p>Unit Bisnis Bibit Sawit &amp; Pupuk mengelola pembibitan sawit unggul bersertifikat dengan pemantauan kelompok umur dan tata kelola gudang pupuk berbasis FIFO.</p><p>Kami melayani petani mandiri, kelompok tani, dan mitra koperasi dengan konsultasi teknis lapangan.</p>',
            menuGroup: 'FOOTER_INFO',
            sortOrder: 1,
            isPublished: true,
          },
          {
            slug: 'cara-pemesanan',
            title: 'Panduan Pemesanan & Pengiriman',
            content:
              '<p>1. Pilih produk bibit sawit atau pupuk pada halaman Katalog Produk.</p><p>2. Tambahkan ke Keranjang WhatsApp dan lengkapi nama, nomor WhatsApp, serta pilihan pengambilan atau pengiriman ke kebun.</p><p>3. Admin kami akan mengonfirmasi ketersediaan batch dan jadwal armada pengiriman.</p>',
            menuGroup: 'FOOTER_INFO',
            sortOrder: 2,
            isPublished: true,
          },
        ]);
      }

      // 5. Enrich existing demo products with rich description, specifications, care instructions & initial approved reviews (idempotent)
      const existingProducts = await tx.select().from(products);
      for (const prod of existingProducts) {
        if (!prod.descriptionHtml && !prod.specificationsHtml) {
          const isSawit = prod.productType === 'BIBIT_SAWIT';
          await tx
            .update(products)
            .set({
              badgeLabel: prod.badgeLabel ?? (isSawit ? 'Bibit Unggul' : 'Best Seller'),
              shortDescription:
                prod.shortDescription ??
                (isSawit
                  ? 'Bibit sawit unggul bersertifikat dengan catatan kelompok umur akurat dan vigor seragam.'
                  : 'Pupuk perkebunan resmi berkualitas tinggi dengan stok FIFO terjaga untuk produktivitas optimal.'),
              descriptionHtml: isSawit
                ? '<p>Bibit kelapa sawit pilihan yang diseleksi sejak tahap <strong>pre-nursery</strong> hingga <strong>main-nursery</strong> untuk menjamin pertumbuhan seragam dan potensi produksi TBS tinggi.</p><ul><li>Asal kecambah bersertifikat resmi.</li><li>Pemantauan kesehatan daun, batang, dan akar secara berkala.</li><li>Dilengkapi catatan batch dan tanggal tanam transparan.</li></ul>'
                : '<p>Pupuk majemuk perkebunan resmi yang diformulasikan untuk mendukung pertumbuhan vegetatif dan generatif tanaman kelapa sawit maupun komoditas perkebunan lainnya.</p><ul><li>Formula unsur hara seimbang dan mudah larut.</li><li>Penyimpanan gudang terkendali dengan sistem FIFO.</li><li>Cocok untuk pemupukan rutin kebun rakyat maupun plasma.</li></ul>',
              specificationsHtml: isSawit
                ? '<ul><li><strong>Tipe:</strong> Bibit Kelapa Sawit Main Nursery</li><li><strong>Kelompok Umur Siap Tanam:</strong> 12–18 bulan</li><li><strong>Polybag:</strong> Ukuran standar 40 × 50 cm tebal</li><li><strong>Sertifikasi:</strong> Dokumen asal-usul benih terverifikasi</li></ul>'
                : '<ul><li><strong>Bentuk:</strong> Granul seragam tidak mudah menggumpal</li><li><strong>Satuan Kemasan:</strong> ' +
                  prod.baseUnit +
                  ' resmi bersegel</li><li><strong>Sistem Stok:</strong> Pelacakan per batch &amp; pemasok</li></ul>',
              careInstructionsHtml: isSawit
                ? '<ol><li>Siram bibit secara merata sebelum proses pemuatan dan segera setelah tiba di lokasi kebun.</li><li>Lakukan penanaman pada lubang tanam yang sudah diberi pupuk dasar sesuai rekomendasi agronomi.</li><li>Jaga piringan tetap bersih dari gulma dan lakukan pemupukan rutin pada bulan pertama.</li></ol>'
                : '<ol><li>Taburkan pupuk secara melingkar di piringan tanaman sesuai dosis umur tanaman.</li><li>Aplikasikan saat tanah dalam kondisi lembap (awal atau akhir musim hujan).</li><li>Simpan sisa pupuk di ruang kering, beralas palet, dan terhindar dari paparan matahari langsung.</li></ol>',
              highlightsJson: isSawit
                ? [
                    'Kecambah Bersertifikat Resmi',
                    'Catatan Umur Batch Akurat',
                    'Vigor Seragam Siap Tanam',
                  ]
                : ['Stok Segar FIFO Gudang', 'Unsur Hara Seimbang', 'Siap Kirim ke Lokasi Kebun'],
            })
            .where(eq(products.id, prod.id));
        }
      }

      const existingReviews = await tx
        .select({ id: cmsProductReviews.id })
        .from(cmsProductReviews)
        .limit(1);
      if (existingReviews.length === 0 && existingProducts.length > 0) {
        const firstProd = existingProducts[0];
        const secondProd = existingProducts[1] ?? existingProducts[0];
        if (firstProd) {
          await tx.insert(cmsProductReviews).values([
            {
              productId: firstProd.id,
              saleId: null,
              reviewerName: 'Hendra Wijaya',
              displayNameMode: 'INITIAL',
              rating: 5,
              comment:
                'Kualitas sangat bagus, kondisi rapi saat tiba di kebun dan catatan batch-nya sangat jelas.',
              isVerifiedBuyer: true,
              status: 'APPROVED',
            },
            ...(secondProd
              ? [
                  {
                    productId: secondProd.id,
                    saleId: null,
                    reviewerName: 'Siti Rahma',
                    displayNameMode: 'FULL',
                    rating: 5,
                    comment:
                      'Pelayanan cepat, stok selalu sesuai dengan informasi di etalase dan sangat membantu kebutuhan kebun kami.',
                    isVerifiedBuyer: true,
                    status: 'APPROVED',
                  },
                ]
              : []),
          ]);
        }
      }
    });

    logger.info('Database seed completed successfully');
  } finally {
    await sql.end();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  runSeed().catch((err: unknown) => {
    logger.fatal({ err }, 'Seed failed');
    process.exitCode = 1;
  });
}
