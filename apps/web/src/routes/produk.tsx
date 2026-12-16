import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  Award,
  FlaskConical,
  LayoutGrid,
  Package,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sprout,
  Star,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { StorefrontLayout, type PublicLayoutResponse } from '../components/storefront-layout';
import { Badge, Button, Card, Select } from '../components/ui';
import { apiFetch, resolveApiUrl } from '../lib/api-client';
import { buildBannerOverlayGradient } from '../lib/banner-overlay';
import { formatQty, formatRupiah } from '../lib/format';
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
  const [pageSize, setPageSize] = useState(9);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const next = routeSearch.q ?? '';
    setSearchDraft(next);
    setSearch(next);
    setPage(1);
  }, [routeSearch.q]);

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
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize;
  const endIdx = Math.min(totalItems, startIdx + pageSize);
  const pagedItems = items.slice(startIdx, endIdx);

  const hasSidebarPromo = Boolean(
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

  const categories = [
    {
      value: '',
      label: 'Semua Kategori',
      icon: ShoppingBag,
      count: stats?.productsCount ?? (productType === '' && !search ? totalItems : undefined),
    },
    {
      value: 'BIBIT_SAWIT',
      label: 'Bibit Kelapa Sawit',
      icon: Sprout,
      count: stats?.bibitCount,
    },
    {
      value: 'PUPUK',
      label: 'Pupuk Perkebunan',
      icon: FlaskConical,
      count: stats?.pupukCount,
    },
  ] as const;

  return (
    <StorefrontLayout>
      {/* Catalog Banner */}
      <section className="relative isolate overflow-hidden border-b border-border bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 py-9 text-white">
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
          <div className="inline-flex items-center gap-1.5 rounded-full border border-lime-400/35 bg-lime-400/15 px-2.5 py-0.5 text-[11px] font-medium text-lime-200 backdrop-blur-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-lime-400" />
            <span>Katalog Produk Resmi</span>
          </div>
          <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
            {cms?.catalogBannerTitle || 'Katalog Bibit Sawit & Pupuk Resmi'}
          </h1>
          {cms?.catalogBannerSubtitle ? (
            <p className="mt-1.5 max-w-2xl text-xs text-emerald-100/85 sm:text-sm">
              {cms.catalogBannerSubtitle}
            </p>
          ) : null}
          <nav
            aria-label="Breadcrumb"
            className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-black/25 px-2.5 py-1 text-[11px] text-emerald-100/85 backdrop-blur-xs"
          >
            <Link to="/" className="transition-colors hover:text-white">
              Beranda
            </Link>
            <span aria-hidden="true" className="text-emerald-200/50">
              /
            </span>
            <span className="font-semibold text-white">Produk</span>
          </nav>
        </div>
      </section>

      <div className="bg-gradient-to-b from-[#0a1f13] via-[#0c2617] to-[#08190f] py-8 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid items-start gap-6 lg:grid-cols-12">
            {/* Sidebar Kategori & Promo */}
            <aside className="space-y-4 lg:col-span-3">
              <Card className="space-y-3 border-emerald-800/60 bg-[#0e2718]/90 p-4 text-white">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lime-400/15 text-lime-400">
                    <LayoutGrid className="h-4 w-4" />
                  </span>
                  <h2 className="text-xs font-bold text-white">Kategori Produk</h2>
                </div>

                <div className="space-y-1.5">
                  {categories.map((cat) => {
                    const Icon = cat.icon;
                    const active = productType === cat.value;
                    return (
                      <button
                        key={cat.label}
                        type="button"
                        onClick={() => handleCategoryChange(cat.value)}
                        className={cn(
                          'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-all duration-150',
                          active
                            ? 'bg-lime-500 font-bold text-slate-950 shadow-sm shadow-lime-500/20'
                            : 'text-emerald-100/80 hover:bg-emerald-800/45 hover:text-white',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{cat.label}</span>
                        </span>
                        {typeof cat.count === 'number' ? (
                          <span
                            className={cn(
                              'inline-flex min-w-5 items-center justify-center rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                              active
                                ? 'bg-slate-950/15 text-slate-950'
                                : 'bg-emerald-950/80 text-emerald-200/80',
                            )}
                          >
                            {String(cat.count)}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </Card>

              {hasSidebarPromo ? (
                <Card className="overflow-hidden border-emerald-800/60 bg-[#0e2718]/90 p-0 text-white">
                  {cms?.sidebarPromoImageUrl ? (
                    <img
                      src={resolveApiUrl(cms.sidebarPromoImageUrl)}
                      alt={cms.sidebarPromoTitle || 'Promo'}
                      loading="lazy"
                      decoding="async"
                      className="h-36 w-full object-cover"
                    />
                  ) : null}
                  {cms?.sidebarPromoTitle || cms?.sidebarPromoSubtitle ? (
                    <div className="space-y-1.5 p-3.5">
                      {cms.sidebarPromoTitle ? (
                        <h3 className="text-xs font-bold text-white">{cms.sidebarPromoTitle}</h3>
                      ) : null}
                      {cms.sidebarPromoSubtitle ? (
                        <p className="text-[11px] text-emerald-100/75">
                          {cms.sidebarPromoSubtitle}
                        </p>
                      ) : null}
                      {cms.sidebarPromoUrl ? (
                        <a
                          href={cms.sidebarPromoUrl}
                          className="inline-block pt-1 text-[11px] font-semibold text-lime-400 hover:underline"
                        >
                          Lihat Selengkapnya →
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                </Card>
              ) : null}
            </aside>

            {/* Main Catalog Area */}
            <div className="space-y-4 lg:col-span-9">
              {/* Toolbar Pencarian & Filter */}
              <Card className="border-emerald-800/60 bg-[#0e2718]/90 p-3 text-white">
                <form
                  onSubmit={handleSearchSubmit}
                  className="flex flex-col gap-2 md:flex-row md:items-center"
                >
                  <div className="flex flex-1 items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-200/60" />
                      <input
                        type="search"
                        placeholder="Cari nama produk, merk, atau SKU..."
                        value={searchDraft}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSearchDraft(val);
                          if (!val.trim()) {
                            setSearch('');
                            setPage(1);
                          }
                        }}
                        className="h-9 w-full rounded-lg border border-emerald-700/60 bg-[#081a0f] pl-8 pr-3 text-xs text-white placeholder:text-emerald-200/50 focus:border-lime-400 focus:outline-none"
                      />
                    </div>
                    <Button
                      type="submit"
                      size="sm"
                      className="h-9 shrink-0 bg-lime-500 px-3.5 font-bold text-slate-950 hover:bg-lime-400"
                    >
                      Cari
                    </Button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 md:flex md:items-center">
                    <Select
                      variant="storefront"
                      aria-label="Filter kategori"
                      value={productType}
                      onChange={(e) => handleCategoryChange(e.target.value)}
                      className="md:w-44"
                    >
                      <option value="">Kategori: Semua</option>
                      <option value="BIBIT_SAWIT">Bibit Sawit</option>
                      <option value="PUPUK">Pupuk</option>
                    </Select>

                    <Select
                      variant="storefront"
                      aria-label="Urutkan produk"
                      value={sort}
                      onChange={(e) => {
                        setSort(e.target.value as 'newest' | 'price_asc' | 'price_desc');
                        setPage(1);
                      }}
                      className="md:w-40"
                    >
                      <option value="newest">Terbaru</option>
                      <option value="price_asc">Harga Terendah</option>
                      <option value="price_desc">Harga Tertinggi</option>
                    </Select>

                    <Select
                      variant="storefront"
                      aria-label="Jumlah produk per halaman"
                      value={String(pageSize)}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setPage(1);
                      }}
                      className="md:w-28"
                    >
                      <option value="9">9 / hal</option>
                      <option value="12">12 / hal</option>
                      <option value="24">24 / hal</option>
                    </Select>
                  </div>
                </form>
              </Card>

              {/* Result summary */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100/75">
                <p>
                  Menampilkan{' '}
                  <strong className="font-semibold text-white">
                    {totalItems === 0 ? '0' : `${String(startIdx + 1)}–${String(endIdx)}`}
                  </strong>{' '}
                  dari <strong className="font-semibold text-white">{String(totalItems)}</strong>{' '}
                  produk
                </p>
                {search ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchDraft('');
                      setSearch('');
                      setPage(1);
                    }}
                    className="font-medium text-lime-400 hover:underline"
                  >
                    Hapus pencarian &ldquo;{search}&rdquo;
                  </button>
                ) : null}
              </div>

              {/* Product Grid */}
              {isLoading ? (
                <p className="text-xs text-emerald-100/75">Memuat katalog produk...</p>
              ) : pagedItems.length === 0 ? (
                <Card className="border-emerald-800/60 bg-[#0e2718]/90 p-8 text-center text-white">
                  <Sprout className="mx-auto h-8 w-8 text-lime-400/70" />
                  <p className="mt-2 text-xs text-emerald-100/75">
                    Tidak ada produk yang cocok dengan filter pencarian.
                  </p>
                </Card>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3">
                  {pagedItems.map((p) => {
                    const isSawit = p.productType === 'BIBIT_SAWIT';
                    const topLeftText = p.badgeLabel
                      ? p.badgeLabel
                      : p.hasMentoringBenefit
                        ? 'Pendampingan Ahli'
                        : p.stockBadge === 'TERSEDIA'
                          ? 'Ready Stok'
                          : p.stockBadge === 'STOK_TERBATAS'
                            ? 'Stok Terbatas'
                            : 'Stok Habis';
                    const topRightText = p.hasMentoringBenefit
                      ? `Ahli ${String(p.mentoringDurationMonths)} Bln`
                      : isSawit
                        ? 'Bibit Unggul'
                        : 'Pupuk Resmi';

                    return (
                      <Card
                        key={p.id}
                        className="group flex flex-col justify-between overflow-hidden border-emerald-800/60 bg-[#0e2718]/90 p-0 text-white transition-all duration-200 hover:-translate-y-1 hover:border-lime-400/50 hover:shadow-xl motion-reduce:transform-none"
                      >
                        <div>
                          {/* Card Top Photo + Floating Badges */}
                          <Link
                            to="/produk/$slug"
                            params={{ slug: p.slug }}
                            className="relative block h-28 w-full overflow-hidden bg-emerald-950 sm:h-44"
                          >
                            {p.imageUrl ? (
                              <img
                                src={resolveApiUrl(p.imageUrl)}
                                alt={p.name}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transform-none"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-lime-300/80 transition-transform duration-500 ease-out group-hover:scale-105">
                                {isSawit ? (
                                  <Sprout className="h-9 w-9 sm:h-12 sm:w-12" />
                                ) : (
                                  <Package className="h-9 w-9 sm:h-12 sm:w-12" />
                                )}
                              </div>
                            )}

                            <span
                              className={cn(
                                'absolute left-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[9.5px] font-bold shadow-xs sm:left-2.5 sm:top-2.5 sm:px-2 sm:text-[10.5px]',
                                p.stockBadge === 'HABIS' && !p.hasMentoringBenefit
                                  ? 'bg-destructive text-destructive-foreground'
                                  : p.stockBadge === 'STOK_TERBATAS' && !p.hasMentoringBenefit
                                    ? 'bg-warning text-slate-950'
                                    : 'bg-lime-500 text-slate-950',
                              )}
                            >
                              {topLeftText}
                            </span>

                            <span className="absolute right-2.5 top-2.5 hidden rounded-md bg-emerald-950/90 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-50 shadow-xs backdrop-blur-xs sm:inline-block">
                              {topRightText}
                            </span>
                          </Link>

                          {/* Body Content */}
                          <div className="space-y-1.5 p-2.5 sm:space-y-2 sm:p-4">
                            <div className="flex flex-wrap items-center justify-between gap-1 sm:gap-2">
                              <span className="hidden font-mono text-[10.5px] text-emerald-200/70 sm:inline">
                                {p.sku}
                              </span>
                              <Badge
                                tone={
                                  p.stockBadge === 'TERSEDIA'
                                    ? 'success'
                                    : p.stockBadge === 'STOK_TERBATAS'
                                      ? 'warning'
                                      : 'danger'
                                }
                              >
                                Stok {formatQty(p.stockQty)} {p.baseUnit}
                              </Badge>
                            </div>

                            <Link
                              to="/produk/$slug"
                              params={{ slug: p.slug }}
                              className="block line-clamp-2 text-xs font-bold leading-snug text-white transition-colors group-hover:text-lime-300 sm:text-sm"
                            >
                              {p.name}
                            </Link>

                            {p.reviewsCount > 0 && p.avgRating !== null ? (
                              <div className="inline-flex items-center gap-1 text-[10.5px] text-emerald-100/80 sm:text-[11px]">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                <span className="font-semibold text-white">
                                  {p.avgRating.toFixed(1)}
                                </span>
                                <span>({String(p.reviewsCount)})</span>
                              </div>
                            ) : null}

                            <p className="hidden line-clamp-2 text-xs leading-relaxed text-emerald-100/75 sm:block">
                              {p.shortDescription ??
                                'Produk resmi siap kirim ke lokasi kebun Anda.'}
                            </p>

                            {p.hasMentoringBenefit ? (
                              <div className="inline-flex items-center gap-1 rounded-md border border-lime-400/30 bg-lime-400/10 px-1.5 py-0.5 text-[9.5px] font-medium text-lime-300 sm:px-2 sm:text-[10.5px]">
                                <Award className="h-3 w-3 shrink-0" />
                                <span>
                                  Pendampingan {String(p.mentoringDurationMonths)} bln
                                  <span className="hidden sm:inline">
                                    {' '}
                                    (min {formatQty(p.mentoringMinQty)} {p.baseUnit})
                                  </span>
                                </span>
                              </div>
                            ) : null}
                          </div>
                        </div>

                        {/* Price & CTA */}
                        <div className="border-t border-emerald-800/60 bg-[#091c11]/75 px-2.5 py-2.5 sm:px-4 sm:py-3">
                          <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2">
                            <p className="text-sm font-extrabold tabular-nums text-lime-400 sm:text-base">
                              {formatRupiah(p.sellingPrice)}
                              <span className="text-[10px] font-normal text-emerald-200/70 sm:text-[11px]">
                                {' '}
                                / {p.baseUnit}
                              </span>
                            </p>
                            {p.compareAtPrice &&
                            Number(p.compareAtPrice) > Number(p.sellingPrice) ? (
                              <span className="hidden text-[11px] text-emerald-200/55 line-through tabular-nums sm:inline">
                                {formatRupiah(p.compareAtPrice)}
                              </span>
                            ) : null}
                          </div>

                          <div className="mt-2 flex items-center gap-1.5 sm:mt-2.5 sm:gap-2">
                            <Button
                              size="sm"
                              className="flex-1 bg-lime-500 px-2 text-[11px] font-bold text-slate-950 hover:bg-lime-400 sm:px-3 sm:text-xs"
                              disabled={p.stockBadge === 'HABIS'}
                              onClick={() =>
                                cart.addItem({
                                  productId: p.id,
                                  slug: p.slug,
                                  name: p.name,
                                  unit: p.baseUnit,
                                  price: Number(p.sellingPrice),
                                  qty: 1,
                                })
                              }
                            >
                              <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
                              <span className="sm:hidden">Beli</span>
                              <span className="hidden sm:inline">Keranjang WA</span>
                            </Button>
                            <Link
                              to="/produk/$slug"
                              params={{ slug: p.slug }}
                              className="inline-flex h-8 items-center justify-center rounded-md border border-emerald-700/60 bg-[#0d2617] px-2 text-[11px] font-medium text-emerald-100 transition-colors hover:border-lime-400/50 hover:text-lime-300 sm:px-2.5 sm:text-xs"
                            >
                              Detail
                            </Link>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}

              {/* Pagination */}
              {totalPages > 1 ? (
                <div className="flex items-center justify-between border-t border-emerald-800/60 pt-3 text-xs">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="border-emerald-700/60 bg-[#0e2718] text-white hover:bg-[#143722]"
                    disabled={safePage <= 1}
                    onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  >
                    Sebelumnya
                  </Button>
                  <span className="text-emerald-100/75 tabular-nums">
                    Halaman <strong className="text-white">{String(safePage)}</strong> dari{' '}
                    {String(totalPages)}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="border-emerald-700/60 bg-[#0e2718] text-white hover:bg-[#143722]"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                  >
                    Berikutnya
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </StorefrontLayout>
  );
}
