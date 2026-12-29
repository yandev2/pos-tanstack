import { z } from 'zod';
import { PRODUCT_TYPE } from './constants.js';

export const CMS_ITEM_TYPE = {
  Pillar: 'PILLAR',
  Advantage: 'ADVANTAGE',
  Faq: 'FAQ',
  Testimonial: 'TESTIMONIAL',
} as const;
export type CmsItemType = (typeof CMS_ITEM_TYPE)[keyof typeof CMS_ITEM_TYPE];

export const CMS_MENU_LOCATION = {
  Header: 'HEADER',
  FooterMenu: 'FOOTER_MENU',
  FooterInfo: 'FOOTER_INFO',
} as const;
export type CmsMenuLocation = (typeof CMS_MENU_LOCATION)[keyof typeof CMS_MENU_LOCATION];

export const CMS_PAGE_MENU_GROUP = {
  Navbar: 'NAVBAR',
  FooterInfo: 'FOOTER_INFO',
  Hidden: 'HIDDEN',
} as const;
export type CmsPageMenuGroup = (typeof CMS_PAGE_MENU_GROUP)[keyof typeof CMS_PAGE_MENU_GROUP];

export const STOCK_BADGE_STATUS = {
  Available: 'TERSEDIA',
  LowStock: 'STOK_TERBATAS',
  OutOfStock: 'HABIS',
} as const;
export type StockBadgeStatus = (typeof STOCK_BADGE_STATUS)[keyof typeof STOCK_BADGE_STATUS];

export const cmsHighlightSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().min(2).max(300),
});

export const updateCmsSettingsSchema = z.object({
  siteName: z.string().trim().min(2).max(120).optional(),
  tagline: z.string().trim().max(240).nullable().optional(),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  whatsappAdmin: z.string().trim().max(32).optional(),
  email: z.string().trim().max(120).nullable().optional(),
  storeAddress: z.string().trim().max(500).nullable().optional(),
  openingHours: z.string().trim().max(160).nullable().optional(),
  copyrightText: z.string().trim().max(180).nullable().optional(),
  heroBadge: z.string().trim().max(80).nullable().optional(),
  heroTitle: z.string().trim().min(3).max(200),
  heroSubtitle: z.string().trim().max(500).nullable().optional(),
  heroImageUrl: z.string().trim().max(500).nullable().optional(),
  heroBackgroundImageUrl: z.string().trim().max(500).nullable().optional(),
  heroOverlayOpacity: z.coerce.number().int().min(0).max(100).default(78),
  heroFloatingText: z.string().trim().max(140).nullable().optional(),
  heroProfileVideoUrl: z.string().trim().max(255).nullable().optional(),
  aboutBadge: z.string().trim().max(80).nullable().optional(),
  aboutTitle: z.string().trim().max(160).nullable().optional(),
  aboutDescription: z.string().trim().max(1000).nullable().optional(),
  aboutImageUrl: z.string().trim().max(500).nullable().optional(),
  advantagesBadge: z.string().trim().max(80).nullable().optional(),
  advantagesTitle: z.string().trim().max(160).nullable().optional(),
  advantagesSubtitle: z.string().trim().max(500).nullable().optional(),
  featuredBadge: z.string().trim().max(80).nullable().optional(),
  featuredTitle: z.string().trim().max(160).nullable().optional(),
  testimonialsBadge: z.string().trim().max(80).nullable().optional(),
  testimonialsTitle: z.string().trim().max(160).nullable().optional(),
  testimonialsSubtitle: z.string().trim().max(500).nullable().optional(),
  faqBadge: z.string().trim().max(80).nullable().optional(),
  faqTitle: z.string().trim().max(160).nullable().optional(),
  faqSubtitle: z.string().trim().max(500).nullable().optional(),
  catalogBannerTitle: z.string().trim().max(160).nullable().optional(),
  catalogBannerSubtitle: z.string().trim().max(500).nullable().optional(),
  catalogBannerImageUrl: z.string().trim().max(500).nullable().optional(),
  catalogBannerOverlayOpacity: z.coerce.number().int().min(0).max(100).default(78),
  sidebarPromoTitle: z.string().trim().max(120).nullable().optional(),
  sidebarPromoSubtitle: z.string().trim().max(200).nullable().optional(),
  sidebarPromoImageUrl: z.string().trim().max(500).nullable().optional(),
  sidebarPromoUrl: z.string().trim().max(255).nullable().optional(),
  bottomCtaTitle: z.string().trim().max(160).nullable().optional(),
  bottomCtaSubtitle: z.string().trim().max(500).nullable().optional(),
  bottomCtaImageUrl: z.string().trim().max(500).nullable().optional(),
  bottomCtaButtonLabel: z.string().trim().max(60).nullable().optional(),
  highlights: z.array(cmsHighlightSchema).max(6).default([]),
  socialLinks: z.record(z.string(), z.string().max(300)).default({}),
});
export type UpdateCmsSettingsInput = z.infer<typeof updateCmsSettingsSchema>;

export const createCmsItemSchema = z.object({
  itemType: z.enum([
    CMS_ITEM_TYPE.Pillar,
    CMS_ITEM_TYPE.Advantage,
    CMS_ITEM_TYPE.Faq,
    CMS_ITEM_TYPE.Testimonial,
  ]),
  title: z.string().trim().min(2).max(200),
  subtitle: z.string().trim().max(180).nullable().optional(),
  content: z.string().trim().max(1500).default(''),
  imageUrl: z.string().trim().max(500).nullable().optional(),
  icon: z.string().trim().max(80).nullable().optional(),
  rating: z.coerce.number().int().min(1).max(5).default(5),
  isFeatured: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});
export type CreateCmsItemInput = z.infer<typeof createCmsItemSchema>;

export const updateCmsItemSchema = createCmsItemSchema.partial();
export type UpdateCmsItemInput = z.infer<typeof updateCmsItemSchema>;

export const createCmsMenuSchema = z.object({
  location: z.enum([
    CMS_MENU_LOCATION.Header,
    CMS_MENU_LOCATION.FooterMenu,
    CMS_MENU_LOCATION.FooterInfo,
  ]),
  label: z.string().trim().min(1).max(80),
  targetUrl: z.string().trim().min(1).max(255),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});
export type CreateCmsMenuInput = z.infer<typeof createCmsMenuSchema>;

export const updateCmsMenuSchema = createCmsMenuSchema.partial();
export type UpdateCmsMenuInput = z.infer<typeof updateCmsMenuSchema>;

export const createCmsPageSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9-]+$/, 'Slug hanya boleh huruf kecil, angka, dan strip'),
  title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(3).max(25000),
  menuGroup: z
    .enum([CMS_PAGE_MENU_GROUP.Navbar, CMS_PAGE_MENU_GROUP.FooterInfo, CMS_PAGE_MENU_GROUP.Hidden])
    .default(CMS_PAGE_MENU_GROUP.FooterInfo),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isPublished: z.boolean().default(true),
});
export type CreateCmsPageInput = z.infer<typeof createCmsPageSchema>;

export const updateCmsPageSchema = createCmsPageSchema.partial();
export type UpdateCmsPageInput = z.infer<typeof updateCmsPageSchema>;

export const publicProductListQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  productType: z.enum([PRODUCT_TYPE.BibitSawit, PRODUCT_TYPE.Pupuk]).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
});
export type PublicProductListQuery = z.infer<typeof publicProductListQuerySchema>;

export const REVIEW_STATUS = {
  Pending: 'PENDING',
  Approved: 'APPROVED',
  Hidden: 'HIDDEN',
} as const;
export type ReviewStatus = (typeof REVIEW_STATUS)[keyof typeof REVIEW_STATUS];

export const REVIEW_DISPLAY_MODE = {
  Initial: 'INITIAL',
  Full: 'FULL',
} as const;
export type ReviewDisplayMode = (typeof REVIEW_DISPLAY_MODE)[keyof typeof REVIEW_DISPLAY_MODE];

export const REVIEW_TOKEN_STATUS = {
  Active: 'ACTIVE',
  Used: 'USED',
  Expired: 'EXPIRED',
  Cancelled: 'CANCELLED',
} as const;
export type ReviewTokenStatus = (typeof REVIEW_TOKEN_STATUS)[keyof typeof REVIEW_TOKEN_STATUS];

export const REVIEW_COMMENT_MIN_LENGTH = 3 as const;
export const REVIEW_COMMENT_MAX_LENGTH = 1000 as const;
export const DEFAULT_REVIEW_TOKEN_DAYS = 30 as const;

export const submitTokenReviewsSchema = z.object({
  displayNameMode: z
    .enum([REVIEW_DISPLAY_MODE.Initial, REVIEW_DISPLAY_MODE.Full])
    .default(REVIEW_DISPLAY_MODE.Initial),
  customReviewerName: z
    .string()
    .trim()
    .min(2, 'Nama minimal 2 karakter')
    .max(120, 'Nama maksimal 120 karakter')
    .optional(),
  reviews: z
    .array(
      z.object({
        productId: z.string().uuid('Produk tidak valid'),
        rating: z.coerce.number().int().min(1).max(5),
        comment: z
          .string()
          .trim()
          .min(
            REVIEW_COMMENT_MIN_LENGTH,
            `Komentar minimal ${String(REVIEW_COMMENT_MIN_LENGTH)} karakter`,
          )
          .max(
            REVIEW_COMMENT_MAX_LENGTH,
            `Komentar maksimal ${String(REVIEW_COMMENT_MAX_LENGTH)} karakter`,
          ),
      }),
    )
    .min(1, 'Minimal satu ulasan produk wajib diisi')
    .max(30),
});
export type SubmitTokenReviewsInput = z.infer<typeof submitTokenReviewsSchema>;

export const extendReviewTokenSchema = z.object({
  extraDays: z.coerce.number().int().min(1).max(90).default(14),
  regenerateToken: z.boolean().default(false),
});
export type ExtendReviewTokenInput = z.infer<typeof extendReviewTokenSchema>;

export const createAdminProductReviewSchema = z.object({
  productId: z.string().uuid('Produk wajib dipilih'),
  reviewerName: z.string().trim().min(2, 'Nama pengulas minimal 2 karakter').max(120),
  displayNameMode: z
    .enum([REVIEW_DISPLAY_MODE.Initial, REVIEW_DISPLAY_MODE.Full])
    .default(REVIEW_DISPLAY_MODE.Initial),
  rating: z.coerce.number().int().min(1).max(5).default(5),
  comment: z
    .string()
    .trim()
    .min(
      REVIEW_COMMENT_MIN_LENGTH,
      `Komentar minimal ${String(REVIEW_COMMENT_MIN_LENGTH)} karakter`,
    )
    .max(
      REVIEW_COMMENT_MAX_LENGTH,
      `Komentar maksimal ${String(REVIEW_COMMENT_MAX_LENGTH)} karakter`,
    ),
  isVerifiedBuyer: z.boolean().default(false),
  status: z
    .enum([REVIEW_STATUS.Pending, REVIEW_STATUS.Approved, REVIEW_STATUS.Hidden])
    .default(REVIEW_STATUS.Approved),
});
export type CreateAdminProductReviewInput = z.infer<typeof createAdminProductReviewSchema>;

export const MAX_HOME_FEATURED_REVIEWS = 5 as const;

export const moderateProductReviewSchema = z.object({
  status: z.enum([REVIEW_STATUS.Pending, REVIEW_STATUS.Approved, REVIEW_STATUS.Hidden]),
});
export type ModerateProductReviewInput = z.infer<typeof moderateProductReviewSchema>;

export const setReviewHomeFeaturedSchema = z.object({
  showOnHome: z.boolean(),
});
export type SetReviewHomeFeaturedInput = z.infer<typeof setReviewHomeFeaturedSchema>;

export const adminReviewListQuerySchema = z.object({
  status: z.enum([REVIEW_STATUS.Pending, REVIEW_STATUS.Approved, REVIEW_STATUS.Hidden]).optional(),
  productId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  homeOnly: z.coerce.boolean().optional(),
});
export type AdminReviewListQuery = z.infer<typeof adminReviewListQuerySchema>;

export const deleteMediaUrlSchema = z.object({
  url: z.string().trim().min(1).max(500),
});
export type DeleteMediaUrlInput = z.infer<typeof deleteMediaUrlSchema>;
