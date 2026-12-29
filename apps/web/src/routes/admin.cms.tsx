import {
  CMS_ITEM_TYPE,
  CMS_MENU_LOCATION,
  CMS_PAGE_MENU_GROUP,
  MAX_HOME_FEATURED_REVIEWS,
  REVIEW_COMMENT_MAX_LENGTH,
  REVIEW_COMMENT_MIN_LENGTH,
  REVIEW_DISPLAY_MODE,
  REVIEW_STATUS,
} from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import {
  Award,
  CheckCircle2,
  EyeOff,
  FileText,
  Globe,
  HelpCircle,
  LayoutTemplate,
  Megaphone,
  MessageSquareQuote,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  ImageUploader,
  Input,
  Label,
  Select,
  Slider,
  Switch,
  cleanupTempMediaUrl,
} from '@/components/ui';
import { RichTextEditor } from '@/components/ui/rich-text-editor';
import { ApiClientError, apiFetch, resolveApiUrl } from '@/lib/api-client';
import { buildBannerOverlayGradient, describeOverlayOpacity } from '@/lib/banner-overlay';

interface CmsSettingsRow {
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
  readonly socialLinksJson: Record<string, string> | null;
}

interface CmsItemRow {
  readonly id: string;
  readonly itemType: 'PILLAR' | 'ADVANTAGE' | 'FAQ' | 'TESTIMONIAL';
  readonly title: string;
  readonly subtitle: string | null;
  readonly content: string;
  readonly imageUrl: string | null;
  readonly icon: string | null;
  readonly rating: number;
  readonly isFeatured: boolean;
  readonly sortOrder: number;
  readonly isActive: boolean;
}

interface CmsMenuRow {
  readonly id: string;
  readonly location: 'HEADER' | 'FOOTER_MENU' | 'FOOTER_INFO';
  readonly label: string;
  readonly targetUrl: string;
  readonly sortOrder: number;
  readonly isActive: boolean;
}

interface CmsPageRow {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly content: string;
  readonly menuGroup: 'NAVBAR' | 'FOOTER_INFO' | 'HIDDEN';
  readonly sortOrder: number;
  readonly isPublished: boolean;
}

interface CmsReviewRow {
  readonly id: string;
  readonly productId: string;
  readonly productName: string;
  readonly productSlug: string;
  readonly saleId: string | null;
  readonly invoiceNumber: string | null;
  readonly reviewerName: string;
  readonly displayName: string;
  readonly displayNameMode: 'INITIAL' | 'FULL';
  readonly rating: number;
  readonly comment: string;
  readonly isVerifiedBuyer: boolean;
  readonly status: 'PENDING' | 'APPROVED' | 'HIDDEN';
  readonly showOnHome: boolean;
  readonly moderatorName: string | null;
  readonly moderatedAt: string | null;
  readonly createdAt: string;
}

interface ProductOptionRow {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
}

type CmsTab = 'identity' | 'hero' | 'banners' | 'pillars' | 'engagement' | 'reviews' | 'navigation';

const ICON_OPTIONS = [
  { value: 'Sprout', label: 'Sprout (Bibit/Tanaman)' },
  { value: 'ShieldCheck', label: 'ShieldCheck (Kualitas/Jaminan)' },
  { value: 'Award', label: 'Award (Pendampingan/Unggulan)' },
  { value: 'Truck', label: 'Truck (Pengiriman)' },
  { value: 'Clock', label: 'Clock (Umur/Waktu)' },
  { value: 'MessageCircle', label: 'MessageCircle (Konsultasi WA)' },
  { value: 'CheckCircle2', label: 'CheckCircle2 (Terverifikasi)' },
  { value: 'Sparkles', label: 'Sparkles (Inovasi)' },
] as const;

function BannerOverlaySliderField({
  label,
  value,
  onChange,
  ariaLabel,
}: {
  readonly label: string;
  readonly value: number;
  readonly onChange: (nextValue: number) => void;
  readonly ariaLabel: string;
}) {
  return (
    <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>{label}</Label>
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-muted-foreground">{describeOverlayOpacity(value)}</span>
          <Badge tone="neutral">{value}%</Badge>
        </div>
      </div>
      <Slider
        min={0}
        max={100}
        step={1}
        value={value}
        onValueChange={onChange}
        ariaLabel={ariaLabel}
      />
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span>0% (Transparan)</span>
        <span>78% (Default)</span>
        <span>100% (Pekat)</span>
      </div>
    </div>
  );
}

const CMS_TABS: readonly CmsTab[] = [
  'identity',
  'hero',
  'banners',
  'pillars',
  'engagement',
  'reviews',
  'navigation',
];

export const Route = createFileRoute('/admin/cms')({
  validateSearch: (search: Record<string, unknown>): { tab?: CmsTab } => {
    const raw = typeof search['tab'] === 'string' ? search['tab'] : undefined;
    if (raw && (CMS_TABS as readonly string[]).includes(raw)) {
      return { tab: raw as CmsTab };
    }
    return {};
  },
  component: AdminCmsPage,
});

function AdminCmsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const routeSearch = Route.useSearch();
  const [activeTab, setActiveTab] = useState<CmsTab>(routeSearch.tab ?? 'identity');

  useEffect(() => {
    if (routeSearch.tab) {
      setActiveTab(routeSearch.tab);
    }
  }, [routeSearch.tab]);

  const handleTabChange = (nextTab: CmsTab) => {
    setActiveTab(nextTab);
    void navigate({
      to: '/admin/cms',
      search: nextTab === 'identity' ? {} : { tab: nextTab },
      replace: true,
    });
  };
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );
  const [modalError, setModalError] = useState<string | null>(null);

  // Settings form state
  const [siteName, setSiteName] = useState('');
  const [tagline, setTagline] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [whatsappAdmin, setWhatsappAdmin] = useState('');
  const [email, setEmail] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [copyrightText, setCopyrightText] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [instagramUrl, setInstagramUrl] = useState('');
  const [facebookUrl, setFacebookUrl] = useState('');
  const [tiktokUrl, setTiktokUrl] = useState('');

  const [heroBadge, setHeroBadge] = useState('');
  const [heroTitle, setHeroTitle] = useState('');
  const [heroSubtitle, setHeroSubtitle] = useState('');
  const [heroImageUrl, setHeroImageUrl] = useState<string | null>(null);
  const [heroBackgroundImageUrl, setHeroBackgroundImageUrl] = useState<string | null>(null);
  const [heroOverlayOpacity, setHeroOverlayOpacity] = useState(78);
  const [heroFloatingText, setHeroFloatingText] = useState('');
  const [heroProfileVideoUrl, setHeroProfileVideoUrl] = useState('');

  const [aboutBadge, setAboutBadge] = useState('');
  const [aboutTitle, setAboutTitle] = useState('');
  const [aboutDescription, setAboutDescription] = useState('');
  const [aboutImageUrl, setAboutImageUrl] = useState<string | null>(null);

  const [advantagesBadge, setAdvantagesBadge] = useState('');
  const [advantagesTitle, setAdvantagesTitle] = useState('');
  const [advantagesSubtitle, setAdvantagesSubtitle] = useState('');
  const [featuredBadge, setFeaturedBadge] = useState('');
  const [featuredTitle, setFeaturedTitle] = useState('');
  const [testimonialsBadge, setTestimonialsBadge] = useState('');
  const [testimonialsTitle, setTestimonialsTitle] = useState('');
  const [testimonialsSubtitle, setTestimonialsSubtitle] = useState('');
  const [faqBadge, setFaqBadge] = useState('');
  const [faqTitle, setFaqTitle] = useState('');
  const [faqSubtitle, setFaqSubtitle] = useState('');

  const [catalogBannerTitle, setCatalogBannerTitle] = useState('');
  const [catalogBannerSubtitle, setCatalogBannerSubtitle] = useState('');
  const [catalogBannerImageUrl, setCatalogBannerImageUrl] = useState<string | null>(null);
  const [catalogBannerOverlayOpacity, setCatalogBannerOverlayOpacity] = useState(78);
  const [sidebarPromoTitle, setSidebarPromoTitle] = useState('');
  const [sidebarPromoSubtitle, setSidebarPromoSubtitle] = useState('');
  const [sidebarPromoImageUrl, setSidebarPromoImageUrl] = useState<string | null>(null);
  const [sidebarPromoUrl, setSidebarPromoUrl] = useState('');
  const [bottomCtaTitle, setBottomCtaTitle] = useState('');
  const [bottomCtaSubtitle, setBottomCtaSubtitle] = useState('');
  const [bottomCtaImageUrl, setBottomCtaImageUrl] = useState<string | null>(null);
  const [bottomCtaButtonLabel, setBottomCtaButtonLabel] = useState('');

  // Modular CMS Item modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CmsItemRow | null>(null);
  const [itemType, setItemType] = useState<'PILLAR' | 'ADVANTAGE' | 'FAQ' | 'TESTIMONIAL'>('FAQ');
  const [itemTitle, setItemTitle] = useState('');
  const [itemSubtitle, setItemSubtitle] = useState('');
  const [itemContent, setItemContent] = useState('');
  const [itemImageUrl, setItemImageUrl] = useState<string | null>(null);
  const [itemIcon, setItemIcon] = useState('Sprout');
  const [itemRating, setItemRating] = useState(5);
  const [itemFeatured, setItemFeatured] = useState(true);
  const [itemSortOrder, setItemSortOrder] = useState(0);
  const [itemActive, setItemActive] = useState(true);
  const [deleteTargetItem, setDeleteTargetItem] = useState<CmsItemRow | null>(null);

  // Menu modal state
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [editingMenu, setEditingMenu] = useState<CmsMenuRow | null>(null);
  const [menuLocation, setMenuLocation] = useState<'HEADER' | 'FOOTER_MENU' | 'FOOTER_INFO'>(
    'HEADER',
  );
  const [menuLabel, setMenuLabel] = useState('');
  const [menuTargetUrl, setMenuTargetUrl] = useState('');
  const [menuSortOrder, setMenuSortOrder] = useState(0);
  const [menuActive, setMenuActive] = useState(true);
  const [deleteTargetMenu, setDeleteTargetMenu] = useState<CmsMenuRow | null>(null);

  // Page modal state
  const [pageModalOpen, setPageModalOpen] = useState(false);
  const [editingPage, setEditingPage] = useState<CmsPageRow | null>(null);
  const [pageTitle, setPageTitle] = useState('');
  const [pageSlug, setPageSlug] = useState('');
  const [pageContent, setPageContent] = useState('');
  const [pageMenuGroup, setPageMenuGroup] = useState<'NAVBAR' | 'FOOTER_INFO' | 'HIDDEN'>(
    'FOOTER_INFO',
  );
  const [pageSortOrder, setPageSortOrder] = useState(0);
  const [pagePublished, setPagePublished] = useState(true);
  const [deleteTargetPage, setDeleteTargetPage] = useState<CmsPageRow | null>(null);

  // Product review moderation state
  const [reviewStatusFilter, setReviewStatusFilter] = useState('');
  const [reviewHomeFilter, setReviewHomeFilter] = useState<'all' | 'home'>('all');
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [revProductId, setRevProductId] = useState('');
  const [revName, setRevName] = useState('');
  const [revDisplayMode, setRevDisplayMode] = useState<'INITIAL' | 'FULL'>('INITIAL');
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState('');
  const [revVerified, setRevVerified] = useState(false);
  const [revStatus, setRevStatus] = useState<'PENDING' | 'APPROVED' | 'HIDDEN'>('APPROVED');
  const [deleteTargetReview, setDeleteTargetReview] = useState<CmsReviewRow | null>(null);
  const settingsTempUrlsRef = useRef<Set<string>>(new Set());
  const itemTempUrlsRef = useRef<Set<string>>(new Set());

  const discardItemTempUrls = () => {
    for (const url of itemTempUrlsRef.current) {
      void cleanupTempMediaUrl('/api/cms/media', url);
    }
    itemTempUrlsRef.current.clear();
  };

  useEffect(() => {
    return () => {
      for (const url of settingsTempUrlsRef.current) {
        void cleanupTempMediaUrl('/api/cms/media', url);
      }
      settingsTempUrlsRef.current.clear();
      for (const url of itemTempUrlsRef.current) {
        void cleanupTempMediaUrl('/api/cms/media', url);
      }
      itemTempUrlsRef.current.clear();
    };
  }, []);

  const settingsQuery = useQuery({
    queryKey: ['cms-settings'],
    queryFn: () => apiFetch<{ item: CmsSettingsRow | null }>('/api/cms/settings'),
  });

  const itemsQuery = useQuery({
    queryKey: ['cms-items'],
    queryFn: () => apiFetch<{ items: CmsItemRow[] }>('/api/cms/items'),
  });

  const menusQuery = useQuery({
    queryKey: ['cms-menus'],
    queryFn: () => apiFetch<{ items: CmsMenuRow[] }>('/api/cms/menus'),
  });

  const pagesQuery = useQuery({
    queryKey: ['cms-pages'],
    queryFn: () => apiFetch<{ items: CmsPageRow[] }>('/api/cms/pages'),
  });

  const reviewsQuery = useQuery({
    queryKey: ['cms-reviews', reviewStatusFilter, reviewHomeFilter, reviewSearch],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (reviewStatusFilter) qs.set('status', reviewStatusFilter);
      if (reviewHomeFilter === 'home') qs.set('homeOnly', 'true');
      if (reviewSearch.trim()) qs.set('search', reviewSearch.trim());
      return apiFetch<{ items: CmsReviewRow[] }>(`/api/cms/reviews?${qs.toString()}`);
    },
  });

  const homeReviewsQuery = useQuery({
    queryKey: ['cms-reviews-home'],
    queryFn: () => apiFetch<{ items: CmsReviewRow[] }>('/api/cms/reviews?homeOnly=true'),
  });

  const productOptionsQuery = useQuery({
    queryKey: ['cms-review-products'],
    enabled: activeTab === 'reviews' || reviewModalOpen,
    queryFn: () => apiFetch<{ items: ProductOptionRow[] }>('/api/products'),
  });

  useEffect(() => {
    const s = settingsQuery.data?.item;
    if (!s) return;
    setSiteName(s.siteName ?? '');
    setTagline(s.tagline ?? '');
    setLogoUrl(s.logoUrl ?? null);
    setWhatsappAdmin(s.whatsappAdmin ?? '');
    setEmail(s.email ?? '');
    setOpeningHours(s.openingHours ?? '');
    setCopyrightText(s.copyrightText ?? '');
    setStoreAddress(s.storeAddress ?? '');
    const socials = s.socialLinksJson ?? {};
    setYoutubeUrl(socials['youtube'] ?? '');
    setInstagramUrl(socials['instagram'] ?? '');
    setFacebookUrl(socials['facebook'] ?? '');
    setTiktokUrl(socials['tiktok'] ?? '');

    setHeroBadge(s.heroBadge ?? '');
    setHeroTitle(s.heroTitle ?? '');
    setHeroSubtitle(s.heroSubtitle ?? '');
    setHeroImageUrl(s.heroImageUrl ?? null);
    setHeroBackgroundImageUrl(s.heroBackgroundImageUrl ?? null);
    setHeroOverlayOpacity(s.heroOverlayOpacity ?? 78);
    setHeroFloatingText(s.heroFloatingText ?? '');
    setHeroProfileVideoUrl(s.heroProfileVideoUrl ?? '');

    setAboutBadge(s.aboutBadge ?? '');
    setAboutTitle(s.aboutTitle ?? '');
    setAboutDescription(s.aboutDescription ?? '');
    setAboutImageUrl(s.aboutImageUrl ?? null);

    setAdvantagesBadge(s.advantagesBadge ?? '');
    setAdvantagesTitle(s.advantagesTitle ?? '');
    setAdvantagesSubtitle(s.advantagesSubtitle ?? '');
    setFeaturedBadge(s.featuredBadge ?? '');
    setFeaturedTitle(s.featuredTitle ?? '');
    setTestimonialsBadge(s.testimonialsBadge ?? '');
    setTestimonialsTitle(s.testimonialsTitle ?? '');
    setTestimonialsSubtitle(s.testimonialsSubtitle ?? '');
    setFaqBadge(s.faqBadge ?? '');
    setFaqTitle(s.faqTitle ?? '');
    setFaqSubtitle(s.faqSubtitle ?? '');

    setCatalogBannerTitle(s.catalogBannerTitle ?? '');
    setCatalogBannerSubtitle(s.catalogBannerSubtitle ?? '');
    setCatalogBannerImageUrl(s.catalogBannerImageUrl ?? null);
    setCatalogBannerOverlayOpacity(s.catalogBannerOverlayOpacity ?? 78);
    setSidebarPromoTitle(s.sidebarPromoTitle ?? '');
    setSidebarPromoSubtitle(s.sidebarPromoSubtitle ?? '');
    setSidebarPromoImageUrl(s.sidebarPromoImageUrl ?? null);
    setSidebarPromoUrl(s.sidebarPromoUrl ?? '');
    setBottomCtaTitle(s.bottomCtaTitle ?? '');
    setBottomCtaSubtitle(s.bottomCtaSubtitle ?? '');
    setBottomCtaImageUrl(s.bottomCtaImageUrl ?? null);
    setBottomCtaButtonLabel(s.bottomCtaButtonLabel ?? '');
  }, [settingsQuery.data]);

  const saveSettingsMutation = useMutation({
    mutationFn: () => {
      const socialLinks: Record<string, string> = {};
      if (youtubeUrl.trim()) socialLinks['youtube'] = youtubeUrl.trim();
      if (instagramUrl.trim()) socialLinks['instagram'] = instagramUrl.trim();
      if (facebookUrl.trim()) socialLinks['facebook'] = facebookUrl.trim();
      if (tiktokUrl.trim()) socialLinks['tiktok'] = tiktokUrl.trim();

      return apiFetch('/api/cms/settings', {
        method: 'PUT',
        body: JSON.stringify({
          siteName: siteName.trim() || 'Unit Bisnis Bibit Sawit & Pupuk',
          tagline: tagline.trim() || null,
          logoUrl,
          whatsappAdmin: whatsappAdmin.trim() || '628110000001',
          email: email.trim() || null,
          storeAddress: storeAddress.trim() || null,
          openingHours: openingHours.trim() || null,
          copyrightText: copyrightText.trim() || null,
          heroBadge: heroBadge.trim() || null,
          heroTitle: heroTitle.trim() || 'Bibit Sawit Unggul & Pupuk Asli',
          heroSubtitle: heroSubtitle.trim() || null,
          heroImageUrl,
          heroBackgroundImageUrl,
          heroOverlayOpacity,
          heroFloatingText: heroFloatingText.trim() || null,
          heroProfileVideoUrl: heroProfileVideoUrl.trim() || null,
          aboutBadge: aboutBadge.trim() || null,
          aboutTitle: aboutTitle.trim() || null,
          aboutDescription: aboutDescription.trim() || null,
          aboutImageUrl,
          advantagesBadge: advantagesBadge.trim() || null,
          advantagesTitle: advantagesTitle.trim() || null,
          advantagesSubtitle: advantagesSubtitle.trim() || null,
          featuredBadge: featuredBadge.trim() || null,
          featuredTitle: featuredTitle.trim() || null,
          testimonialsBadge: testimonialsBadge.trim() || null,
          testimonialsTitle: testimonialsTitle.trim() || null,
          testimonialsSubtitle: testimonialsSubtitle.trim() || null,
          faqBadge: faqBadge.trim() || null,
          faqTitle: faqTitle.trim() || null,
          faqSubtitle: faqSubtitle.trim() || null,
          catalogBannerTitle: catalogBannerTitle.trim() || null,
          catalogBannerSubtitle: catalogBannerSubtitle.trim() || null,
          catalogBannerImageUrl,
          catalogBannerOverlayOpacity,
          sidebarPromoTitle: sidebarPromoTitle.trim() || null,
          sidebarPromoSubtitle: sidebarPromoSubtitle.trim() || null,
          sidebarPromoImageUrl,
          sidebarPromoUrl: sidebarPromoUrl.trim() || null,
          bottomCtaTitle: bottomCtaTitle.trim() || null,
          bottomCtaSubtitle: bottomCtaSubtitle.trim() || null,
          bottomCtaImageUrl,
          bottomCtaButtonLabel: bottomCtaButtonLabel.trim() || null,
          highlights: [],
          socialLinks,
        }),
      });
    },
    onSuccess: async () => {
      settingsTempUrlsRef.current.clear();
      setFeedback({ tone: 'success', msg: 'Pengaturan etalase CMS berhasil disimpan.' });
      await queryClient.invalidateQueries({ queryKey: ['cms-settings'] });
      await queryClient.invalidateQueries({ queryKey: ['public-home'] });
      await queryClient.invalidateQueries({ queryKey: ['public-layout'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan pengaturan CMS.',
      });
    },
  });

  const saveItemMutation = useMutation({
    mutationFn: () => {
      const payload = {
        itemType,
        title: itemTitle.trim(),
        subtitle: itemSubtitle.trim() || null,
        content: itemContent.trim(),
        imageUrl: itemImageUrl,
        icon: itemType === 'PILLAR' || itemType === 'ADVANTAGE' ? itemIcon : null,
        rating: itemType === 'TESTIMONIAL' ? itemRating : 5,
        isFeatured: itemFeatured,
        sortOrder: itemSortOrder,
        isActive: itemActive,
      };
      if (editingItem) {
        return apiFetch(`/api/cms/items/${editingItem.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/cms/items', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      itemTempUrlsRef.current.clear();
      setModalError(null);
      setItemModalOpen(false);
      setFeedback({ tone: 'success', msg: 'Konten CMS berhasil disimpan.' });
      await queryClient.invalidateQueries({ queryKey: ['cms-items'] });
      await queryClient.invalidateQueries({ queryKey: ['public-home'] });
    },
    onError: (err) => {
      setModalError(err instanceof ApiClientError ? err.message : 'Gagal menyimpan item CMS.');
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/cms/items/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteTargetItem(null);
      await queryClient.invalidateQueries({ queryKey: ['cms-items'] });
      await queryClient.invalidateQueries({ queryKey: ['public-home'] });
    },
  });

  const saveMenuMutation = useMutation({
    mutationFn: () => {
      const payload = {
        location: menuLocation,
        label: menuLabel.trim(),
        targetUrl: menuTargetUrl.trim(),
        sortOrder: menuSortOrder,
        isActive: menuActive,
      };
      if (editingMenu) {
        return apiFetch(`/api/cms/menus/${editingMenu.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/cms/menus', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      setModalError(null);
      setMenuModalOpen(false);
      setFeedback({ tone: 'success', msg: 'Menu navigasi berhasil disimpan.' });
      await queryClient.invalidateQueries({ queryKey: ['cms-menus'] });
      await queryClient.invalidateQueries({ queryKey: ['public-layout'] });
    },
    onError: (err) => {
      setModalError(err instanceof ApiClientError ? err.message : 'Gagal menyimpan menu.');
    },
  });

  const deleteMenuMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/cms/menus/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteTargetMenu(null);
      await queryClient.invalidateQueries({ queryKey: ['cms-menus'] });
      await queryClient.invalidateQueries({ queryKey: ['public-layout'] });
    },
  });

  const savePageMutation = useMutation({
    mutationFn: () => {
      const payload = {
        slug: pageSlug.trim().toLowerCase(),
        title: pageTitle.trim(),
        content: pageContent.trim(),
        menuGroup: pageMenuGroup,
        sortOrder: pageSortOrder,
        isPublished: pagePublished,
      };
      if (editingPage) {
        return apiFetch(`/api/cms/pages/${editingPage.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/cms/pages', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      setModalError(null);
      setPageModalOpen(false);
      setFeedback({ tone: 'success', msg: 'Halaman informasi berhasil disimpan.' });
      await queryClient.invalidateQueries({ queryKey: ['cms-pages'] });
      await queryClient.invalidateQueries({ queryKey: ['public-layout'] });
    },
    onError: (err) => {
      setModalError(err instanceof ApiClientError ? err.message : 'Gagal menyimpan halaman.');
    },
  });

  const deletePageMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/cms/pages/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteTargetPage(null);
      await queryClient.invalidateQueries({ queryKey: ['cms-pages'] });
      await queryClient.invalidateQueries({ queryKey: ['public-layout'] });
    },
  });

  const pendingReviewsCountQuery = useQuery({
    queryKey: ['admin-pending-reviews-count'],
    staleTime: 30_000,
    queryFn: () => apiFetch<{ pendingCount: number }>('/api/cms/reviews/pending-count'),
  });

  const createReviewMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/cms/reviews', {
        method: 'POST',
        body: JSON.stringify({
          productId: revProductId,
          reviewerName: revName.trim(),
          displayNameMode: revDisplayMode,
          rating: revRating,
          comment: revComment.trim(),
          isVerifiedBuyer: revVerified,
          status: revStatus,
        }),
      }),
    onSuccess: async () => {
      setModalError(null);
      setReviewModalOpen(false);
      setFeedback({ tone: 'success', msg: 'Ulasan produk berhasil ditambahkan.' });
      await queryClient.invalidateQueries({ queryKey: ['cms-reviews'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-pending-reviews-count'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['public-products'] });
      await queryClient.invalidateQueries({ queryKey: ['public-home'] });
    },
    onError: (err) => {
      setModalError(err instanceof ApiClientError ? err.message : 'Gagal menyimpan ulasan.');
    },
  });

  const moderateReviewMutation = useMutation({
    mutationFn: (payload: { id: string; status: 'PENDING' | 'APPROVED' | 'HIDDEN' }) =>
      apiFetch(`/api/cms/reviews/${payload.id}/moderate`, {
        method: 'PATCH',
        body: JSON.stringify({ status: payload.status }),
      }),
    onSuccess: async (_data, vars) => {
      setFeedback({
        tone: 'success',
        msg:
          vars.status === REVIEW_STATUS.Approved
            ? 'Ulasan disetujui dan sekarang tampil di halaman detail produk.'
            : 'Ulasan berhasil disembunyikan dari etalase publik.',
      });
      await queryClient.invalidateQueries({ queryKey: ['cms-reviews'] });
      await queryClient.invalidateQueries({ queryKey: ['cms-reviews-home'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-pending-reviews-count'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['public-products'] });
      await queryClient.invalidateQueries({ queryKey: ['public-home'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal memperbarui status ulasan.',
      });
    },
  });

  const toggleHomeFeaturedMutation = useMutation({
    mutationFn: (payload: { id: string; showOnHome: boolean }) =>
      apiFetch(`/api/cms/reviews/${payload.id}/home-featured`, {
        method: 'PATCH',
        body: JSON.stringify({ showOnHome: payload.showOnHome }),
      }),
    onSuccess: async (_res, variables) => {
      setFeedback({
        tone: 'success',
        msg: variables.showOnHome
          ? 'Ulasan dipilih untuk tampil di Testimoni Beranda.'
          : 'Ulasan dilepas dari Testimoni Beranda.',
      });
      await queryClient.invalidateQueries({ queryKey: ['cms-reviews'] });
      await queryClient.invalidateQueries({ queryKey: ['cms-reviews-home'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-pending-reviews-count'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['public-home'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg:
          err instanceof ApiClientError
            ? err.message
            : 'Gagal memperbarui pilihan testimoni beranda.',
      });
    },
  });

  const deleteReviewMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/cms/reviews/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteTargetReview(null);
      setFeedback({ tone: 'success', msg: 'Ulasan produk telah dihapus.' });
      await queryClient.invalidateQueries({ queryKey: ['cms-reviews'] });
      await queryClient.invalidateQueries({ queryKey: ['cms-reviews-home'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-pending-reviews-count'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['public-products'] });
      await queryClient.invalidateQueries({ queryKey: ['public-home'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menghapus ulasan.',
      });
    },
  });

  const openCreateReviewModal = () => {
    setModalError(null);
    const firstProdId = productOptionsQuery.data?.items[0]?.id ?? '';
    setRevProductId(firstProdId);
    setRevName('');
    setRevDisplayMode('INITIAL');
    setRevRating(5);
    setRevComment('');
    setRevVerified(false);
    setRevStatus('APPROVED');
    setReviewModalOpen(true);
  };

  const openCreateItemModal = (type: 'PILLAR' | 'ADVANTAGE' | 'FAQ' | 'TESTIMONIAL') => {
    setModalError(null);
    setEditingItem(null);
    setItemType(type);
    setItemTitle('');
    setItemSubtitle('');
    setItemContent('');
    setItemImageUrl(null);
    setItemIcon('Sprout');
    setItemRating(5);
    setItemFeatured(true);
    setItemSortOrder(0);
    setItemActive(true);
    setItemModalOpen(true);
  };

  const openEditItemModal = (row: CmsItemRow) => {
    setModalError(null);
    setEditingItem(row);
    setItemType(row.itemType);
    setItemTitle(row.title);
    setItemSubtitle(row.subtitle ?? '');
    setItemContent(row.content);
    setItemImageUrl(row.imageUrl ?? null);
    setItemIcon(row.icon ?? 'Sprout');
    setItemRating(row.rating ?? 5);
    setItemFeatured(row.isFeatured);
    setItemSortOrder(row.sortOrder);
    setItemActive(row.isActive);
    setItemModalOpen(true);
  };

  const openCreateMenuModal = () => {
    setModalError(null);
    setEditingMenu(null);
    setMenuLocation('HEADER');
    setMenuLabel('');
    setMenuTargetUrl('');
    setMenuSortOrder(0);
    setMenuActive(true);
    setMenuModalOpen(true);
  };

  const openEditMenuModal = (row: CmsMenuRow) => {
    setModalError(null);
    setEditingMenu(row);
    setMenuLocation(row.location);
    setMenuLabel(row.label);
    setMenuTargetUrl(row.targetUrl);
    setMenuSortOrder(row.sortOrder);
    setMenuActive(row.isActive);
    setMenuModalOpen(true);
  };

  const openCreatePageModal = () => {
    setModalError(null);
    setEditingPage(null);
    setPageTitle('');
    setPageSlug('');
    setPageContent('');
    setPageMenuGroup('FOOTER_INFO');
    setPageSortOrder(0);
    setPagePublished(true);
    setPageModalOpen(true);
  };

  const openEditPageModal = (row: CmsPageRow) => {
    setModalError(null);
    setEditingPage(row);
    setPageTitle(row.title);
    setPageSlug(row.slug);
    setPageContent(row.content);
    setPageMenuGroup(row.menuGroup);
    setPageSortOrder(row.sortOrder);
    setPagePublished(row.isPublished);
    setPageModalOpen(true);
  };

  const handleSaveSettings = (e: FormEvent) => {
    e.preventDefault();
    saveSettingsMutation.mutate();
  };

  const allItems = itemsQuery.data?.items ?? [];
  const pillars = allItems.filter((i) => i.itemType === CMS_ITEM_TYPE.Pillar);
  const advantages = allItems.filter((i) => i.itemType === CMS_ITEM_TYPE.Advantage);
  const faqs = allItems.filter((i) => i.itemType === CMS_ITEM_TYPE.Faq);
  const menus = menusQuery.data?.items ?? [];
  const pages = pagesQuery.data?.items ?? [];
  const reviews = reviewsQuery.data?.items ?? [];
  const homeFeaturedReviews = homeReviewsQuery.data?.items ?? [];
  const pendingReviewCount =
    pendingReviewsCountQuery.data?.pendingCount ??
    reviews.filter((r) => r.status === REVIEW_STATUS.Pending).length;

  const previewHeroImg = heroBackgroundImageUrl || heroImageUrl;

  return (
    <div className="space-y-4">
      <PageHeader
        title="CMS Etalase Web Publik"
        description="Kelola lengkap identitas toko, hero banner, pilar keunggulan, testimoni, FAQ, moderasi ulasan produk, menu navigasi, hingga halaman informasi publik."
      />

      {feedback ? (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.msg}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      <SegmentedTabs
        value={activeTab}
        onChange={handleTabChange}
        ariaLabel="Navigasi Pengaturan CMS Etalase"
        items={[
          { id: 'identity', label: 'Identitas', icon: Globe },
          { id: 'hero', label: 'Hero & Heading', icon: LayoutTemplate },
          { id: 'banners', label: 'Banner & CTA', icon: Megaphone },
          {
            id: 'pillars',
            label: 'Pilar & Keunggulan',
            icon: Sparkles,
            badge: pillars.length + advantages.length,
          },
          {
            id: 'engagement',
            label: 'Testimoni & FAQ',
            icon: HelpCircle,
            badge: homeFeaturedReviews.length + faqs.length,
          },
          {
            id: 'reviews',
            label: 'Ulasan Produk',
            icon: MessageSquareQuote,
            badge: pendingReviewCount > 0 ? pendingReviewCount : reviews.length,
          },
          {
            id: 'navigation',
            label: 'Menu & Halaman',
            icon: FileText,
            badge: menus.length + pages.length,
          },
        ]}
      />

      {/* Tab 1: Identitas, WhatsApp & Sosmed */}
      {activeTab === 'identity' ? (
        <Card className="overflow-hidden p-0">
          <form onSubmit={handleSaveSettings}>
            <div className="divide-y divide-border">
              {/* Section 1: Profil & Branding */}
              <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12 lg:gap-8">
                <div className="space-y-1 lg:col-span-4">
                  <h2 className="text-sm font-semibold text-foreground">Profil &amp; Branding</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Identitas utama toko yang tampil pada header, halaman beranda, dan footer
                    etalase publik.
                  </p>
                </div>
                <div className="space-y-4 lg:col-span-8">
                  <ImageUploader
                    label="Logo Toko"
                    variant="logo"
                    uploadEndpoint="/api/cms/upload"
                    deleteEndpoint="/api/cms/media"
                    folder="branding"
                    value={logoUrl}
                    onChange={setLogoUrl}
                    onTrackTempUrl={(url) => settingsTempUrlsRef.current.add(url)}
                    onUploadError={(msg) => setFeedback({ tone: 'danger', msg })}
                    uploadButtonLabel="Ganti Logo"
                    emptyStateLabel="Unggah Logo"
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="cms-site-name">Nama Toko / Etalase</Label>
                      <Input
                        id="cms-site-name"
                        required
                        value={siteName}
                        onChange={(e) => setSiteName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cms-tagline">Tagline Singkat</Label>
                      <Input
                        id="cms-tagline"
                        value={tagline}
                        onChange={(e) => setTagline(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cms-copyright">Teks Copyright Footer</Label>
                    <Input
                      id="cms-copyright"
                      value={copyrightText}
                      onChange={(e) => setCopyrightText(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Kontak & Operasional */}
              <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12 lg:gap-8">
                <div className="space-y-1 lg:col-span-4">
                  <h2 className="text-sm font-semibold text-foreground">
                    Kontak &amp; Operasional
                  </h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Nomor WhatsApp dipakai otomatis untuk tombol pemesanan katalog publik dan
                    konsultasi pelanggan.
                  </p>
                </div>
                <div className="space-y-4 lg:col-span-8">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="cms-wa">Nomor WhatsApp Admin</Label>
                      <Input
                        id="cms-wa"
                        required
                        placeholder="62811xxxxxxxx"
                        value={whatsappAdmin}
                        onChange={(e) => setWhatsappAdmin(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cms-email">Email Toko</Label>
                      <Input
                        id="cms-email"
                        type="email"
                        placeholder="admin@toko.id"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cms-hours">Jam Operasional</Label>
                    <Input
                      id="cms-hours"
                      placeholder="Senin - Sabtu, 08:00 - 17:00 WIB"
                      value={openingHours}
                      onChange={(e) => setOpeningHours(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cms-address">Alamat Toko Lengkap</Label>
                    <Input
                      id="cms-address"
                      value={storeAddress}
                      onChange={(e) => setStoreAddress(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Sosial Media */}
              <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12 lg:gap-8">
                <div className="space-y-1 lg:col-span-4">
                  <h2 className="text-sm font-semibold text-foreground">Sosial Media</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Tautan kanal resmi toko di footer website. Kosongkan bila tidak digunakan.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
                  <div className="space-y-1.5">
                    <Label htmlFor="cms-yt">YouTube</Label>
                    <Input
                      id="cms-yt"
                      placeholder="https://youtube.com/..."
                      value={youtubeUrl}
                      onChange={(e) => setYoutubeUrl(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cms-ig">Instagram</Label>
                    <Input
                      id="cms-ig"
                      placeholder="https://instagram.com/..."
                      value={instagramUrl}
                      onChange={(e) => setInstagramUrl(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cms-fb">Facebook</Label>
                    <Input
                      id="cms-fb"
                      placeholder="https://facebook.com/..."
                      value={facebookUrl}
                      onChange={(e) => setFacebookUrl(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cms-tt">TikTok</Label>
                    <Input
                      id="cms-tt"
                      placeholder="https://tiktok.com/..."
                      value={tiktokUrl}
                      onChange={(e) => setTiktokUrl(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/25 px-5 py-3.5 sm:px-6">
              <p className="text-[11px] text-muted-foreground">
                Perubahan langsung disinkronkan ke etalase publik dan identitas nota.
              </p>
              <Button type="submit" size="sm" disabled={saveSettingsMutation.isPending}>
                {saveSettingsMutation.isPending ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {/* Tab 2: Hero & Heading Beranda */}
      {activeTab === 'hero' ? (
        <Card className="overflow-hidden p-0">
          <form onSubmit={handleSaveSettings}>
            <div className="divide-y divide-border">
              {/* Hero Banner */}
              <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12 lg:gap-8">
                <div className="space-y-1 lg:col-span-4">
                  <h2 className="text-sm font-semibold text-foreground">Hero Banner Beranda</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Atur judul utama, gambar latar, dan kepekatan overlay pada bagian pembuka
                    halaman depan.
                  </p>
                </div>
                <div className="space-y-4 lg:col-span-8">
                  {previewHeroImg ? (
                    <div className="relative overflow-hidden rounded-lg border border-border">
                      <img
                        src={resolveApiUrl(previewHeroImg)}
                        alt="Preview Hero"
                        className="h-40 w-full object-cover"
                      />
                      <div
                        className="absolute inset-0 flex flex-col justify-end p-4"
                        style={{
                          background: buildBannerOverlayGradient(heroOverlayOpacity),
                        }}
                      >
                        {heroBadge ? (
                          <span className="mb-1 inline-block w-fit rounded bg-lime-500/20 px-2 py-0.5 text-[10px] font-semibold text-lime-200">
                            {heroBadge}
                          </span>
                        ) : null}
                        <p className="line-clamp-1 text-sm font-bold text-white">
                          {heroTitle || 'Judul Utama Hero'}
                        </p>
                        <p className="line-clamp-1 text-[11px] text-emerald-100/85">
                          {heroSubtitle || 'Subjudul Hero'}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Badge Hero</Label>
                      <Input
                        value={heroBadge}
                        onChange={(e) => setHeroBadge(e.target.value)}
                        placeholder="Bibit Sawit Terukur Umur & Pupuk Resmi"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Teks Kartu Melayang</Label>
                      <Input
                        value={heroFloatingText}
                        onChange={(e) => setHeroFloatingText(e.target.value)}
                        placeholder="Stok Real-Time Terukur Batch"
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label>Judul Utama Hero</Label>
                      <Input
                        required
                        value={heroTitle}
                        onChange={(e) => setHeroTitle(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label>Subjudul Hero</Label>
                      <Input
                        value={heroSubtitle}
                        onChange={(e) => setHeroSubtitle(e.target.value)}
                      />
                    </div>
                    <ImageUploader
                      label="Gambar Hero Utama (Visual)"
                      uploadEndpoint="/api/cms/upload"
                      deleteEndpoint="/api/cms/media"
                      folder="hero"
                      value={heroImageUrl}
                      onChange={setHeroImageUrl}
                      onTrackTempUrl={(url) => settingsTempUrlsRef.current.add(url)}
                      onUploadError={(msg) => setFeedback({ tone: 'danger', msg })}
                    />
                    <ImageUploader
                      label="Gambar Latar Penuh Hero"
                      helperText="Menjadi latar penuh Hero dengan efek overlay gelap."
                      uploadEndpoint="/api/cms/upload"
                      deleteEndpoint="/api/cms/media"
                      folder="hero-bg"
                      value={heroBackgroundImageUrl}
                      onChange={setHeroBackgroundImageUrl}
                      onTrackTempUrl={(url) => settingsTempUrlsRef.current.add(url)}
                      onUploadError={(msg) => setFeedback({ tone: 'danger', msg })}
                    />
                    <BannerOverlaySliderField
                      label="Kepekatan Overlay Banner"
                      value={heroOverlayOpacity}
                      onChange={setHeroOverlayOpacity}
                      ariaLabel="Kepekatan overlay warna banner beranda"
                    />
                    <div className="space-y-1.5">
                      <Label>URL Video Profil</Label>
                      <Input
                        placeholder="https://youtube.com/watch?v=..."
                        value={heroProfileVideoUrl}
                        onChange={(e) => setHeroProfileVideoUrl(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Blok Tentang Kami */}
              <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12 lg:gap-8">
                <div className="space-y-1 lg:col-span-4">
                  <h2 className="text-sm font-semibold text-foreground">Blok Tentang Kami</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Ringkasan profil singkat dan foto showcase yang tampil di samping statistik
                    beranda.
                  </p>
                </div>
                <div className="space-y-4 lg:col-span-8">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Badge Profil</Label>
                      <Input
                        value={aboutBadge}
                        onChange={(e) => setAboutBadge(e.target.value)}
                        placeholder="Tentang Kami"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Judul Profil</Label>
                      <Input value={aboutTitle} onChange={(e) => setAboutTitle(e.target.value)} />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Deskripsi Singkat</Label>
                    <Input
                      value={aboutDescription}
                      onChange={(e) => setAboutDescription(e.target.value)}
                    />
                  </div>
                  <ImageUploader
                    label="Foto Showcase Profil Beranda"
                    uploadEndpoint="/api/cms/upload"
                    deleteEndpoint="/api/cms/media"
                    folder="about"
                    value={aboutImageUrl}
                    onChange={setAboutImageUrl}
                    onTrackTempUrl={(url) => settingsTempUrlsRef.current.add(url)}
                    onUploadError={(msg) => setFeedback({ tone: 'danger', msg })}
                  />
                </div>
              </div>

              {/* Heading Section Beranda */}
              <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12 lg:gap-8">
                <div className="space-y-1 lg:col-span-4">
                  <h2 className="text-sm font-semibold text-foreground">Heading Section Beranda</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Label badge, judul, dan subjudul untuk bagian Keunggulan, Produk Unggulan,
                    Testimoni, dan FAQ.
                  </p>
                </div>
                <div className="space-y-5 lg:col-span-8">
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Badge Keunggulan</Label>
                      <Input
                        value={advantagesBadge}
                        onChange={(e) => setAdvantagesBadge(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Judul Keunggulan</Label>
                      <Input
                        value={advantagesTitle}
                        onChange={(e) => setAdvantagesTitle(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label>Subjudul Keunggulan</Label>
                      <Input
                        value={advantagesSubtitle}
                        onChange={(e) => setAdvantagesSubtitle(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid gap-3.5 border-t border-border/60 pt-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Badge Produk Unggulan</Label>
                      <Input
                        value={featuredBadge}
                        onChange={(e) => setFeaturedBadge(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Judul Produk Unggulan</Label>
                      <Input
                        value={featuredTitle}
                        onChange={(e) => setFeaturedTitle(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid gap-3.5 border-t border-border/60 pt-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Badge Testimoni</Label>
                      <Input
                        value={testimonialsBadge}
                        onChange={(e) => setTestimonialsBadge(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Judul Testimoni</Label>
                      <Input
                        value={testimonialsTitle}
                        onChange={(e) => setTestimonialsTitle(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label>Subjudul Testimoni</Label>
                      <Input
                        value={testimonialsSubtitle}
                        onChange={(e) => setTestimonialsSubtitle(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid gap-3.5 border-t border-border/60 pt-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Badge FAQ</Label>
                      <Input value={faqBadge} onChange={(e) => setFaqBadge(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Judul FAQ</Label>
                      <Input value={faqTitle} onChange={(e) => setFaqTitle(e.target.value)} />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label>Subjudul FAQ</Label>
                      <Input value={faqSubtitle} onChange={(e) => setFaqSubtitle(e.target.value)} />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-border bg-muted/25 px-5 py-3.5 sm:px-6">
              <Button type="submit" size="sm" disabled={saveSettingsMutation.isPending}>
                {saveSettingsMutation.isPending ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {/* Tab 3: Banner Katalog & CTA Bawah */}
      {activeTab === 'banners' ? (
        <Card className="overflow-hidden p-0">
          <form onSubmit={handleSaveSettings}>
            <div className="divide-y divide-border">
              {/* Banner Halaman Katalog */}
              <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12 lg:gap-8">
                <div className="space-y-1 lg:col-span-4">
                  <h2 className="text-sm font-semibold text-foreground">Banner Halaman Katalog</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Header visual yang muncul di bagian atas halaman katalog produk.
                  </p>
                </div>
                <div className="space-y-4 lg:col-span-8">
                  {catalogBannerImageUrl ? (
                    <div className="relative overflow-hidden rounded-lg border border-border bg-[#0d2616]">
                      <img
                        src={resolveApiUrl(catalogBannerImageUrl)}
                        alt="Preview Banner Katalog"
                        className="h-32 w-full object-cover"
                      />
                      <div
                        className="absolute inset-0 flex flex-col justify-center p-4"
                        style={{
                          background: buildBannerOverlayGradient(catalogBannerOverlayOpacity),
                        }}
                      >
                        <p className="line-clamp-1 text-sm font-bold text-white">
                          {catalogBannerTitle || 'Katalog Bibit Sawit & Pupuk Resmi'}
                        </p>
                        <p className="line-clamp-1 text-[11px] text-emerald-100/85">
                          {catalogBannerSubtitle ||
                            'Cek ketersediaan stok live dan kirim rincian pesanan langsung via WhatsApp Admin.'}
                        </p>
                      </div>
                    </div>
                  ) : null}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Judul Banner Katalog</Label>
                      <Input
                        value={catalogBannerTitle}
                        onChange={(e) => setCatalogBannerTitle(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Subjudul Banner Katalog</Label>
                      <Input
                        value={catalogBannerSubtitle}
                        onChange={(e) => setCatalogBannerSubtitle(e.target.value)}
                      />
                    </div>
                    <ImageUploader
                      label="Gambar Banner Katalog"
                      uploadEndpoint="/api/cms/upload"
                      deleteEndpoint="/api/cms/media"
                      folder="banners"
                      value={catalogBannerImageUrl}
                      onChange={setCatalogBannerImageUrl}
                      onTrackTempUrl={(url) => settingsTempUrlsRef.current.add(url)}
                      onUploadError={(msg) => setFeedback({ tone: 'danger', msg })}
                    />
                    <BannerOverlaySliderField
                      label="Kepekatan Overlay Banner"
                      value={catalogBannerOverlayOpacity}
                      onChange={setCatalogBannerOverlayOpacity}
                      ariaLabel="Kepekatan overlay warna banner katalog"
                    />
                  </div>
                </div>
              </div>

              {/* Promo Sidebar Katalog */}
              <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12 lg:gap-8">
                <div className="space-y-1 lg:col-span-4">
                  <h2 className="text-sm font-semibold text-foreground">Promo Sidebar Katalog</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Kartu promo opsional yang tampil di sidebar kiri halaman katalog.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
                  <div className="space-y-1.5">
                    <Label>Judul Promo</Label>
                    <Input
                      value={sidebarPromoTitle}
                      onChange={(e) => setSidebarPromoTitle(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Subjudul Promo</Label>
                    <Input
                      value={sidebarPromoSubtitle}
                      onChange={(e) => setSidebarPromoSubtitle(e.target.value)}
                    />
                  </div>
                  <ImageUploader
                    label="Gambar Promo Sidebar"
                    uploadEndpoint="/api/cms/upload"
                    deleteEndpoint="/api/cms/media"
                    folder="banners"
                    value={sidebarPromoImageUrl}
                    onChange={setSidebarPromoImageUrl}
                    onTrackTempUrl={(url) => settingsTempUrlsRef.current.add(url)}
                    onUploadError={(msg) => setFeedback({ tone: 'danger', msg })}
                  />
                  <div className="space-y-1.5">
                    <Label>Link Tujuan Promo</Label>
                    <Input
                      placeholder="/produk atau https://..."
                      value={sidebarPromoUrl}
                      onChange={(e) => setSidebarPromoUrl(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* CTA Banner Bawah Beranda */}
              <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12 lg:gap-8">
                <div className="space-y-1 lg:col-span-4">
                  <h2 className="text-sm font-semibold text-foreground">CTA Bawah Beranda</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Banner ajakan konsultasi atau pemesanan di bagian bawah halaman beranda.
                  </p>
                </div>
                <div className="space-y-4 lg:col-span-8">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Judul CTA</Label>
                      <Input
                        value={bottomCtaTitle}
                        onChange={(e) => setBottomCtaTitle(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Label Tombol CTA</Label>
                      <Input
                        value={bottomCtaButtonLabel}
                        onChange={(e) => setBottomCtaButtonLabel(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Subjudul CTA</Label>
                    <Input
                      value={bottomCtaSubtitle}
                      onChange={(e) => setBottomCtaSubtitle(e.target.value)}
                    />
                  </div>
                  <ImageUploader
                    label="Gambar Latar CTA Bawah"
                    uploadEndpoint="/api/cms/upload"
                    deleteEndpoint="/api/cms/media"
                    folder="banners"
                    value={bottomCtaImageUrl}
                    onChange={setBottomCtaImageUrl}
                    onTrackTempUrl={(url) => settingsTempUrlsRef.current.add(url)}
                    onUploadError={(msg) => setFeedback({ tone: 'danger', msg })}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-border bg-muted/25 px-5 py-3.5 sm:px-6">
              <Button type="submit" size="sm" disabled={saveSettingsMutation.isPending}>
                {saveSettingsMutation.isPending ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {/* Tab 4: Pilar Keunggulan & Kartu Keunggulan */}
      {activeTab === 'pillars' ? (
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Strip 5 Pilar Keunggulan (di Hero)
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Menampilkan hingga 5 poin unggulan tepat di bawah Hero Banner.
                </p>
              </div>
              <Button size="sm" onClick={() => openCreateItemModal('PILLAR')}>
                <Plus className="h-3.5 w-3.5" />
                Tambah Pilar
              </Button>
            </div>
            <div className="dms-table-wrapper rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3.5 py-2.5">Urutan</th>
                    <th className="px-3.5 py-2.5">Ikon</th>
                    <th className="px-3.5 py-2.5">Judul Pilar</th>
                    <th className="px-3.5 py-2.5">Subjudul</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pillars.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3.5 py-6 text-center text-muted-foreground">
                        Belum ada data pilar keunggulan.
                      </td>
                    </tr>
                  ) : (
                    pillars.map((item) => (
                      <tr key={item.id} className="hover:bg-muted/40">
                        <td className="px-3.5 py-2.5 tabular-nums">{String(item.sortOrder)}</td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-muted-foreground">
                          {item.icon ?? '-'}
                        </td>
                        <td className="px-3.5 py-2.5 font-medium text-foreground">{item.title}</td>
                        <td className="px-3.5 py-2.5 text-muted-foreground">
                          {item.subtitle ?? '-'}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <Badge tone={item.isActive ? 'success' : 'neutral'}>
                            {item.isActive ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEditItemModal(item)}
                            aria-label="Edit pilar"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteTargetItem(item)}
                            aria-label="Hapus pilar"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Kartu Keunggulan Beranda</h2>
                <p className="text-[11px] text-muted-foreground">
                  Kartu keunggulan dengan foto atau ikon yang tampil pada section &ldquo;Mengapa
                  Memilih Produk Kami&rdquo;.
                </p>
              </div>
              <Button size="sm" onClick={() => openCreateItemModal('ADVANTAGE')}>
                <Plus className="h-3.5 w-3.5" />
                Tambah Kartu Keunggulan
              </Button>
            </div>
            <div className="dms-table-wrapper rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3.5 py-2.5">Urutan</th>
                    <th className="px-3.5 py-2.5">Gambar</th>
                    <th className="px-3.5 py-2.5">Judul</th>
                    <th className="px-3.5 py-2.5">Deskripsi Singkat</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {advantages.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3.5 py-6 text-center text-muted-foreground">
                        Belum ada kartu keunggulan.
                      </td>
                    </tr>
                  ) : (
                    advantages.map((item) => (
                      <tr key={item.id} className="hover:bg-muted/40">
                        <td className="px-3.5 py-2.5 tabular-nums">{String(item.sortOrder)}</td>
                        <td className="px-3.5 py-2.5">
                          {item.imageUrl ? (
                            <img
                              src={resolveApiUrl(item.imageUrl)}
                              alt={item.title}
                              className="h-9 w-12 rounded object-cover border border-border"
                            />
                          ) : (
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {item.icon ?? '-'}
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 font-medium text-foreground">{item.title}</td>
                        <td className="px-3.5 py-2.5 text-muted-foreground">
                          {item.subtitle ?? item.content}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <Badge tone={item.isActive ? 'success' : 'neutral'}>
                            {item.isActive ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEditItemModal(item)}
                            aria-label="Edit keunggulan"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteTargetItem(item)}
                            aria-label="Hapus keunggulan"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {/* Tab 5: Testimoni & FAQ */}
      {activeTab === 'engagement' ? (
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-foreground">
                    Testimoni Beranda (Dari Ulasan Produk)
                  </h2>
                  <Badge
                    tone={
                      homeFeaturedReviews.length >= MAX_HOME_FEATURED_REVIEWS
                        ? 'warning'
                        : 'success'
                    }
                  >
                    {homeFeaturedReviews.length} / {MAX_HOME_FEATURED_REVIEWS} Terpilih
                  </Badge>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Testimoni di halaman Beranda bersumber langsung dari Ulasan Produk Terverifikasi.
                  Jika belum ada ulasan yang dipilih, section Testimoni di Beranda otomatis
                  disembunyikan.
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setActiveTab('reviews')}>
                <MessageSquareQuote className="h-3.5 w-3.5" />
                Pilih di Ulasan Produk
              </Button>
            </div>
            <div className="dms-table-wrapper rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3.5 py-2.5">Pengulas &amp; Produk</th>
                    <th className="px-3.5 py-2.5">Rating</th>
                    <th className="px-3.5 py-2.5">Komentar Ulasan</th>
                    <th className="px-3.5 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {homeFeaturedReviews.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3.5 py-6 text-center text-muted-foreground">
                        Belum ada ulasan produk yang dipilih untuk ditampilkan di Beranda. Klik
                        &ldquo;Pilih di Ulasan Produk&rdquo; untuk memilih hingga{' '}
                        {MAX_HOME_FEATURED_REVIEWS} ulasan.
                      </td>
                    </tr>
                  ) : (
                    homeFeaturedReviews.map((rev) => (
                      <tr key={rev.id} className="hover:bg-muted/40">
                        <td className="px-3.5 py-2.5">
                          <div className="font-medium text-foreground">{rev.displayName}</div>
                          <div className="text-[11px] text-muted-foreground">{rev.productName}</div>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <span className="inline-flex items-center gap-0.5 text-amber-500">
                            <Star className="h-3.5 w-3.5 fill-current" />
                            <span className="font-semibold text-foreground">
                              {String(rev.rating)}/5
                            </span>
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-muted-foreground">{rev.comment}</td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={toggleHomeFeaturedMutation.isPending}
                            onClick={() =>
                              toggleHomeFeaturedMutation.mutate({ id: rev.id, showOnHome: false })
                            }
                          >
                            Lepas dari Beranda
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">FAQ / Pertanyaan Umum</h2>
                <p className="text-[11px] text-muted-foreground">
                  Ditampilkan sebagai akordeon pertanyaan umum di beranda etalase.
                </p>
              </div>
              <Button size="sm" onClick={() => openCreateItemModal('FAQ')}>
                <Plus className="h-3.5 w-3.5" />
                Tambah FAQ
              </Button>
            </div>
            <div className="dms-table-wrapper rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3.5 py-2.5">Urutan</th>
                    <th className="px-3.5 py-2.5">Pertanyaan</th>
                    <th className="px-3.5 py-2.5">Jawaban</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {faqs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3.5 py-6 text-center text-muted-foreground">
                        Belum ada item FAQ.
                      </td>
                    </tr>
                  ) : (
                    faqs.map((item) => (
                      <tr key={item.id} className="hover:bg-muted/40">
                        <td className="px-3.5 py-2.5 tabular-nums">{String(item.sortOrder)}</td>
                        <td className="px-3.5 py-2.5 font-medium text-foreground">{item.title}</td>
                        <td className="px-3.5 py-2.5 text-muted-foreground">{item.content}</td>
                        <td className="px-3.5 py-2.5">
                          <Badge tone={item.isActive ? 'success' : 'neutral'}>
                            {item.isActive ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEditItemModal(item)}
                            aria-label="Edit FAQ"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteTargetItem(item)}
                            aria-label="Hapus FAQ"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {/* Tab 6: Menu Navigasi & Halaman Informasi */}
      {activeTab === 'navigation' ? (
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Menu Navigasi Web</h2>
                <p className="text-[11px] text-muted-foreground">
                  Mengatur tautan menu pada Navbar Header dan Kolom Footer website publik.
                </p>
              </div>
              <Button size="sm" onClick={openCreateMenuModal}>
                <Plus className="h-3.5 w-3.5" />
                Tambah Menu
              </Button>
            </div>
            <div className="dms-table-wrapper rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3.5 py-2.5">Lokasi</th>
                    <th className="px-3.5 py-2.5">Label</th>
                    <th className="px-3.5 py-2.5">Target URL</th>
                    <th className="px-3.5 py-2.5">Urutan</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {menus.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3.5 py-6 text-center text-muted-foreground">
                        Belum ada menu navigasi kustom.
                      </td>
                    </tr>
                  ) : (
                    menus.map((m) => (
                      <tr key={m.id} className="hover:bg-muted/40">
                        <td className="px-3.5 py-2.5">
                          <Badge tone="info">{m.location}</Badge>
                        </td>
                        <td className="px-3.5 py-2.5 font-medium text-foreground">{m.label}</td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-muted-foreground">
                          {m.targetUrl}
                        </td>
                        <td className="px-3.5 py-2.5 tabular-nums">{String(m.sortOrder)}</td>
                        <td className="px-3.5 py-2.5">
                          <Badge tone={m.isActive ? 'success' : 'neutral'}>
                            {m.isActive ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEditMenuModal(m)}
                            aria-label="Edit menu"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteTargetMenu(m)}
                            aria-label="Hapus menu"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Halaman Informasi (/informasi/:slug)
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Buat halaman profil usaha, panduan pemesanan, atau kebijakan privasi.
                </p>
              </div>
              <Button size="sm" onClick={openCreatePageModal}>
                <Plus className="h-3.5 w-3.5" />
                Tambah Halaman
              </Button>
            </div>
            <div className="dms-table-wrapper rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3.5 py-2.5">Judul</th>
                    <th className="px-3.5 py-2.5">Slug URL</th>
                    <th className="px-3.5 py-2.5">Kelompok Menu</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pages.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3.5 py-6 text-center text-muted-foreground">
                        Belum ada halaman informasi.
                      </td>
                    </tr>
                  ) : (
                    pages.map((p) => (
                      <tr key={p.id} className="hover:bg-muted/40">
                        <td className="px-3.5 py-2.5 font-medium text-foreground">{p.title}</td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-primary">
                          /informasi/{p.slug}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <Badge tone="info">{p.menuGroup}</Badge>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <Badge tone={p.isPublished ? 'success' : 'neutral'}>
                            {p.isPublished ? 'Terbit' : 'Draft'}
                          </Badge>
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEditPageModal(p)}
                            aria-label="Edit halaman"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteTargetPage(p)}
                            aria-label="Hapus halaman"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {/* Tab 6: Moderasi Ulasan Produk */}
      {activeTab === 'reviews' ? (
        <Card className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">
                  Moderasi Ulasan Produk Terverifikasi
                </h2>
                <Badge
                  tone={
                    homeFeaturedReviews.length >= MAX_HOME_FEATURED_REVIEWS ? 'warning' : 'success'
                  }
                >
                  Tampil di Beranda: {homeFeaturedReviews.length} / {MAX_HOME_FEATURED_REVIEWS}
                </Badge>
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Ulasan masuk dari tautan nota pembeli (berlaku 30 hari, 1 ulasan per produk — dapat
                diperpanjang dari Detail Penjualan) maupun input manual admin. Pilih hingga{' '}
                {MAX_HOME_FEATURED_REVIEWS} ulasan untuk ditampilkan di Testimoni Beranda.
              </p>
            </div>
            <Button size="sm" onClick={openCreateReviewModal}>
              <Plus className="h-3.5 w-3.5" />
              Tambah Ulasan Manual
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={reviewSearch}
                onChange={(e) => setReviewSearch(e.target.value)}
                placeholder="Cari nama pengulas, produk, atau isi ulasan..."
                className="pl-8"
              />
            </div>
            <div className="w-44">
              <Select
                value={reviewStatusFilter}
                onChange={(e) => setReviewStatusFilter(e.target.value)}
              >
                <option value="">Semua Status</option>
                <option value={REVIEW_STATUS.Pending}>Menunggu Moderasi</option>
                <option value={REVIEW_STATUS.Approved}>Disetujui (Tayang)</option>
                <option value={REVIEW_STATUS.Hidden}>Disembunyikan</option>
              </Select>
            </div>
            <div className="w-44">
              <Select
                value={reviewHomeFilter}
                onChange={(e) => setReviewHomeFilter(e.target.value as 'all' | 'home')}
              >
                <option value="all">Semua Tampilan</option>
                <option value="home">Tampil di Beranda</option>
              </Select>
            </div>
          </div>

          <div className="dms-table-wrapper rounded-lg border border-border">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-border bg-muted/80 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="whitespace-nowrap px-3 py-2.5">Produk &amp; Nota</th>
                  <th className="whitespace-nowrap px-3 py-2.5">Pengulas</th>
                  <th className="whitespace-nowrap px-3 py-2.5">Rating &amp; Komentar</th>
                  <th className="whitespace-nowrap px-3 py-2.5">Status</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-right">Aksi Moderasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reviewsQuery.isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-3.5 py-8 text-center text-muted-foreground">
                      Memuat daftar ulasan produk...
                    </td>
                  </tr>
                ) : reviews.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3.5 py-8 text-center text-muted-foreground">
                      Belum ada ulasan produk yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  reviews.map((rev) => (
                    <tr key={rev.id} className="transition-colors hover:bg-muted/30">
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-medium text-foreground">{rev.productName}</div>
                        <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                          {rev.invoiceNumber ? (
                            <span className="font-mono">Nota {rev.invoiceNumber}</span>
                          ) : (
                            <span>Input Admin</span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 align-top">
                        <div className="font-medium text-foreground">{rev.displayName}</div>
                        {rev.displayName !== rev.reviewerName ? (
                          <div className="text-[10.5px] text-muted-foreground">
                            Asli: {rev.reviewerName}
                          </div>
                        ) : null}
                        {rev.isVerifiedBuyer ? (
                          <Badge tone="success" className="mt-1">
                            Pembeli Terverifikasi
                          </Badge>
                        ) : null}
                      </td>
                      <td className="max-w-md px-3 py-2.5 align-top">
                        <div className="mb-1 flex items-center gap-0.5 text-warning-fg">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`h-3.5 w-3.5 ${
                                n <= rev.rating ? 'fill-current' : 'text-muted-foreground/30'
                              }`}
                            />
                          ))}
                          <span className="ml-1 text-[11px] font-semibold text-foreground">
                            {rev.rating}.0
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-foreground">{rev.comment}</p>
                        <p className="mt-1 text-[10px] text-muted-foreground">
                          {new Date(rev.createdAt).toLocaleDateString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                          {rev.moderatorName ? ` · Dimoderasi oleh ${rev.moderatorName}` : ''}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 align-top">
                        {rev.status === REVIEW_STATUS.Approved ? (
                          <Badge tone="success">Disetujui</Badge>
                        ) : rev.status === REVIEW_STATUS.Pending ? (
                          <Badge tone="warning">Menunggu</Badge>
                        ) : (
                          <Badge tone="neutral">Disembunyikan</Badge>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right align-top">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1">
                          {rev.status !== REVIEW_STATUS.Approved ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={moderateReviewMutation.isPending}
                              onClick={() =>
                                moderateReviewMutation.mutate({
                                  id: rev.id,
                                  status: REVIEW_STATUS.Approved,
                                })
                              }
                              title="Setujui & tampilkan di detail produk"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 text-success-fg" />
                              Setujui
                            </Button>
                          ) : null}
                          {rev.status !== REVIEW_STATUS.Hidden ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={moderateReviewMutation.isPending}
                              onClick={() =>
                                moderateReviewMutation.mutate({
                                  id: rev.id,
                                  status: REVIEW_STATUS.Hidden,
                                })
                              }
                              title="Sembunyikan dari publik"
                            >
                              <EyeOff className="h-3.5 w-3.5" />
                              Sembunyikan
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant={rev.showOnHome ? 'primary' : 'outline'}
                            disabled={
                              toggleHomeFeaturedMutation.isPending ||
                              rev.status === REVIEW_STATUS.Hidden ||
                              (!rev.showOnHome &&
                                homeFeaturedReviews.length >= MAX_HOME_FEATURED_REVIEWS)
                            }
                            onClick={() =>
                              toggleHomeFeaturedMutation.mutate({
                                id: rev.id,
                                showOnHome: !rev.showOnHome,
                              })
                            }
                            title={
                              rev.status === REVIEW_STATUS.Hidden
                                ? 'Setujui ulasan terlebih dahulu untuk ditampilkan di beranda'
                                : rev.showOnHome
                                  ? 'Lepas dari Testimoni Beranda'
                                  : homeFeaturedReviews.length >= MAX_HOME_FEATURED_REVIEWS
                                    ? `Kuota maksimal ${MAX_HOME_FEATURED_REVIEWS} ulasan beranda sudah penuh`
                                    : 'Tampilkan di Testimoni Beranda'
                            }
                          >
                            <Award className="h-3.5 w-3.5" />
                            {rev.showOnHome ? 'Di Beranda' : 'Pilih Beranda'}
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => setDeleteTargetReview(rev)}
                            aria-label="Hapus ulasan"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {/* Modal Add/Edit CMS Item (Pillar, Advantage, Testimonial, FAQ) */}
      <FormDialog
        open={itemModalOpen}
        onOpenChange={(open) => {
          setItemModalOpen(open);
          if (!open) {
            setModalError(null);
            discardItemTempUrls();
          }
        }}
        title={
          editingItem
            ? `Edit ${itemType}`
            : itemType === 'PILLAR'
              ? 'Tambah Pilar Keunggulan'
              : itemType === 'ADVANTAGE'
                ? 'Tambah Kartu Keunggulan'
                : itemType === 'TESTIMONIAL'
                  ? 'Tambah Testimoni Pelanggan'
                  : 'Tambah FAQ'
        }
        description="Atur rincian konten dan urutan tampil untuk website publik."
        widthClassName="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setModalError(null);
            saveItemMutation.mutate();
          }}
          className="space-y-3"
        >
          {modalError ? (
            <AlertBanner tone="danger" message={modalError} onClose={() => setModalError(null)} />
          ) : null}
          <div className="space-y-1.5">
            <Label>
              {itemType === 'TESTIMONIAL'
                ? 'Nama Pelanggan'
                : itemType === 'FAQ'
                  ? 'Pertanyaan'
                  : 'Judul'}
            </Label>
            <Input required value={itemTitle} onChange={(e) => setItemTitle(e.target.value)} />
          </div>

          {itemType !== 'FAQ' ? (
            <div className="space-y-1.5">
              <Label>
                {itemType === 'TESTIMONIAL'
                  ? 'Peran / Kebun (Mis. Petani Sawit Mandiri)'
                  : 'Subjudul / Deskripsi Singkat'}
              </Label>
              <Input value={itemSubtitle} onChange={(e) => setItemSubtitle(e.target.value)} />
            </div>
          ) : null}

          {itemType === 'FAQ' || itemType === 'TESTIMONIAL' ? (
            <div className="space-y-1.5">
              <Label>{itemType === 'FAQ' ? 'Jawaban' : 'Kutipan Testimoni'}</Label>
              <textarea
                required
                rows={3}
                value={itemContent}
                onChange={(e) => setItemContent(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          ) : null}

          {itemType === 'PILLAR' || itemType === 'ADVANTAGE' ? (
            <div className="space-y-1.5">
              <Label>Ikon</Label>
              <Select value={itemIcon} onChange={(e) => setItemIcon(e.target.value)}>
                {ICON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          {itemType === 'TESTIMONIAL' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Rating Bintang</Label>
                <Select
                  value={String(itemRating)}
                  onChange={(e) => setItemRating(Number(e.target.value))}
                >
                  <option value="5">5 Bintang</option>
                  <option value="4">4 Bintang</option>
                  <option value="3">3 Bintang</option>
                  <option value="2">2 Bintang</option>
                  <option value="1">1 Bintang</option>
                </Select>
              </div>
              <div className="flex items-end pb-1">
                <div className="flex items-center gap-2">
                  <Switch checked={itemFeatured} onCheckedChange={setItemFeatured} />
                  <Label>Tampilkan di Beranda</Label>
                </div>
              </div>
            </div>
          ) : null}

          {itemType === 'ADVANTAGE' || itemType === 'TESTIMONIAL' ? (
            <ImageUploader
              key={`${editingItem?.id ?? 'new'}-${itemType}-${String(itemModalOpen)}`}
              label={
                itemType === 'TESTIMONIAL' ? 'Foto Pelanggan (Opsional)' : 'Gambar Kartu (Opsional)'
              }
              uploadEndpoint="/api/cms/upload"
              deleteEndpoint="/api/cms/media"
              folder={itemType === 'TESTIMONIAL' ? 'testimonials' : 'advantages'}
              value={itemImageUrl}
              onChange={setItemImageUrl}
              onTrackTempUrl={(url) => itemTempUrlsRef.current.add(url)}
              onUploadError={(msg) => setModalError(msg)}
              compact
            />
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Urutan Tampil</Label>
              <Input
                type="number"
                min={0}
                value={itemSortOrder}
                onChange={(e) => setItemSortOrder(Number(e.target.value))}
              />
            </div>
            <div className="flex items-end pb-1">
              <div className="flex items-center gap-2">
                <Switch checked={itemActive} onCheckedChange={setItemActive} />
                <Label>Aktif Ditampilkan</Label>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setItemModalOpen(false);
                setModalError(null);
                discardItemTempUrls();
              }}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={saveItemMutation.isPending}>
              {saveItemMutation.isPending ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </div>
        </form>
      </FormDialog>

      {/* Modal Add/Edit Menu */}
      <FormDialog
        open={menuModalOpen}
        onOpenChange={setMenuModalOpen}
        title={editingMenu ? 'Edit Menu Navigasi' : 'Tambah Menu Navigasi'}
        description="Atur label dan target URL menu website publik."
        widthClassName="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setModalError(null);
            saveMenuMutation.mutate();
          }}
          className="space-y-3"
        >
          {modalError ? (
            <AlertBanner tone="danger" message={modalError} onClose={() => setModalError(null)} />
          ) : null}
          <div className="space-y-1.5">
            <Label>Lokasi Menu</Label>
            <Select
              value={menuLocation}
              onChange={(e) =>
                setMenuLocation(e.target.value as 'HEADER' | 'FOOTER_MENU' | 'FOOTER_INFO')
              }
            >
              <option value={CMS_MENU_LOCATION.Header}>Navbar Atas (HEADER)</option>
              <option value={CMS_MENU_LOCATION.FooterMenu}>Kolom Menu Footer</option>
              <option value={CMS_MENU_LOCATION.FooterInfo}>Kolom Info Footer</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Label Tautan</Label>
            <Input
              required
              placeholder="Contoh: Katalog Produk"
              value={menuLabel}
              onChange={(e) => setMenuLabel(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Target URL</Label>
            <Input
              required
              placeholder="/produk atau /#keunggulan"
              value={menuTargetUrl}
              onChange={(e) => setMenuTargetUrl(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Urutan</Label>
              <Input
                type="number"
                min={0}
                value={menuSortOrder}
                onChange={(e) => setMenuSortOrder(Number(e.target.value))}
              />
            </div>
            <div className="flex items-end pb-1">
              <div className="flex items-center gap-2">
                <Switch checked={menuActive} onCheckedChange={setMenuActive} />
                <Label>Aktif</Label>
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMenuModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={saveMenuMutation.isPending}>
              Simpan Menu
            </Button>
          </div>
        </form>
      </FormDialog>

      {/* Modal Add/Edit Page */}
      <FormDialog
        open={pageModalOpen}
        onOpenChange={setPageModalOpen}
        title={editingPage ? 'Edit Halaman Informasi' : 'Tambah Halaman Informasi'}
        description="Halaman statis publik dapat diakses melalui /informasi/slug."
        widthClassName="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setModalError(null);
            const plainText = pageContent
              .replace(/<[^>]+>/g, '')
              .replace(/&nbsp;/gi, ' ')
              .trim();
            if (plainText.length < 3) {
              setModalError('Isi halaman minimal 3 karakter.');
              return;
            }
            savePageMutation.mutate();
          }}
          className="space-y-3"
        >
          {modalError ? (
            <AlertBanner tone="danger" message={modalError} onClose={() => setModalError(null)} />
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Judul Halaman</Label>
              <Input
                required
                value={pageTitle}
                onChange={(e) => {
                  const nextTitle = e.target.value;
                  setPageTitle(nextTitle);
                  if (!editingPage) {
                    setPageSlug(
                      nextTitle
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, ''),
                    );
                  }
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Slug URL (/informasi/slug)</Label>
              <Input
                required
                placeholder="profil-unit-bisnis"
                value={pageSlug}
                onChange={(e) => setPageSlug(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Kelompok Menu Otomatis</Label>
              <Select
                value={pageMenuGroup}
                onChange={(e) =>
                  setPageMenuGroup(e.target.value as 'NAVBAR' | 'FOOTER_INFO' | 'HIDDEN')
                }
              >
                <option value={CMS_PAGE_MENU_GROUP.FooterInfo}>Kolom Informasi Footer</option>
                <option value={CMS_PAGE_MENU_GROUP.Navbar}>Navbar Atas</option>
                <option value={CMS_PAGE_MENU_GROUP.Hidden}>Tersembunyi (Link Langsung)</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Urutan</Label>
              <Input
                type="number"
                min={0}
                value={pageSortOrder}
                onChange={(e) => setPageSortOrder(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Isi Halaman</Label>
            <RichTextEditor
              value={pageContent}
              onChange={setPageContent}
              ariaLabel="Isi Halaman Informasi"
              placeholder="Tulis isi halaman informasi dengan format teks, daftar, atau kutipan..."
              minHeightClassName="min-h-[190px]"
            />
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={pagePublished} onCheckedChange={setPagePublished} />
            <Label>Terbitkan ke Website Publik</Label>
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPageModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={savePageMutation.isPending}>
              Simpan Halaman
            </Button>
          </div>
        </form>
      </FormDialog>

      <ConfirmDialog
        open={deleteTargetItem !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTargetItem(null);
        }}
        title="Hapus Item CMS?"
        description={`Item "${deleteTargetItem?.title ?? ''}" akan dihapus dari etalase publik.`}
        confirmLabel="Hapus"
        destructive
        isLoading={deleteItemMutation.isPending}
        onConfirm={() => {
          if (deleteTargetItem) deleteItemMutation.mutate(deleteTargetItem.id);
        }}
      />

      <ConfirmDialog
        open={deleteTargetMenu !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTargetMenu(null);
        }}
        title="Hapus Menu Navigasi?"
        description={`Menu "${deleteTargetMenu?.label ?? ''}" akan dihapus.`}
        confirmLabel="Hapus"
        destructive
        isLoading={deleteMenuMutation.isPending}
        onConfirm={() => {
          if (deleteTargetMenu) deleteMenuMutation.mutate(deleteTargetMenu.id);
        }}
      />

      <ConfirmDialog
        open={deleteTargetPage !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTargetPage(null);
        }}
        title="Hapus Halaman Informasi?"
        description={`Halaman "${deleteTargetPage?.title ?? ''}" akan dihapus.`}
        confirmLabel="Hapus"
        destructive
        isLoading={deletePageMutation.isPending}
        onConfirm={() => {
          if (deleteTargetPage) deletePageMutation.mutate(deleteTargetPage.id);
        }}
      />

      {/* Modal Tambah Ulasan Manual */}
      <FormDialog
        open={reviewModalOpen}
        onOpenChange={(open) => {
          setReviewModalOpen(open);
          if (!open) setModalError(null);
        }}
        title="Tambah Ulasan Produk Manual"
        description="Tambahkan ulasan pelanggan secara manual untuk ditampilkan pada halaman detail produk."
        widthClassName="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setModalError(null);
            if (!revProductId) {
              setModalError('Pilih produk terlebih dahulu.');
              return;
            }
            createReviewMutation.mutate();
          }}
          className="space-y-3"
        >
          {modalError ? (
            <AlertBanner tone="danger" message={modalError} onClose={() => setModalError(null)} />
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="rev-product">Produk</Label>
            <Select
              id="rev-product"
              required
              value={revProductId}
              onChange={(e) => setRevProductId(e.target.value)}
            >
              <option value="">-- Pilih Produk --</option>
              {(productOptionsQuery.data?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rev-name">Nama Pengulas</Label>
              <Input
                id="rev-name"
                required
                placeholder="Contoh: H. Bambang Sutrisno"
                value={revName}
                onChange={(e) => setRevName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rev-mode">Mode Tampil Nama</Label>
              <Select
                id="rev-mode"
                value={revDisplayMode}
                onChange={(e) => setRevDisplayMode(e.target.value as 'INITIAL' | 'FULL')}
              >
                <option value={REVIEW_DISPLAY_MODE.Initial}>Inisial Privasi (Mis. Budi S.)</option>
                <option value={REVIEW_DISPLAY_MODE.Full}>Nama Lengkap</option>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rev-rating">Rating Bintang</Label>
              <Select
                id="rev-rating"
                value={String(revRating)}
                onChange={(e) => setRevRating(Number(e.target.value))}
              >
                <option value="5">5 Bintang — Sangat Puas</option>
                <option value="4">4 Bintang — Puas</option>
                <option value="3">3 Bintang — Cukup</option>
                <option value="2">2 Bintang — Kurang</option>
                <option value="1">1 Bintang — Sangat Kurang</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rev-status">Status Moderasi</Label>
              <Select
                id="rev-status"
                value={revStatus}
                onChange={(e) => setRevStatus(e.target.value as 'PENDING' | 'APPROVED' | 'HIDDEN')}
              >
                <option value={REVIEW_STATUS.Approved}>Langsung Setujui (Tayang)</option>
                <option value={REVIEW_STATUS.Pending}>Menunggu Moderasi</option>
                <option value={REVIEW_STATUS.Hidden}>Disembunyikan</option>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="rev-comment">Komentar Ulasan</Label>
              <span className="text-[10.5px] tabular-nums text-muted-foreground">
                {String(revComment.length)} / {String(REVIEW_COMMENT_MAX_LENGTH)}
              </span>
            </div>
            <textarea
              id="rev-comment"
              required
              minLength={REVIEW_COMMENT_MIN_LENGTH}
              maxLength={REVIEW_COMMENT_MAX_LENGTH}
              rows={3}
              placeholder="Tulis ulasan pelanggan mengenai mutu bibit/pupuk dan pelayanan..."
              value={revComment}
              onChange={(e) => setRevComment(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Switch checked={revVerified} onCheckedChange={setRevVerified} />
              <Label>Tandai sebagai Pembeli Terverifikasi</Label>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Aktifkan hanya jika ulasan ini dipindahkan dari pelanggan yang benar-benar
              bertransaksi.
            </p>
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReviewModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={createReviewMutation.isPending}>
              {createReviewMutation.isPending ? 'Menyimpan...' : 'Simpan Ulasan'}
            </Button>
          </div>
        </form>
      </FormDialog>

      <ConfirmDialog
        open={deleteTargetReview !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTargetReview(null);
        }}
        title="Hapus Ulasan Produk?"
        description={`Ulasan dari "${deleteTargetReview?.displayName ?? ''}" pada produk "${deleteTargetReview?.productName ?? ''}" akan dihapus permanen.`}
        confirmLabel="Hapus"
        destructive
        isLoading={deleteReviewMutation.isPending}
        onConfirm={() => {
          if (deleteTargetReview) deleteReviewMutation.mutate(deleteTargetReview.id);
        }}
      />
    </div>
  );
}
