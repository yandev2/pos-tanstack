import {
  CMS_ITEM_TYPE,
  ERROR_CODE,
  MAX_HOME_FEATURED_REVIEWS,
  PRODUCT_TYPE,
  REVIEW_COMMENT_MIN_LENGTH,
  REVIEW_DISPLAY_MODE,
  REVIEW_STATUS,
  REVIEW_TOKEN_STATUS,
  SALE_STATUS,
  STOCK_BADGE_STATUS,
  type AdminReviewListQuery,
  type CreateAdminProductReviewInput,
  type CreateCmsItemInput,
  type CreateCmsMenuInput,
  type CreateCmsPageInput,
  type ModerateProductReviewInput,
  type PublicProductListQuery,
  type SetReviewHomeFeaturedInput,
  type StockBadgeStatus,
  type SubmitTokenReviewsInput,
  type UpdateCmsItemInput,
  type UpdateCmsMenuInput,
  type UpdateCmsPageInput,
  type UpdateCmsSettingsInput,
} from '@repo/contracts';
import {
  appSettings,
  cmsItems,
  cmsMenus,
  cmsPages,
  cmsProductReviews,
  cmsSettings,
  productBatches,
  products,
  reviewTokens,
  saleItems,
  sales,
  users,
  type DbClient,
} from '@repo/db';
import { and, asc, desc, eq, gt, ilike, inArray, lt, ne, or, sql } from 'drizzle-orm';
import type { AppCacheContract } from '../cache/cache-service.js';
import { DomainError } from '../common/errors.js';
import type { MediaCleanupObserver } from '../common/media-cleanup-observer.js';
import {
  formatDisplayReviewerName,
  normalizeHighlights,
  sanitizePlainComment,
  sanitizeRichHtml,
} from '../common/sanitize-html.js';
import { calculateAgeMonths } from '../inventory/batch-engine.js';

export interface PublicProductReviewItem {
  readonly id: string;
  readonly displayName: string;
  readonly rating: number;
  readonly comment: string;
  readonly isVerifiedBuyer: boolean;
  readonly createdAt: string;
}

export interface PublicHomeTestimonialItem {
  readonly id: string;
  readonly displayName: string;
  readonly rating: number;
  readonly comment: string;
  readonly isVerifiedBuyer: boolean;
  readonly productId: string;
  readonly productName: string;
  readonly productSlug: string;
  readonly createdAt: string;
}

export interface PublicProductCard {
  readonly id: string;
  readonly sku: string;
  readonly slug: string;
  readonly name: string;
  readonly productType: string;
  readonly baseUnit: string;
  readonly sellingPrice: string;
  readonly compareAtPrice: string | null;
  readonly badgeLabel: string | null;
  readonly shortDescription: string | null;
  readonly imageUrl: string | null;
  readonly isFeatured: boolean;
  readonly stockBadge: StockBadgeStatus;
  readonly stockQty: string;
  readonly hasMentoringBenefit: boolean;
  readonly mentoringDurationMonths: number;
  readonly mentoringMinQty: string;
  readonly avgRating: number | null;
  readonly reviewsCount: number;
}

export interface PublicProductDetail extends PublicProductCard {
  readonly descriptionHtml: string | null;
  readonly specificationsHtml: string | null;
  readonly careInstructionsHtml: string | null;
  readonly highlights: readonly string[];
  readonly videoUrl: string | null;
  readonly secondaryImageUrl: string | null;
  readonly images: readonly string[];
  readonly retailUnitName: string | null;
  readonly retailConversionFactor: string | null;
  readonly availableAgeGroups: readonly {
    readonly batchCode: string;
    readonly ageMonths: number;
    readonly availableQty: string;
  }[];
  readonly ratingBreakdown: Readonly<Record<1 | 2 | 3 | 4 | 5, number>>;
  readonly reviews: readonly PublicProductReviewItem[];
  readonly relatedProducts: readonly PublicProductCard[];
}

export interface PublicReviewFormResponse {
  readonly token: string;
  readonly status: string;
  readonly isUsable: boolean;
  readonly expiresAt: string;
  readonly submittedAt: string | null;
  readonly invoiceNumber: string;
  readonly customerName: string;
  readonly isGenericCustomer: boolean;
  readonly saleStatus: string;
  readonly totalProductsCount: number;
  readonly reviewedCount: number;
  readonly remainingProductsCount: number;
  readonly products: readonly {
    readonly productId: string;
    readonly name: string;
    readonly slug: string;
    readonly productType: string;
    readonly imageUrl: string | null;
    readonly unit: string;
    readonly qty: string;
    readonly existingReview: {
      readonly id: string;
      readonly rating: number;
      readonly comment: string;
      readonly status: string;
      readonly createdAt: string;
    } | null;
  }[];
}

export interface SubmitTokenReviewsResult {
  readonly submittedCount: number;
  readonly reviewedCount: number;
  readonly totalProductsCount: number;
  readonly remainingProductsCount: number;
  readonly allCompleted: boolean;
}

export interface AdminProductReviewRow {
  readonly id: string;
  readonly productId: string;
  readonly productName: string;
  readonly productSlug: string;
  readonly saleId: string | null;
  readonly invoiceNumber: string | null;
  readonly reviewerName: string;
  readonly displayName: string;
  readonly displayNameMode: string;
  readonly rating: number;
  readonly comment: string;
  readonly isVerifiedBuyer: boolean;
  readonly status: string;
  readonly showOnHome: boolean;
  readonly moderatorName: string | null;
  readonly moderatedAt: string | null;
  readonly createdAt: string;
}

export interface PublicCmsSettingsView {
  readonly siteName: string;
  readonly tagline: string | null;
  readonly logoUrl: string | null;
  readonly whatsappAdmin: string;
  readonly email: string | null;
  readonly storeAddress: string | null;
  readonly openingHours: string | null;
  readonly copyrightText: string | null;
  readonly heroBadge: string | null;
  readonly heroTitle: string;
  readonly heroSubtitle: string | null;
  readonly heroImageUrl: string | null;
  readonly heroBackgroundImageUrl: string | null;
  readonly heroOverlayOpacity: number;
  readonly heroFloatingText: string | null;
  readonly heroProfileVideoUrl: string | null;
  readonly aboutBadge: string | null;
  readonly aboutTitle: string | null;
  readonly aboutDescription: string | null;
  readonly aboutImageUrl: string | null;
  readonly advantagesBadge: string | null;
  readonly advantagesTitle: string | null;
  readonly advantagesSubtitle: string | null;
  readonly featuredBadge: string | null;
  readonly featuredTitle: string | null;
  readonly testimonialsBadge: string | null;
  readonly testimonialsTitle: string | null;
  readonly testimonialsSubtitle: string | null;
  readonly faqBadge: string | null;
  readonly faqTitle: string | null;
  readonly faqSubtitle: string | null;
  readonly catalogBannerTitle: string | null;
  readonly catalogBannerSubtitle: string | null;
  readonly catalogBannerImageUrl: string | null;
  readonly catalogBannerOverlayOpacity: number;
  readonly sidebarPromoTitle: string | null;
  readonly sidebarPromoSubtitle: string | null;
  readonly sidebarPromoImageUrl: string | null;
  readonly sidebarPromoUrl: string | null;
  readonly bottomCtaTitle: string | null;
  readonly bottomCtaSubtitle: string | null;
  readonly bottomCtaImageUrl: string | null;
  readonly bottomCtaButtonLabel: string | null;
  readonly highlights: readonly { readonly title: string; readonly description: string }[];
  readonly socialLinks: Readonly<Record<string, string>>;
}

export interface PublicLayoutData {
  readonly store: {
    readonly name: string;
    readonly tagline: string | null;
    readonly address: string | null;
    readonly phone: string | null;
    readonly whatsapp: string | null;
  };
  readonly cms: PublicCmsSettingsView;
  readonly menus: readonly (typeof cmsMenus.$inferSelect)[];
  readonly pages: readonly {
    readonly id: string;
    readonly slug: string;
    readonly title: string;
    readonly menuGroup: string;
  }[];
}

export interface PublicStorefrontHome extends PublicLayoutData {
  readonly stats: {
    readonly productsCount: number;
    readonly bibitCount: number;
    readonly pupukCount: number;
    readonly mentoringProductsCount: number;
  };
  readonly pillars: readonly (typeof cmsItems.$inferSelect)[];
  readonly advantages: readonly (typeof cmsItems.$inferSelect)[];
  readonly featuredProducts: readonly PublicProductCard[];
  readonly faqs: readonly (typeof cmsItems.$inferSelect)[];
  readonly testimonials: readonly PublicHomeTestimonialItem[];
}

function computeStockBadge(stockQty: string, minStock: string): StockBadgeStatus {
  const qty = Number(stockQty);
  const min = Number(minStock);
  if (qty <= 0) return STOCK_BADGE_STATUS.OutOfStock;
  if (qty <= min) return STOCK_BADGE_STATUS.LowStock;
  return STOCK_BADGE_STATUS.Available;
}

interface ProductReviewStats {
  readonly avgRating: number | null;
  readonly reviewsCount: number;
}

function toPublicCard(
  row: typeof products.$inferSelect,
  reviewStats?: ProductReviewStats,
  fifoSellingPrice?: string,
): PublicProductCard {
  return {
    id: row.id,
    sku: row.sku,
    slug: row.slug,
    name: row.name,
    productType: row.productType,
    baseUnit: row.baseUnit,
    sellingPrice: fifoSellingPrice ?? row.sellingPrice,
    compareAtPrice: row.compareAtPrice,
    badgeLabel: row.badgeLabel,
    shortDescription: row.shortDescription,
    imageUrl: row.imageUrl,
    isFeatured: row.isFeatured,
    stockBadge: computeStockBadge(row.stockQty, row.minStock),
    stockQty: row.stockQty,
    hasMentoringBenefit: row.hasMentoringBenefit,
    mentoringDurationMonths: row.mentoringDurationMonths,
    mentoringMinQty: row.mentoringMinQty,
    avgRating: reviewStats?.avgRating ?? null,
    reviewsCount: reviewStats?.reviewsCount ?? 0,
  };
}

function buildPublicCmsView(
  storeRow: typeof appSettings.$inferSelect | undefined,
  cmsRow: typeof cmsSettings.$inferSelect | undefined,
): PublicCmsSettingsView {
  const highlightsRaw = Array.isArray(cmsRow?.highlightsJson)
    ? (cmsRow.highlightsJson as { title: string; description: string }[])
    : [];
  const socialsRaw =
    cmsRow?.socialLinksJson && typeof cmsRow.socialLinksJson === 'object'
      ? (cmsRow.socialLinksJson as Record<string, string>)
      : {};

  return {
    siteName: cmsRow?.siteName ?? storeRow?.storeName ?? 'Unit Bisnis Bibit Sawit & Pupuk',
    tagline: cmsRow?.tagline ?? storeRow?.storeTagline ?? null,
    logoUrl: cmsRow?.logoUrl ?? null,
    whatsappAdmin: cmsRow?.whatsappAdmin ?? storeRow?.storeWhatsapp ?? '628110000001',
    email: cmsRow?.email ?? null,
    storeAddress: cmsRow?.storeAddress ?? storeRow?.storeAddress ?? null,
    openingHours: cmsRow?.openingHours ?? null,
    copyrightText: cmsRow?.copyrightText ?? null,
    heroBadge: cmsRow?.heroBadge ?? null,
    heroTitle: cmsRow?.heroTitle ?? 'Bibit Sawit Unggul & Pupuk Asli Langsung dari Unit Pembibitan',
    heroSubtitle: cmsRow?.heroSubtitle ?? null,
    heroImageUrl: cmsRow?.heroImageUrl ?? null,
    heroBackgroundImageUrl: cmsRow?.heroBackgroundImageUrl ?? null,
    heroOverlayOpacity: cmsRow?.heroOverlayOpacity ?? 78,
    heroFloatingText: cmsRow?.heroFloatingText ?? null,
    heroProfileVideoUrl: cmsRow?.heroProfileVideoUrl ?? null,
    aboutBadge: cmsRow?.aboutBadge ?? null,
    aboutTitle: cmsRow?.aboutTitle ?? null,
    aboutDescription: cmsRow?.aboutDescription ?? null,
    aboutImageUrl: cmsRow?.aboutImageUrl ?? null,
    advantagesBadge: cmsRow?.advantagesBadge ?? null,
    advantagesTitle: cmsRow?.advantagesTitle ?? null,
    advantagesSubtitle: cmsRow?.advantagesSubtitle ?? null,
    featuredBadge: cmsRow?.featuredBadge ?? null,
    featuredTitle: cmsRow?.featuredTitle ?? null,
    testimonialsBadge: cmsRow?.testimonialsBadge ?? null,
    testimonialsTitle: cmsRow?.testimonialsTitle ?? null,
    testimonialsSubtitle: cmsRow?.testimonialsSubtitle ?? null,
    faqBadge: cmsRow?.faqBadge ?? null,
    faqTitle: cmsRow?.faqTitle ?? null,
    faqSubtitle: cmsRow?.faqSubtitle ?? null,
    catalogBannerTitle: cmsRow?.catalogBannerTitle ?? null,
    catalogBannerSubtitle: cmsRow?.catalogBannerSubtitle ?? null,
    catalogBannerImageUrl: cmsRow?.catalogBannerImageUrl ?? null,
    catalogBannerOverlayOpacity: cmsRow?.catalogBannerOverlayOpacity ?? 78,
    sidebarPromoTitle: cmsRow?.sidebarPromoTitle ?? null,
    sidebarPromoSubtitle: cmsRow?.sidebarPromoSubtitle ?? null,
    sidebarPromoImageUrl: cmsRow?.sidebarPromoImageUrl ?? null,
    sidebarPromoUrl: cmsRow?.sidebarPromoUrl ?? null,
    bottomCtaTitle: cmsRow?.bottomCtaTitle ?? null,
    bottomCtaSubtitle: cmsRow?.bottomCtaSubtitle ?? null,
    bottomCtaImageUrl: cmsRow?.bottomCtaImageUrl ?? null,
    bottomCtaButtonLabel: cmsRow?.bottomCtaButtonLabel ?? null,
    highlights: highlightsRaw,
    socialLinks: socialsRaw,
  };
}

export interface StorefrontServiceContract {
  getPublicLayout(): Promise<PublicLayoutData>;
  getPublicHome(): Promise<PublicStorefrontHome>;
  listPublicProducts(query: PublicProductListQuery): Promise<readonly PublicProductCard[]>;
  getPublicProductBySlug(slug: string): Promise<PublicProductDetail>;
  getPublicPageBySlug(slug: string): Promise<typeof cmsPages.$inferSelect>;
  getCmsSettings(): Promise<typeof cmsSettings.$inferSelect | null>;
  updateCmsSettings(
    input: UpdateCmsSettingsInput,
    userId: string,
  ): Promise<typeof cmsSettings.$inferSelect>;
  listCmsItems(): Promise<readonly (typeof cmsItems.$inferSelect)[]>;
  createCmsItem(input: CreateCmsItemInput): Promise<typeof cmsItems.$inferSelect>;
  updateCmsItem(id: string, input: UpdateCmsItemInput): Promise<typeof cmsItems.$inferSelect>;
  deleteCmsItem(id: string): Promise<void>;
  listCmsMenus(): Promise<readonly (typeof cmsMenus.$inferSelect)[]>;
  createCmsMenu(input: CreateCmsMenuInput): Promise<typeof cmsMenus.$inferSelect>;
  updateCmsMenu(id: string, input: UpdateCmsMenuInput): Promise<typeof cmsMenus.$inferSelect>;
  deleteCmsMenu(id: string): Promise<void>;
  listCmsPages(): Promise<readonly (typeof cmsPages.$inferSelect)[]>;
  createCmsPage(input: CreateCmsPageInput, userId: string): Promise<typeof cmsPages.$inferSelect>;
  updateCmsPage(
    id: string,
    input: UpdateCmsPageInput,
    userId: string,
  ): Promise<typeof cmsPages.$inferSelect>;
  deleteCmsPage(id: string): Promise<void>;
  getReviewFormByToken(token: string): Promise<PublicReviewFormResponse>;
  submitReviewsByToken(
    token: string,
    input: SubmitTokenReviewsInput,
  ): Promise<SubmitTokenReviewsResult>;
  getPendingReviewsCount(): Promise<number>;
  listAdminReviews(query: AdminReviewListQuery): Promise<readonly AdminProductReviewRow[]>;
  createAdminReview(
    input: CreateAdminProductReviewInput,
    userId: string,
  ): Promise<typeof cmsProductReviews.$inferSelect>;
  moderateReview(
    id: string,
    input: ModerateProductReviewInput,
    userId: string,
  ): Promise<typeof cmsProductReviews.$inferSelect>;
  setReviewHomeFeatured(
    id: string,
    input: SetReviewHomeFeaturedInput,
    userId: string,
  ): Promise<typeof cmsProductReviews.$inferSelect>;
  deleteReview(id: string): Promise<void>;
}

function extractCmsSettingsMediaUrls(
  row: typeof cmsSettings.$inferSelect | undefined | null,
): readonly (string | null | undefined)[] {
  if (!row) return [];
  return [
    row.logoUrl,
    row.heroImageUrl,
    row.heroBackgroundImageUrl,
    row.aboutImageUrl,
    row.catalogBannerImageUrl,
    row.sidebarPromoImageUrl,
    row.bottomCtaImageUrl,
  ];
}

export const PUBLIC_STOREFRONT_CACHE_VERSION_KEY = 'pos:storefront:version';

export function createStorefrontService(
  db: DbClient,
  options?: {
    readonly mediaObserver?: MediaCleanupObserver;
    readonly cache?: AppCacheContract;
    readonly cacheTtlSeconds?: number;
  },
): StorefrontServiceContract {
  const mediaObserver = options?.mediaObserver;
  const cache = options?.cache;
  const cacheTtlSeconds = Math.max(10, options?.cacheTtlSeconds ?? 60);

  async function readCached<T>(
    suffix: string,
    loader: () => Promise<T>,
    ttl = cacheTtlSeconds,
  ): Promise<T> {
    if (!cache) return loader();
    const version = await cache.getVersion(PUBLIC_STOREFRONT_CACHE_VERSION_KEY);
    const key = `pos:storefront:v${String(version)}:${suffix}`;
    const cached = await cache.getJson<T>(key);
    if (cached !== null) return cached;
    const fresh = await loader();
    await cache.setJson(key, fresh, ttl);
    return fresh;
  }

  async function bumpStorefrontCache(): Promise<void> {
    if (cache) {
      await cache.bumpVersion(PUBLIC_STOREFRONT_CACHE_VERSION_KEY);
    }
  }
  async function loadApprovedReviewStats(
    productIds: readonly string[],
  ): Promise<Map<string, ProductReviewStats>> {
    const map = new Map<string, ProductReviewStats>();
    if (productIds.length === 0) return map;

    const rows = await db
      .select({
        productId: cmsProductReviews.productId,
        avgRating: sql<string>`ROUND(AVG(${cmsProductReviews.rating})::numeric, 1)`,
        reviewsCount: sql<number>`COUNT(*)::int`,
      })
      .from(cmsProductReviews)
      .where(
        and(
          inArray(cmsProductReviews.productId, [...productIds]),
          eq(cmsProductReviews.status, REVIEW_STATUS.Approved),
        ),
      )
      .groupBy(cmsProductReviews.productId);

    for (const r of rows) {
      const count = Number(r.reviewsCount ?? 0);
      const avg = r.avgRating !== null && count > 0 ? Number(r.avgRating) : null;
      map.set(r.productId, {
        avgRating: avg,
        reviewsCount: count,
      });
    }
    return map;
  }

  async function loadFifoSellingPrices(
    productIds: readonly string[],
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (productIds.length === 0) return map;

    const rows = await db
      .select({
        productId: productBatches.productId,
        sellingPrice: productBatches.sellingPrice,
      })
      .from(productBatches)
      .where(
        and(
          inArray(productBatches.productId, [...productIds]),
          eq(productBatches.isActive, true),
          gt(productBatches.remainingQty, '0'),
        ),
      )
      .orderBy(asc(productBatches.receivedAt), asc(productBatches.createdAt));

    for (const r of rows) {
      if (!map.has(r.productId)) {
        map.set(r.productId, r.sellingPrice);
      }
    }
    return map;
  }
  async function loadLayoutParts() {
    const [[storeRow], [cmsRow], menuRows, pageRows] = await Promise.all([
      db.select().from(appSettings).where(eq(appSettings.id, 'default')).limit(1),
      db.select().from(cmsSettings).where(eq(cmsSettings.id, 'default')).limit(1),
      db
        .select()
        .from(cmsMenus)
        .where(eq(cmsMenus.isActive, true))
        .orderBy(asc(cmsMenus.sortOrder), asc(cmsMenus.createdAt)),
      db
        .select({
          id: cmsPages.id,
          slug: cmsPages.slug,
          title: cmsPages.title,
          menuGroup: cmsPages.menuGroup,
        })
        .from(cmsPages)
        .where(eq(cmsPages.isPublished, true))
        .orderBy(asc(cmsPages.sortOrder), asc(cmsPages.createdAt)),
    ]);

    const cms = buildPublicCmsView(storeRow, cmsRow);
    return {
      store: {
        name: cms.siteName,
        tagline: cms.tagline,
        address: cms.storeAddress,
        phone: storeRow?.storePhone ?? null,
        whatsapp: cms.whatsappAdmin,
      },
      cms,
      menus: menuRows,
      pages: pageRows,
    };
  }

  return {
    async getPublicLayout() {
      return readCached('layout', () => loadLayoutParts());
    },

    async getPublicHome() {
      return readCached('home', async () => {
        const [layout, featuredRows, activeCmsItems, allActiveProducts, homeReviewRows] =
          await Promise.all([
            loadLayoutParts(),
            db
              .select()
              .from(products)
              .where(
                and(
                  eq(products.isActive, true),
                  eq(products.showOnWeb, true),
                  eq(products.isFeatured, true),
                ),
              )
              .orderBy(desc(products.createdAt))
              .limit(8),
            db
              .select()
              .from(cmsItems)
              .where(eq(cmsItems.isActive, true))
              .orderBy(asc(cmsItems.sortOrder), asc(cmsItems.createdAt)),
            db
              .select({
                id: products.id,
                productType: products.productType,
                hasMentoringBenefit: products.hasMentoringBenefit,
              })
              .from(products)
              .where(and(eq(products.isActive, true), eq(products.showOnWeb, true))),
            db
              .select({
                review: cmsProductReviews,
                productName: products.name,
                productSlug: products.slug,
              })
              .from(cmsProductReviews)
              .innerJoin(products, eq(cmsProductReviews.productId, products.id))
              .where(
                and(
                  eq(cmsProductReviews.showOnHome, true),
                  eq(cmsProductReviews.status, REVIEW_STATUS.Approved),
                  eq(products.isActive, true),
                  eq(products.showOnWeb, true),
                ),
              )
              .orderBy(desc(cmsProductReviews.moderatedAt), desc(cmsProductReviews.createdAt))
              .limit(MAX_HOME_FEATURED_REVIEWS),
          ]);

        const stats = {
          productsCount: allActiveProducts.length,
          bibitCount: allActiveProducts.filter((p) => p.productType === PRODUCT_TYPE.BibitSawit)
            .length,
          pupukCount: allActiveProducts.filter((p) => p.productType === PRODUCT_TYPE.Pupuk).length,
          mentoringProductsCount: allActiveProducts.filter((p) => p.hasMentoringBenefit).length,
        };

        const featuredIds = featuredRows.map((p) => p.id);
        const [featuredStats, featuredPrices] = await Promise.all([
          loadApprovedReviewStats(featuredIds),
          loadFifoSellingPrices(featuredIds),
        ]);

        return {
          ...layout,
          stats,
          pillars: activeCmsItems.filter((i) => i.itemType === CMS_ITEM_TYPE.Pillar),
          advantages: activeCmsItems.filter((i) => i.itemType === CMS_ITEM_TYPE.Advantage),
          featuredProducts: featuredRows.map((row) =>
            toPublicCard(row, featuredStats.get(row.id), featuredPrices.get(row.id)),
          ),
          faqs: activeCmsItems.filter((i) => i.itemType === CMS_ITEM_TYPE.Faq),
          testimonials: homeReviewRows.map((row) => ({
            id: row.review.id,
            displayName: formatDisplayReviewerName(
              row.review.reviewerName,
              row.review.displayNameMode,
            ),
            rating: row.review.rating,
            comment: row.review.comment,
            isVerifiedBuyer: row.review.isVerifiedBuyer,
            productId: row.review.productId,
            productName: row.productName,
            productSlug: row.productSlug,
            createdAt: row.review.createdAt.toISOString(),
          })),
        };
      });
    },

    async listPublicProducts(query) {
      const qKey = encodeURIComponent(query.search?.trim() ?? '');
      const cacheKey = `products:${query.productType ?? 'all'}:${query.sort}:${qKey}`;
      return readCached(
        cacheKey,
        async () => {
          const conditions = [eq(products.isActive, true), eq(products.showOnWeb, true)];
          if (query.productType) {
            conditions.push(eq(products.productType, query.productType));
          }
          const q = query.search?.trim();
          if (q) {
            const nameOrSku = or(ilike(products.name, `%${q}%`), ilike(products.sku, `%${q}%`));
            if (nameOrSku) conditions.push(nameOrSku);
          }

          const rows = await db
            .select()
            .from(products)
            .where(and(...conditions))
            .orderBy(desc(products.createdAt));

          const ids = rows.map((r) => r.id);
          const [statsMap, priceMap] = await Promise.all([
            loadApprovedReviewStats(ids),
            loadFifoSellingPrices(ids),
          ]);

          const cards = rows.map((row) =>
            toPublicCard(row, statsMap.get(row.id), priceMap.get(row.id)),
          );

          if (query.sort === 'price_asc') {
            cards.sort((a, b) => Number(a.sellingPrice) - Number(b.sellingPrice));
          } else if (query.sort === 'price_desc') {
            cards.sort((a, b) => Number(b.sellingPrice) - Number(a.sellingPrice));
          }

          return cards;
        },
        Math.min(30, cacheTtlSeconds),
      );
    },

    async getPublicProductBySlug(slug) {
      return readCached(
        `product:${encodeURIComponent(slug)}`,
        async () => {
          const [prod] = await db
            .select()
            .from(products)
            .where(
              and(
                eq(products.slug, slug),
                eq(products.isActive, true),
                eq(products.showOnWeb, true),
              ),
            )
            .limit(1);

          if (!prod) {
            throw new DomainError(ERROR_CODE.NotFound, 404, 'Produk tidak ditemukan.');
          }

          const [approvedReviews, ratingAggregateRows, relatedRows] = await Promise.all([
            db
              .select()
              .from(cmsProductReviews)
              .where(
                and(
                  eq(cmsProductReviews.productId, prod.id),
                  eq(cmsProductReviews.status, REVIEW_STATUS.Approved),
                ),
              )
              .orderBy(desc(cmsProductReviews.createdAt))
              .limit(50),
            db
              .select({
                rating: cmsProductReviews.rating,
                count: sql<number>`COUNT(*)::int`,
              })
              .from(cmsProductReviews)
              .where(
                and(
                  eq(cmsProductReviews.productId, prod.id),
                  eq(cmsProductReviews.status, REVIEW_STATUS.Approved),
                ),
              )
              .groupBy(cmsProductReviews.rating),
            db
              .select()
              .from(products)
              .where(
                and(
                  ne(products.id, prod.id),
                  eq(products.isActive, true),
                  eq(products.showOnWeb, true),
                ),
              )
              .orderBy(desc(products.isFeatured), desc(products.createdAt))
              .limit(4),
          ]);

          const availableAgeGroups: {
            batchCode: string;
            ageMonths: number;
            availableQty: string;
          }[] = [];
          if (prod.productType === PRODUCT_TYPE.BibitSawit) {
            const batches = await db
              .select({
                batchCode: productBatches.batchCode,
                plantedAt: productBatches.plantedAt,
                remainingQty: productBatches.remainingQty,
              })
              .from(productBatches)
              .where(
                and(
                  eq(productBatches.productId, prod.id),
                  eq(productBatches.isActive, true),
                  gt(productBatches.remainingQty, '0'),
                ),
              )
              .orderBy(asc(productBatches.plantedAt));

            const now = new Date();
            for (const b of batches) {
              if (!b.plantedAt) continue;
              availableAgeGroups.push({
                batchCode: b.batchCode,
                ageMonths: calculateAgeMonths(new Date(`${b.plantedAt}T00:00:00.000Z`), now),
                availableQty: b.remainingQty,
              });
            }
          }

          const ratingBreakdown: Record<1 | 2 | 3 | 4 | 5, number> = {
            1: 0,
            2: 0,
            3: 0,
            4: 0,
            5: 0,
          };
          let reviewsCount = 0;
          let ratingWeightedSum = 0;
          for (const row of ratingAggregateRows) {
            const star = row.rating;
            const count = Number(row.count ?? 0);
            if (star >= 1 && star <= 5) {
              ratingBreakdown[star as 1 | 2 | 3 | 4 | 5] = count;
              reviewsCount += count;
              ratingWeightedSum += star * count;
            }
          }
          const avgRating =
            reviewsCount > 0 ? Number((ratingWeightedSum / reviewsCount).toFixed(1)) : null;

          const allIds = [prod.id, ...relatedRows.map((r) => r.id)];
          const [relatedStats, fifoPrices] = await Promise.all([
            loadApprovedReviewStats(relatedRows.map((r) => r.id)),
            loadFifoSellingPrices(allIds),
          ]);
          const images: string[] = [];
          if (prod.imageUrl) images.push(prod.imageUrl);
          if (prod.secondaryImageUrl && prod.secondaryImageUrl !== prod.imageUrl) {
            images.push(prod.secondaryImageUrl);
          }

          return {
            ...toPublicCard(prod, { avgRating, reviewsCount }, fifoPrices.get(prod.id)),
            descriptionHtml: sanitizeRichHtml(prod.descriptionHtml),
            specificationsHtml: sanitizeRichHtml(prod.specificationsHtml),
            careInstructionsHtml: sanitizeRichHtml(prod.careInstructionsHtml),
            highlights: normalizeHighlights(prod.highlightsJson),
            videoUrl: prod.videoUrl,
            secondaryImageUrl: prod.secondaryImageUrl,
            images,
            retailUnitName: prod.retailUnitName,
            retailConversionFactor: prod.retailConversionFactor,
            availableAgeGroups,
            ratingBreakdown,
            reviews: approvedReviews.map((r) => ({
              id: r.id,
              displayName: formatDisplayReviewerName(r.reviewerName, r.displayNameMode),
              rating: r.rating,
              comment: r.comment,
              isVerifiedBuyer: r.isVerifiedBuyer,
              createdAt: r.createdAt.toISOString(),
            })),
            relatedProducts: relatedRows.map((r) =>
              toPublicCard(r, relatedStats.get(r.id), fifoPrices.get(r.id)),
            ),
          };
        },
        Math.min(30, cacheTtlSeconds),
      );
    },

    async getPublicPageBySlug(slug) {
      return readCached(`page:${encodeURIComponent(slug)}`, async () => {
        const [page] = await db
          .select()
          .from(cmsPages)
          .where(and(eq(cmsPages.slug, slug), eq(cmsPages.isPublished, true)))
          .limit(1);

        if (!page) {
          throw new DomainError(ERROR_CODE.NotFound, 404, 'Halaman informasi tidak ditemukan.');
        }
        return page;
      });
    },

    async getCmsSettings() {
      const [row] = await db
        .select()
        .from(cmsSettings)
        .where(eq(cmsSettings.id, 'default'))
        .limit(1);
      return row ?? null;
    },

    async updateCmsSettings(input, userId) {
      const { beforeUrls, updated } = await db.transaction(async (tx) => {
        const [existingCms] = await tx
          .select()
          .from(cmsSettings)
          .where(eq(cmsSettings.id, 'default'))
          .limit(1);

        const nextSiteName =
          input.siteName ?? existingCms?.siteName ?? 'Unit Bisnis Bibit Sawit & Pupuk';
        const nextWhatsapp = input.whatsappAdmin ?? existingCms?.whatsappAdmin ?? '628110000001';

        const values = {
          id: 'default',
          siteName: nextSiteName,
          tagline: input.tagline !== undefined ? input.tagline : (existingCms?.tagline ?? null),
          logoUrl: input.logoUrl !== undefined ? input.logoUrl : (existingCms?.logoUrl ?? null),
          whatsappAdmin: nextWhatsapp,
          email: input.email !== undefined ? input.email : (existingCms?.email ?? null),
          storeAddress:
            input.storeAddress !== undefined
              ? input.storeAddress
              : (existingCms?.storeAddress ?? null),
          openingHours:
            input.openingHours !== undefined
              ? input.openingHours
              : (existingCms?.openingHours ?? null),
          copyrightText:
            input.copyrightText !== undefined
              ? input.copyrightText
              : (existingCms?.copyrightText ?? null),
          heroBadge:
            input.heroBadge !== undefined ? input.heroBadge : (existingCms?.heroBadge ?? null),
          heroTitle: input.heroTitle,
          heroSubtitle:
            input.heroSubtitle !== undefined
              ? input.heroSubtitle
              : (existingCms?.heroSubtitle ?? null),
          heroImageUrl:
            input.heroImageUrl !== undefined
              ? input.heroImageUrl
              : (existingCms?.heroImageUrl ?? null),
          heroBackgroundImageUrl:
            input.heroBackgroundImageUrl !== undefined
              ? input.heroBackgroundImageUrl
              : (existingCms?.heroBackgroundImageUrl ?? null),
          heroOverlayOpacity: input.heroOverlayOpacity ?? existingCms?.heroOverlayOpacity ?? 78,
          heroFloatingText:
            input.heroFloatingText !== undefined
              ? input.heroFloatingText
              : (existingCms?.heroFloatingText ?? null),
          heroProfileVideoUrl:
            input.heroProfileVideoUrl !== undefined
              ? input.heroProfileVideoUrl
              : (existingCms?.heroProfileVideoUrl ?? null),
          aboutBadge:
            input.aboutBadge !== undefined ? input.aboutBadge : (existingCms?.aboutBadge ?? null),
          aboutTitle:
            input.aboutTitle !== undefined ? input.aboutTitle : (existingCms?.aboutTitle ?? null),
          aboutDescription:
            input.aboutDescription !== undefined
              ? input.aboutDescription
              : (existingCms?.aboutDescription ?? null),
          aboutImageUrl:
            input.aboutImageUrl !== undefined
              ? input.aboutImageUrl
              : (existingCms?.aboutImageUrl ?? null),
          advantagesBadge:
            input.advantagesBadge !== undefined
              ? input.advantagesBadge
              : (existingCms?.advantagesBadge ?? null),
          advantagesTitle:
            input.advantagesTitle !== undefined
              ? input.advantagesTitle
              : (existingCms?.advantagesTitle ?? null),
          advantagesSubtitle:
            input.advantagesSubtitle !== undefined
              ? input.advantagesSubtitle
              : (existingCms?.advantagesSubtitle ?? null),
          featuredBadge:
            input.featuredBadge !== undefined
              ? input.featuredBadge
              : (existingCms?.featuredBadge ?? null),
          featuredTitle:
            input.featuredTitle !== undefined
              ? input.featuredTitle
              : (existingCms?.featuredTitle ?? null),
          testimonialsBadge:
            input.testimonialsBadge !== undefined
              ? input.testimonialsBadge
              : (existingCms?.testimonialsBadge ?? null),
          testimonialsTitle:
            input.testimonialsTitle !== undefined
              ? input.testimonialsTitle
              : (existingCms?.testimonialsTitle ?? null),
          testimonialsSubtitle:
            input.testimonialsSubtitle !== undefined
              ? input.testimonialsSubtitle
              : (existingCms?.testimonialsSubtitle ?? null),
          faqBadge: input.faqBadge !== undefined ? input.faqBadge : (existingCms?.faqBadge ?? null),
          faqTitle: input.faqTitle !== undefined ? input.faqTitle : (existingCms?.faqTitle ?? null),
          faqSubtitle:
            input.faqSubtitle !== undefined
              ? input.faqSubtitle
              : (existingCms?.faqSubtitle ?? null),
          catalogBannerTitle:
            input.catalogBannerTitle !== undefined
              ? input.catalogBannerTitle
              : (existingCms?.catalogBannerTitle ?? null),
          catalogBannerSubtitle:
            input.catalogBannerSubtitle !== undefined
              ? input.catalogBannerSubtitle
              : (existingCms?.catalogBannerSubtitle ?? null),
          catalogBannerImageUrl:
            input.catalogBannerImageUrl !== undefined
              ? input.catalogBannerImageUrl
              : (existingCms?.catalogBannerImageUrl ?? null),
          catalogBannerOverlayOpacity:
            input.catalogBannerOverlayOpacity ?? existingCms?.catalogBannerOverlayOpacity ?? 78,
          sidebarPromoTitle:
            input.sidebarPromoTitle !== undefined
              ? input.sidebarPromoTitle
              : (existingCms?.sidebarPromoTitle ?? null),
          sidebarPromoSubtitle:
            input.sidebarPromoSubtitle !== undefined
              ? input.sidebarPromoSubtitle
              : (existingCms?.sidebarPromoSubtitle ?? null),
          sidebarPromoImageUrl:
            input.sidebarPromoImageUrl !== undefined
              ? input.sidebarPromoImageUrl
              : (existingCms?.sidebarPromoImageUrl ?? null),
          sidebarPromoUrl:
            input.sidebarPromoUrl !== undefined
              ? input.sidebarPromoUrl
              : (existingCms?.sidebarPromoUrl ?? null),
          bottomCtaTitle:
            input.bottomCtaTitle !== undefined
              ? input.bottomCtaTitle
              : (existingCms?.bottomCtaTitle ?? null),
          bottomCtaSubtitle:
            input.bottomCtaSubtitle !== undefined
              ? input.bottomCtaSubtitle
              : (existingCms?.bottomCtaSubtitle ?? null),
          bottomCtaImageUrl:
            input.bottomCtaImageUrl !== undefined
              ? input.bottomCtaImageUrl
              : (existingCms?.bottomCtaImageUrl ?? null),
          bottomCtaButtonLabel:
            input.bottomCtaButtonLabel !== undefined
              ? input.bottomCtaButtonLabel
              : (existingCms?.bottomCtaButtonLabel ?? null),
          highlightsJson: input.highlights,
          socialLinksJson: input.socialLinks,
          updatedBy: userId,
          updatedAt: new Date(),
        };

        const [updated] = await tx
          .insert(cmsSettings)
          .values(values)
          .onConflictDoUpdate({
            target: cmsSettings.id,
            set: values,
          })
          .returning();

        if (!updated) {
          throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal menyimpan pengaturan CMS.');
        }

        // Sync store identity fields with app_settings so receipts & storefront stay consistent
        await tx
          .update(appSettings)
          .set({
            storeName: updated.siteName,
            storeTagline: updated.tagline,
            storeWhatsapp: updated.whatsappAdmin,
            storeAddress: updated.storeAddress,
            updatedBy: userId,
            updatedAt: new Date(),
          })
          .where(eq(appSettings.id, 'default'));

        return {
          beforeUrls: extractCmsSettingsMediaUrls(existingCms),
          updated,
        };
      });

      await mediaObserver?.onUrlsReplaced(beforeUrls, extractCmsSettingsMediaUrls(updated));
      await bumpStorefrontCache();
      return updated;
    },

    async listCmsItems() {
      return db
        .select()
        .from(cmsItems)
        .orderBy(asc(cmsItems.itemType), asc(cmsItems.sortOrder), asc(cmsItems.createdAt));
    },

    async createCmsItem(input) {
      const [created] = await db
        .insert(cmsItems)
        .values({
          itemType: input.itemType,
          title: input.title,
          subtitle: input.subtitle ?? null,
          content: input.content,
          imageUrl: input.imageUrl ?? null,
          icon: input.icon ?? null,
          rating: input.rating ?? 5,
          isFeatured: input.isFeatured ?? true,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
        })
        .returning();

      if (!created) {
        throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal menambah item CMS.');
      }
      await bumpStorefrontCache();
      return created;
    },

    async updateCmsItem(id, input) {
      const [existing] = await db.select().from(cmsItems).where(eq(cmsItems.id, id)).limit(1);
      if (!existing) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Item CMS tidak ditemukan.');
      }
      const [updated] = await db
        .update(cmsItems)
        .set({
          itemType: input.itemType ?? existing.itemType,
          title: input.title ?? existing.title,
          subtitle: input.subtitle !== undefined ? input.subtitle : existing.subtitle,
          content: input.content ?? existing.content,
          imageUrl: input.imageUrl !== undefined ? input.imageUrl : existing.imageUrl,
          icon: input.icon !== undefined ? input.icon : existing.icon,
          rating: input.rating ?? existing.rating,
          isFeatured: input.isFeatured ?? existing.isFeatured,
          sortOrder: input.sortOrder ?? existing.sortOrder,
          isActive: input.isActive ?? existing.isActive,
          updatedAt: new Date(),
        })
        .where(eq(cmsItems.id, id))
        .returning();

      if (!updated) {
        throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal memperbarui item CMS.');
      }

      await mediaObserver?.onUrlsReplaced([existing.imageUrl], [updated.imageUrl]);
      await bumpStorefrontCache();
      return updated;
    },

    async deleteCmsItem(id) {
      const [deleted] = await db.delete(cmsItems).where(eq(cmsItems.id, id)).returning();
      if (deleted?.imageUrl) {
        await mediaObserver?.onEntityDeleted([deleted.imageUrl]);
      }
      await bumpStorefrontCache();
    },

    async listCmsMenus() {
      return db
        .select()
        .from(cmsMenus)
        .orderBy(asc(cmsMenus.location), asc(cmsMenus.sortOrder), asc(cmsMenus.createdAt));
    },

    async createCmsMenu(input) {
      const [created] = await db
        .insert(cmsMenus)
        .values({
          location: input.location,
          label: input.label,
          targetUrl: input.targetUrl,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
        })
        .returning();
      if (!created) {
        throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal menambah menu navigasi.');
      }
      await bumpStorefrontCache();
      return created;
    },

    async updateCmsMenu(id, input) {
      const [existing] = await db.select().from(cmsMenus).where(eq(cmsMenus.id, id)).limit(1);
      if (!existing) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Menu navigasi tidak ditemukan.');
      }
      const [updated] = await db
        .update(cmsMenus)
        .set({
          location: input.location ?? existing.location,
          label: input.label ?? existing.label,
          targetUrl: input.targetUrl ?? existing.targetUrl,
          sortOrder: input.sortOrder ?? existing.sortOrder,
          isActive: input.isActive ?? existing.isActive,
          updatedAt: new Date(),
        })
        .where(eq(cmsMenus.id, id))
        .returning();
      if (!updated) {
        throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal memperbarui menu navigasi.');
      }
      await bumpStorefrontCache();
      return updated;
    },

    async deleteCmsMenu(id) {
      await db.delete(cmsMenus).where(eq(cmsMenus.id, id));
      await bumpStorefrontCache();
    },

    async listCmsPages() {
      return db.select().from(cmsPages).orderBy(asc(cmsPages.sortOrder), asc(cmsPages.createdAt));
    },

    async createCmsPage(input, userId) {
      const [dup] = await db
        .select({ id: cmsPages.id })
        .from(cmsPages)
        .where(eq(cmsPages.slug, input.slug))
        .limit(1);
      if (dup) {
        throw new DomainError(ERROR_CODE.Conflict, 409, `Slug '${input.slug}' sudah digunakan.`);
      }
      const cleanContent = sanitizeRichHtml(input.content);
      if (!cleanContent) {
        throw new DomainError(
          ERROR_CODE.ValidationError,
          400,
          'Isi halaman informasi wajib diisi.',
        );
      }
      const [created] = await db
        .insert(cmsPages)
        .values({
          slug: input.slug,
          title: input.title,
          content: cleanContent,
          menuGroup: input.menuGroup,
          sortOrder: input.sortOrder,
          isPublished: input.isPublished,
          updatedBy: userId,
        })
        .returning();
      if (!created) {
        throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal membuat halaman informasi.');
      }
      await bumpStorefrontCache();
      return created;
    },

    async updateCmsPage(id, input, userId) {
      const [existing] = await db.select().from(cmsPages).where(eq(cmsPages.id, id)).limit(1);
      if (!existing) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Halaman informasi tidak ditemukan.');
      }
      if (input.slug && input.slug !== existing.slug) {
        const [dup] = await db
          .select({ id: cmsPages.id })
          .from(cmsPages)
          .where(eq(cmsPages.slug, input.slug))
          .limit(1);
        if (dup) {
          throw new DomainError(ERROR_CODE.Conflict, 409, `Slug '${input.slug}' sudah digunakan.`);
        }
      }
      let nextContent = existing.content;
      if (input.content !== undefined) {
        const cleanContent = sanitizeRichHtml(input.content);
        if (!cleanContent) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            'Isi halaman informasi wajib diisi.',
          );
        }
        nextContent = cleanContent;
      }
      const [updated] = await db
        .update(cmsPages)
        .set({
          slug: input.slug ?? existing.slug,
          title: input.title ?? existing.title,
          content: nextContent,
          menuGroup: input.menuGroup ?? existing.menuGroup,
          sortOrder: input.sortOrder ?? existing.sortOrder,
          isPublished: input.isPublished ?? existing.isPublished,
          updatedBy: userId,
          updatedAt: new Date(),
        })
        .where(eq(cmsPages.id, id))
        .returning();
      if (!updated) {
        throw new DomainError(
          ERROR_CODE.InternalError,
          400,
          'Gagal memperbarui halaman informasi.',
        );
      }
      return updated;
    },

    async deleteCmsPage(id) {
      await db.delete(cmsPages).where(eq(cmsPages.id, id));
      await bumpStorefrontCache();
    },

    async getReviewFormByToken(token) {
      const trimmedToken = token.trim();
      if (!trimmedToken) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Tautan ulasan tidak ditemukan.');
      }

      const [tokenRow] = await db
        .select()
        .from(reviewTokens)
        .where(eq(reviewTokens.token, trimmedToken))
        .limit(1);

      if (!tokenRow) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Tautan ulasan tidak ditemukan.');
      }

      const now = new Date();
      let effectiveStatus = tokenRow.status;
      if (effectiveStatus === REVIEW_TOKEN_STATUS.Active && tokenRow.expiresAt < now) {
        effectiveStatus = REVIEW_TOKEN_STATUS.Expired;
        await db
          .update(reviewTokens)
          .set({ status: REVIEW_TOKEN_STATUS.Expired })
          .where(
            and(
              eq(reviewTokens.id, tokenRow.id),
              eq(reviewTokens.status, REVIEW_TOKEN_STATUS.Active),
              lt(reviewTokens.expiresAt, now),
            ),
          );
      }

      const [saleRow] = await db.select().from(sales).where(eq(sales.id, tokenRow.saleId)).limit(1);

      if (!saleRow) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Transaksi ulasan tidak ditemukan.');
      }

      if (saleRow.status === SALE_STATUS.Void) {
        effectiveStatus = REVIEW_TOKEN_STATUS.Cancelled;
      }

      const [soldItems, existingSaleReviews] = await Promise.all([
        db
          .select({
            productId: saleItems.productId,
            productName: saleItems.productNameSnapshot,
            productType: saleItems.productTypeSnapshot,
            unit: saleItems.unitSnapshot,
            qty: saleItems.qty,
            voidedQty: saleItems.voidedQty,
            slug: products.slug,
            imageUrl: products.imageUrl,
          })
          .from(saleItems)
          .leftJoin(products, eq(saleItems.productId, products.id))
          .where(eq(saleItems.saleId, saleRow.id)),
        db
          .select({
            id: cmsProductReviews.id,
            productId: cmsProductReviews.productId,
            rating: cmsProductReviews.rating,
            comment: cmsProductReviews.comment,
            status: cmsProductReviews.status,
            createdAt: cmsProductReviews.createdAt,
          })
          .from(cmsProductReviews)
          .where(eq(cmsProductReviews.saleId, saleRow.id)),
      ]);

      const existingReviewByProduct = new Map(existingSaleReviews.map((r) => [r.productId, r]));

      const uniqueProducts = new Map<
        string,
        {
          readonly productId: string;
          readonly name: string;
          readonly slug: string;
          readonly productType: string;
          readonly imageUrl: string | null;
          readonly unit: string;
          qtyNum: number;
        }
      >();
      for (const item of soldItems) {
        const netQty = Math.max(0, Number(item.qty) - Number(item.voidedQty));
        if (netQty <= 1e-9) continue;
        const existing = uniqueProducts.get(item.productId);
        if (existing) {
          existing.qtyNum += netQty;
        } else {
          uniqueProducts.set(item.productId, {
            productId: item.productId,
            name: item.productName,
            slug: item.slug ?? item.productId,
            productType: item.productType,
            imageUrl: item.imageUrl ?? null,
            unit: item.unit,
            qtyNum: netQty,
          });
        }
      }

      const activeProductsList = Array.from(uniqueProducts.values());
      const totalProductsCount = activeProductsList.length;
      const reviewedCount = activeProductsList.filter((p) =>
        existingReviewByProduct.has(p.productId),
      ).length;
      const remainingProductsCount = Math.max(0, totalProductsCount - reviewedCount);

      if (
        effectiveStatus === REVIEW_TOKEN_STATUS.Active &&
        totalProductsCount > 0 &&
        remainingProductsCount === 0
      ) {
        effectiveStatus = REVIEW_TOKEN_STATUS.Used;
        await db
          .update(reviewTokens)
          .set({ status: REVIEW_TOKEN_STATUS.Used })
          .where(
            and(
              eq(reviewTokens.id, tokenRow.id),
              eq(reviewTokens.status, REVIEW_TOKEN_STATUS.Active),
            ),
          );
      }

      const isUsable =
        effectiveStatus === REVIEW_TOKEN_STATUS.Active &&
        tokenRow.expiresAt >= now &&
        saleRow.status !== SALE_STATUS.Void &&
        remainingProductsCount > 0;

      const isGenericCustomer =
        isUsable && saleRow.customerNameSnapshot.trim().toLowerCase() === 'pelanggan umum';

      return {
        token: tokenRow.token,
        status: effectiveStatus,
        isUsable,
        expiresAt: tokenRow.expiresAt.toISOString(),
        submittedAt: tokenRow.submittedAt ? tokenRow.submittedAt.toISOString() : null,
        invoiceNumber: saleRow.invoiceNumber,
        customerName: isUsable ? saleRow.customerNameSnapshot : '',
        isGenericCustomer,
        saleStatus: saleRow.status,
        totalProductsCount,
        reviewedCount,
        remainingProductsCount,
        products: isUsable
          ? activeProductsList.map((p) => {
              const rev = existingReviewByProduct.get(p.productId);
              return {
                productId: p.productId,
                name: p.name,
                slug: p.slug,
                productType: p.productType,
                imageUrl: p.imageUrl,
                unit: p.unit,
                qty: p.qtyNum.toFixed(3),
                existingReview: rev
                  ? {
                      id: rev.id,
                      rating: rev.rating,
                      comment: rev.comment,
                      status: rev.status,
                      createdAt: rev.createdAt.toISOString(),
                    }
                  : null,
              };
            })
          : [],
      };
    },

    async submitReviewsByToken(token, input) {
      const trimmedToken = token.trim();
      if (!trimmedToken) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Tautan ulasan tidak ditemukan.');
      }

      let expiredTokenToMark: { readonly id: string; readonly at: Date } | null = null;

      const result = await db.transaction(async (tx) => {
        // Langkah 1: Cari saleId dari token lalu kunci dalam urutan baku (sales -> review_tokens)
        // agar selaras dengan voidSale & extendReviewToken dan bebas deadlock / race condition.
        const [tokenLookup] = await tx
          .select({ saleId: reviewTokens.saleId })
          .from(reviewTokens)
          .where(eq(reviewTokens.token, trimmedToken))
          .limit(1);

        if (!tokenLookup) {
          throw new DomainError(ERROR_CODE.NotFound, 404, 'Tautan ulasan tidak ditemukan.');
        }

        const [saleRow] = await tx
          .select()
          .from(sales)
          .where(eq(sales.id, tokenLookup.saleId))
          .for('update')
          .limit(1);

        if (!saleRow) {
          throw new DomainError(ERROR_CODE.NotFound, 404, 'Transaksi ulasan tidak ditemukan.');
        }

        const [lockedToken] = await tx
          .select()
          .from(reviewTokens)
          .where(eq(reviewTokens.saleId, saleRow.id))
          .for('update')
          .limit(1);

        if (!lockedToken || lockedToken.token !== trimmedToken) {
          throw new DomainError(
            ERROR_CODE.NotFound,
            404,
            'Tautan ulasan sudah tidak berlaku atau telah diperbarui oleh admin.',
          );
        }

        if (
          lockedToken.status === REVIEW_TOKEN_STATUS.Cancelled ||
          saleRow.status === SALE_STATUS.Void
        ) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            'Tautan ulasan sudah dibatalkan karena transaksi terkait di-Void.',
          );
        }

        if (lockedToken.status === REVIEW_TOKEN_STATUS.Used) {
          throw new DomainError(
            ERROR_CODE.Conflict,
            409,
            'Seluruh produk pada nota ini sudah pernah diulas sebelumnya.',
          );
        }

        const now = new Date();
        if (lockedToken.status !== REVIEW_TOKEN_STATUS.Active || lockedToken.expiresAt < now) {
          if (lockedToken.status === REVIEW_TOKEN_STATUS.Active && lockedToken.expiresAt < now) {
            expiredTokenToMark = { id: lockedToken.id, at: now };
          }
          return null;
        }

        const [soldRows, existingReviewRows] = await Promise.all([
          tx
            .select({
              productId: saleItems.productId,
              qty: saleItems.qty,
              voidedQty: saleItems.voidedQty,
            })
            .from(saleItems)
            .where(eq(saleItems.saleId, saleRow.id)),
          tx
            .select({ productId: cmsProductReviews.productId })
            .from(cmsProductReviews)
            .where(eq(cmsProductReviews.saleId, saleRow.id)),
        ]);

        // Hitung qty bersih per produk (mengeluarkan item yang sudah di-Void penuh secara parsial)
        const netQtyByProduct = new Map<string, number>();
        for (const r of soldRows) {
          const net = Math.max(0, Number(r.qty) - Number(r.voidedQty));
          netQtyByProduct.set(r.productId, (netQtyByProduct.get(r.productId) ?? 0) + net);
        }
        const allowedProductIds = new Set<string>();
        for (const [productId, netQty] of netQtyByProduct.entries()) {
          if (netQty > 1e-9) {
            allowedProductIds.add(productId);
          }
        }

        if (allowedProductIds.size === 0) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            'Tidak ada produk aktif yang dapat diulas pada nota ini.',
          );
        }

        const alreadyReviewedProductIds = new Set(existingReviewRows.map((r) => r.productId));

        const seenProducts = new Set<string>();
        const preparedReviews: {
          readonly productId: string;
          readonly rating: number;
          readonly comment: string;
        }[] = [];

        for (const rev of input.reviews) {
          if (seenProducts.has(rev.productId)) {
            throw new DomainError(
              ERROR_CODE.ValidationError,
              400,
              'Produk yang sama tidak boleh dikirim dua kali dalam satu pengisian.',
            );
          }
          seenProducts.add(rev.productId);

          if (!allowedProductIds.has(rev.productId)) {
            throw new DomainError(
              ERROR_CODE.ValidationError,
              400,
              'Terdapat produk yang tidak valid atau sudah dibatalkan (Void) pada nota ini.',
            );
          }

          if (alreadyReviewedProductIds.has(rev.productId)) {
            throw new DomainError(
              ERROR_CODE.Conflict,
              409,
              'Salah satu produk yang dipilih sudah pernah Anda ulas sebelumnya.',
            );
          }

          const cleanComment = sanitizePlainComment(rev.comment);
          if (cleanComment.length < REVIEW_COMMENT_MIN_LENGTH) {
            throw new DomainError(
              ERROR_CODE.ValidationError,
              400,
              `Komentar ulasan minimal ${String(REVIEW_COMMENT_MIN_LENGTH)} karakter.`,
            );
          }

          preparedReviews.push({
            productId: rev.productId,
            rating: rev.rating,
            comment: cleanComment,
          });
        }

        if (preparedReviews.length === 0) {
          throw new DomainError(
            ERROR_CODE.ValidationError,
            400,
            'Minimal satu ulasan produk yang dibeli pada nota ini wajib diisi.',
          );
        }

        const isGenericCustomer =
          saleRow.customerNameSnapshot.trim().toLowerCase() === 'pelanggan umum';
        const customName =
          isGenericCustomer && input.customReviewerName
            ? sanitizePlainComment(input.customReviewerName)
            : '';
        const reviewerName =
          customName.length >= 2
            ? customName
            : saleRow.customerNameSnapshot.trim() || 'Pelanggan Terverifikasi';

        const mode =
          input.displayNameMode === REVIEW_DISPLAY_MODE.Full
            ? REVIEW_DISPLAY_MODE.Full
            : REVIEW_DISPLAY_MODE.Initial;

        for (const rev of preparedReviews) {
          try {
            await tx.insert(cmsProductReviews).values({
              productId: rev.productId,
              saleId: saleRow.id,
              reviewerName,
              displayNameMode: mode,
              rating: rev.rating,
              comment: rev.comment,
              isVerifiedBuyer: true,
              status: REVIEW_STATUS.Pending,
            });
          } catch (err) {
            const pgCode =
              typeof err === 'object' && err !== null && 'code' in err
                ? String((err as { code?: unknown }).code)
                : typeof err === 'object' &&
                    err !== null &&
                    'cause' in err &&
                    typeof (err as { cause?: unknown }).cause === 'object' &&
                    (err as { cause?: { code?: unknown } }).cause !== null
                  ? String((err as { cause: { code?: unknown } }).cause.code)
                  : '';
            if (pgCode === '23505') {
              throw new DomainError(
                ERROR_CODE.Conflict,
                409,
                'Salah satu produk yang dipilih sudah pernah Anda ulas sebelumnya.',
              );
            }
            throw err;
          }
          alreadyReviewedProductIds.add(rev.productId);
        }

        const totalProductsCount = allowedProductIds.size;
        let reviewedCount = 0;
        for (const prodId of allowedProductIds) {
          if (alreadyReviewedProductIds.has(prodId)) {
            reviewedCount += 1;
          }
        }
        const remainingProductsCount = Math.max(0, totalProductsCount - reviewedCount);
        const allCompleted = remainingProductsCount === 0;

        await tx
          .update(reviewTokens)
          .set({
            status: allCompleted ? REVIEW_TOKEN_STATUS.Used : REVIEW_TOKEN_STATUS.Active,
            submittedAt: now,
          })
          .where(eq(reviewTokens.id, lockedToken.id));

        return {
          submittedCount: preparedReviews.length,
          reviewedCount,
          totalProductsCount,
          remainingProductsCount,
          allCompleted,
        };
      });

      if (result === null) {
        if (expiredTokenToMark !== null) {
          const toMark = expiredTokenToMark as { readonly id: string; readonly at: Date };
          await db
            .update(reviewTokens)
            .set({ status: REVIEW_TOKEN_STATUS.Expired })
            .where(
              and(
                eq(reviewTokens.id, toMark.id),
                eq(reviewTokens.status, REVIEW_TOKEN_STATUS.Active),
                lt(reviewTokens.expiresAt, toMark.at),
              ),
            );
        }
        throw new DomainError(
          ERROR_CODE.ValidationError,
          400,
          'Masa berlaku tautan ulasan telah berakhir. Hubungi admin untuk memperpanjang tautan.',
        );
      }

      return result;
    },

    async getPendingReviewsCount() {
      const [row] = await db
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(cmsProductReviews)
        .where(eq(cmsProductReviews.status, REVIEW_STATUS.Pending));
      return Number(row?.count ?? 0);
    },

    async listAdminReviews(query) {
      const conditions = [];
      if (query.status) {
        conditions.push(eq(cmsProductReviews.status, query.status));
      }
      if (query.productId) {
        conditions.push(eq(cmsProductReviews.productId, query.productId));
      }
      if (query.homeOnly) {
        conditions.push(eq(cmsProductReviews.showOnHome, true));
      }
      const q = query.search?.trim();
      if (q) {
        const matched = or(
          ilike(cmsProductReviews.reviewerName, `%${q}%`),
          ilike(cmsProductReviews.comment, `%${q}%`),
          ilike(products.name, `%${q}%`),
        );
        if (matched) conditions.push(matched);
      }

      const rows = await db
        .select({
          review: cmsProductReviews,
          productName: products.name,
          productSlug: products.slug,
          invoiceNumber: sales.invoiceNumber,
          moderatorName: users.name,
        })
        .from(cmsProductReviews)
        .innerJoin(products, eq(cmsProductReviews.productId, products.id))
        .leftJoin(sales, eq(cmsProductReviews.saleId, sales.id))
        .leftJoin(users, eq(cmsProductReviews.moderatedBy, users.id))
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(cmsProductReviews.createdAt))
        .limit(200);

      return rows.map((row) => ({
        id: row.review.id,
        productId: row.review.productId,
        productName: row.productName,
        productSlug: row.productSlug,
        saleId: row.review.saleId,
        invoiceNumber: row.invoiceNumber,
        reviewerName: row.review.reviewerName,
        displayName: formatDisplayReviewerName(row.review.reviewerName, row.review.displayNameMode),
        displayNameMode: row.review.displayNameMode,
        rating: row.review.rating,
        comment: row.review.comment,
        isVerifiedBuyer: row.review.isVerifiedBuyer,
        status: row.review.status,
        showOnHome: row.review.showOnHome,
        moderatorName: row.moderatorName,
        moderatedAt: row.review.moderatedAt ? row.review.moderatedAt.toISOString() : null,
        createdAt: row.review.createdAt.toISOString(),
      }));
    },

    async createAdminReview(input, userId) {
      const [prod] = await db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.id, input.productId))
        .limit(1);

      if (!prod) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Produk tidak ditemukan.');
      }

      const cleanComment = sanitizePlainComment(input.comment);
      if (cleanComment.length < REVIEW_COMMENT_MIN_LENGTH) {
        throw new DomainError(
          ERROR_CODE.ValidationError,
          400,
          `Komentar ulasan minimal ${String(REVIEW_COMMENT_MIN_LENGTH)} karakter.`,
        );
      }
      const [created] = await db
        .insert(cmsProductReviews)
        .values({
          productId: input.productId,
          saleId: null,
          reviewerName: input.reviewerName.trim(),
          displayNameMode: input.displayNameMode,
          rating: input.rating,
          comment: cleanComment,
          isVerifiedBuyer: input.isVerifiedBuyer,
          status: input.status,
          moderatedBy: input.status === REVIEW_STATUS.Pending ? null : userId,
          moderatedAt: input.status === REVIEW_STATUS.Pending ? null : new Date(),
        })
        .returning();

      if (!created) {
        throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal menyimpan ulasan produk.');
      }
      await bumpStorefrontCache();
      return created;
    },

    async moderateReview(id, input, userId) {
      const [existing] = await db
        .select()
        .from(cmsProductReviews)
        .where(eq(cmsProductReviews.id, id))
        .limit(1);

      if (!existing) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Ulasan produk tidak ditemukan.');
      }

      const [updated] = await db
        .update(cmsProductReviews)
        .set({
          status: input.status,
          ...(input.status === REVIEW_STATUS.Approved ? {} : { showOnHome: false }),
          moderatedBy: userId,
          moderatedAt: new Date(),
        })
        .where(eq(cmsProductReviews.id, id))
        .returning();

      if (!updated) {
        throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal memperbarui status ulasan.');
      }
      await bumpStorefrontCache();
      return updated;
    },

    async setReviewHomeFeatured(id, input, userId) {
      const updated = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(cmsProductReviews)
          .where(eq(cmsProductReviews.id, id))
          .limit(1);

        if (!existing) {
          throw new DomainError(ERROR_CODE.NotFound, 404, 'Ulasan produk tidak ditemukan.');
        }

        const now = new Date();
        if (input.showOnHome) {
          if (existing.status === REVIEW_STATUS.Hidden) {
            throw new DomainError(
              ERROR_CODE.ValidationError,
              400,
              'Ulasan yang disembunyikan tidak dapat ditampilkan di beranda. Setujui ulasan terlebih dahulu.',
            );
          }

          const featuredOthers = await tx
            .select({ id: cmsProductReviews.id })
            .from(cmsProductReviews)
            .where(and(eq(cmsProductReviews.showOnHome, true), ne(cmsProductReviews.id, id)));

          if (featuredOthers.length >= MAX_HOME_FEATURED_REVIEWS) {
            throw new DomainError(
              ERROR_CODE.ValidationError,
              400,
              `Maksimal ${MAX_HOME_FEATURED_REVIEWS} ulasan yang dapat ditampilkan di beranda. Nonaktifkan salah satu terlebih dahulu.`,
            );
          }
        }

        const [row] = await tx
          .update(cmsProductReviews)
          .set({
            showOnHome: input.showOnHome,
            ...(input.showOnHome && existing.status === REVIEW_STATUS.Pending
              ? {
                  status: REVIEW_STATUS.Approved,
                  moderatedBy: userId,
                  moderatedAt: now,
                }
              : {}),
          })
          .where(eq(cmsProductReviews.id, id))
          .returning();

        if (!row) {
          throw new DomainError(
            ERROR_CODE.InternalError,
            400,
            'Gagal memperbarui status tampilan ulasan di beranda.',
          );
        }
        return row;
      });
      await bumpStorefrontCache();
      return updated;
    },

    async deleteReview(id) {
      await db.delete(cmsProductReviews).where(eq(cmsProductReviews.id, id));
      await bumpStorefrontCache();
    },
  };
}
