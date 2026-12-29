import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRight, Search, Sprout, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { StorefrontProductCard } from '../components/shared/storefront-product-card';
import { StorefrontLayout, type PublicLayoutResponse } from '../components/storefront-layout';
import { Button, Card, Select } from '../components/ui';
import { apiFetch, resolveApiUrl } from '../lib/api-client';
import { buildBannerOverlayGradient } from '../lib/banner-overlay';
import { cn } from '../lib/utils';
import { useWaCart } from '../lib/wa-cart';

interface PublicProductItem {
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
  readonly stockBadge: string;
  readonly stockQty: string;
  readonly avgRating: number | null;
  readonly reviewsCount: number;
  readonly hasMentoringBenefit: boolean;
  readonly mentoringDurationMonths: number;
  readonly mentoringMinQty: string;
}

interface PublicHomeStatsResponse {
  readonly stats: {
    readonly productsCount: number;
    readonly bibitCount: number;
    readonly pupukCount: number;
  };
}

const PAGE_SIZE = 12;

export const Route = createFileRoute('/produk')({
  validateSearch: (search: Record<string, unknown>): { readonly q?: string } =>
    typeof search['q'] === 'string' && search['q'].trim() ? { q: search['q'].trim() } : {},
  component: PublicCatalogPage,
});

function PublicCatalogPage() {
  const routeSearch = Route.useSearch();
  const initialQuery = routeSearch.q ?? '';
  const cart = useWaCart();
  const [searchDraft, setSearchDraft] = useState(initialQuery);
  const [search, setSearch] = useState(initialQuery);
  const [productType, setProductType] = useState('');
  const [sort, setSort] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const next = routeSearch.q ?? '';
    setSearchDraft(next);
    setSearch(next);
    setPage(1);
  }, [routeSearch.q]);

  useEffect(() => {
    const trimmed = searchDraft.trim();
    if (trimmed === search) return;
    const timer = window.setTimeout(() => {
      setSearch(trimmed);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchDraft, search]);

  const layoutQuery = useQuery({
    queryKey: ['public-layout'],
    queryFn: () => apiFetch<PublicLayoutResponse>('/api/public/layout'),
    staleTime: 60_000,
    retry: false,
  });

  const statsQuery = useQuery({
    queryKey: ['public-home'],
    queryFn: () => apiFetch<PublicHomeStatsResponse>('/api/public/home'),
    staleTime: 60_000,
    retry: false,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['public-products', search, productType, sort],
    staleTime: 30_000,
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (productType) qs.set('productType', productType);
      qs.set('sort', sort);
      return apiFetch<{ items: PublicProductItem[] }>(`/api/public/products?${qs.toString()}`);
    },
  });

  const cms = layoutQuery.data?.cms;
  const stats = statsQuery.data?.stats;
  const items = data?.items ?? [];
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * PAGE_SIZE;
  const endIdx = Math.min(totalItems, startIdx + PAGE_SIZE);
  const pagedItems = items.slice(startIdx, endIdx);

  const hasPromo = Boolean(
    cms?.sidebarPromoImageUrl || cms?.sidebarPromoTitle || cms?.sidebarPromoSubtitle,
  );

  const handleCategoryChange = (nextType: string) => {
    setProductType(nextType);
    setPage(1);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSearch(searchDraft.trim());
    setPage(1);
  };

  const handleClearSearch = () => {
    setSearchDraft('');
    setSearch('');
    setPage(1);
  };

  const categories = [
    {
      value: '',
      label: 'Semua',
      count: stats?.productsCount ?? (productType === '' && !search ? totalItems : undefined),
    },
    {
      value: 'BIBIT_SAWIT',
      label: 'Bibit Sawit',
      count: stats?.bibitCount,
    },
    {
      value: 'PUPUK',
      label: 'Pupuk',
      count: stats?.pupukCount,
    },
  ] as const;

  return (
    <StorefrontLayout>
      {/* Catalog Banner */}
      <section className="relative isolate overflow-hidden border-b border-emerald-800/45 bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 py-8 text-white sm:py-10">
        {cms?.catalogBannerImageUrl ? (
          <>
            <img
              src={resolveApiUrl(cms.catalogBannerImageUrl)}
              alt={cms.catalogBannerTitle ?? 'Banner Katalog Produk'}
              fetchPriority="high"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0"
              style={{
                background: buildBannerOverlayGradient(cms.catalogBannerOverlayOpacity),
              }}
            />
          </>
        ) : null}
        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-[11px] text-emerald-100/75"
          >
            <Link to="/" className="transition-colors hover:text-white">
              Beranda
            </Link>
            <span aria-hidden="true" className="text-emerald-200/40">
              /
            </span>
            <span className="font-medium text-lime-300">Katalog Produk</span>
          </nav>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
            {cms?.catalogBannerTitle || 'Katalog Bibit Sawit & Pupuk Resmi'}
          </h1>
          {cms?.catalogBannerSubtitle ? (
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-emerald-100/80 sm:text-sm">
              {cms.catalogBannerSubtitle}
            </p>
          ) : null}
        </div>
      </section>

      <div className="bg-gradient-to-b from-[#0a1f13] via-[#0c2617] to-[#08190f] py-7 text-white sm:py-9">
        <div className="mx-auto max-w-6xl space-y-6 px-4 sm:px-6">
          {/* Unified Filter Bar (No Sidebar / No Duplicate Controls) */}
          <div className="flex flex-col gap-3 border-b border-emerald-800/50 pb-4 md:flex-row md:items-center md:justify-between">
            {/* Category Tabs */}
            <div
              role="tablist"
              aria-label="Kategori produk"
              className="flex flex-wrap items-center gap-1.5"
            >
              {categories.map((cat) => {
                const active = productType === cat.value;
                return (
                  <button
                    key={cat.label}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleCategoryChange(cat.value)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                      active
                        ? 'border-lime-400/45 bg-lime-400/12 text-lime-300'
                        : 'border-emerald-800/60 bg-transparent text-emerald-100/75 hover:border-emerald-700 hover:bg-emerald-900/40 hover:text-white',
                    )}
                  >
                    <span>{cat.label}</span>
                    {typeof cat.count === 'number' ? (
                      <span
                        className={cn(
                          'text-[11px] tabular-nums',
                          active ? 'text-lime-300/85' : 'text-emerald-200/50',
                        )}
                      >
                        {String(cat.count)}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* Inline Search + Sort */}
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center gap-2 md:justify-end"
            >
              <div className="relative flex-1 md:w-64 md:flex-initial">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-200/55" />
                <input
                  type="search"
                  placeholder="Cari produk atau SKU..."
                  value={searchDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchDraft(val);
                    if (!val.trim()) {
                      setSearch('');
                      setPage(1);
                    }
                  }}
                  className="h-9 w-full rounded-lg border border-emerald-800/70 bg-[#081a0f]/80 pl-8 pr-8 text-xs text-white placeholder:text-emerald-200/45 transition-colors focus:border-lime-400/60 focus:outline-none"
                />
                {searchDraft ? (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label="Hapus pencarian"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-emerald-200/60 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <Select
                variant="storefront"
                aria-label="Urutkan produk"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as 'newest' | 'price_asc' | 'price_desc');
                  setPage(1);
                }}
                className="w-36 shrink-0 sm:w-40"
              >
                <option value="newest">Terbaru</option>
                <option value="price_asc">Harga Terendah</option>
                <option value="price_desc">Harga Tertinggi</option>
              </Select>
            </form>
          </div>

          {/* Result summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100/70">
            <p>
              Menampilkan{' '}
              <strong className="font-semibold text-white">
                {totalItems === 0 ? '0' : `${String(startIdx + 1)}–${String(endIdx)}`}
              </strong>{' '}
              dari <strong className="font-semibold text-white">{String(totalItems)}</strong> produk
            </p>
            {search || productType ? (
              <button
                type="button"
                onClick={() => {
                  setSearchDraft('');
                  setSearch('');
                  setProductType('');
                  setPage(1);
                }}
                className="font-medium text-lime-400/90 hover:text-lime-300 hover:underline"
              >
                Reset filter
              </button>
            ) : null}
          </div>

          {/* Product Grid (4-column, identical card to landing page) */}
          {isLoading ? (
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-72 animate-pulse rounded-xl border border-emerald-800/50 bg-[#0b2114]/70"
                />
              ))}
            </div>
          ) : pagedItems.length === 0 ? (
            <Card className="border-emerald-800/60 bg-[#0b2114]/80 py-12 text-center text-white">
              <Sprout className="mx-auto h-8 w-8 text-lime-400/65" />
              <p className="mt-2.5 text-sm font-medium text-white">Produk tidak ditemukan</p>
              <p className="mt-1 text-xs text-emerald-100/70">
                Coba ubah kata kunci pencarian atau pilih kategori lain.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
              {pagedItems.map((p) => (
                <StorefrontProductCard
                  key={p.id}
                  product={p}
                  onAddToCart={() =>
                    cart.addItem({
                      productId: p.id,
                      slug: p.slug,
                      name: p.name,
                      unit: p.baseUnit,
                      price: Number(p.sellingPrice),
                      qty: 1,
                    })
                  }
                />
              ))}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-emerald-800/50 pt-4 text-xs">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-emerald-800/70 bg-[#0b2114] text-white hover:bg-[#133320]"
                disabled={safePage <= 1}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              >
                Sebelumnya
              </Button>
              <span className="tabular-nums text-emerald-100/75">
                Halaman <strong className="text-white">{String(safePage)}</strong> dari{' '}
                {String(totalPages)}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-emerald-800/70 bg-[#0b2114] text-white hover:bg-[#133320]"
                disabled={safePage >= totalPages}
                onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
              >
                Berikutnya
              </Button>
            </div>
          ) : null}

          {/* Optional Promo Strip (only rendered when configured in CMS) */}
          {hasPromo ? (
            <div className="overflow-hidden rounded-xl border border-emerald-800/60 bg-[#0b2114]/90 sm:flex sm:items-center">
              {cms?.sidebarPromoImageUrl ? (
                <img
                  src={resolveApiUrl(cms.sidebarPromoImageUrl)}
                  alt={cms.sidebarPromoTitle || 'Promo'}
                  loading="lazy"
                  decoding="async"
                  className="h-36 w-full object-cover sm:h-32 sm:w-56 sm:shrink-0"
                />
              ) : null}
              <div className="flex flex-1 flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center sm:px-5">
                <div className="space-y-1">
                  {cms?.sidebarPromoTitle ? (
                    <h2 className="text-sm font-bold text-white">{cms.sidebarPromoTitle}</h2>
                  ) : null}
                  {cms?.sidebarPromoSubtitle ? (
                    <p className="text-xs leading-relaxed text-emerald-100/75">
                      {cms.sidebarPromoSubtitle}
                    </p>
                  ) : null}
                </div>
                {cms?.sidebarPromoUrl ? (
                  <a
                    href={cms.sidebarPromoUrl}
                    className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-lime-400 hover:text-lime-300 hover:underline"
                  >
                    <span>Selengkapnya</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </a>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </StorefrontLayout>
  );
}
