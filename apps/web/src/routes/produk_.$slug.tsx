import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  MessageCircle,
  MessageSquareQuote,
  Minus,
  Package,
  Play,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sprout,
  Star,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  StorefrontCategoryBadge,
  StorefrontStockBadge,
  storefrontPhotoBadgeClass,
} from '../components/shared/storefront-badges';
import { StorefrontProductCard } from '../components/shared/storefront-product-card';
import { StorefrontLayout, type PublicLayoutResponse } from '../components/storefront-layout';
import { Button, Card } from '../components/ui';
import { apiFetch, resolveApiUrl } from '../lib/api-client';
import { formatQty, formatRupiah } from '../lib/format';
import { cn } from '../lib/utils';
import { useWaCart } from '../lib/wa-cart';

interface PublicRelatedProduct {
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
  readonly avgRating: number | null;
  readonly reviewsCount: number;
}

interface PublicProductReviewItem {
  readonly id: string;
  readonly displayName: string;
  readonly rating: number;
  readonly comment: string;
  readonly isVerifiedBuyer: boolean;
  readonly createdAt: string;
}

interface PublicProductDetailResponse {
  readonly item: {
    readonly id: string;
    readonly sku: string;
    readonly slug: string;
    readonly name: string;
    readonly productType: string;
    readonly baseUnit: string;
    readonly sellingPrice: string;
    readonly compareAtPrice: string | null;
    readonly badgeLabel: string | null;
    readonly stockBadge: string;
    readonly stockQty: string;
    readonly shortDescription: string | null;
    readonly descriptionHtml: string | null;
    readonly specificationsHtml: string | null;
    readonly careInstructionsHtml: string | null;
    readonly highlights: readonly string[];
    readonly videoUrl: string | null;
    readonly imageUrl: string | null;
    readonly secondaryImageUrl: string | null;
    readonly images: readonly string[];
    readonly avgRating: number | null;
    readonly reviewsCount: number;
    readonly hasMentoringBenefit: boolean;
    readonly mentoringDurationMonths: number;
    readonly mentoringMinQty: string;
    readonly availableAgeGroups: readonly {
      readonly batchCode: string;
      readonly ageMonths: number;
      readonly availableQty: string;
    }[];
    readonly ratingBreakdown?: Readonly<Record<1 | 2 | 3 | 4 | 5, number>>;
    readonly reviews: readonly PublicProductReviewItem[];
    readonly relatedProducts: readonly PublicRelatedProduct[];
  };
}

type DetailTab = 'description' | 'specifications' | 'care' | 'reviews';

export const Route = createFileRoute('/produk_/$slug')({
  component: PublicProductDetailPage,
});

function buildProductConsultWaUrl(phone: string, productName: string, sku: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const normalized = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
      ? digits
      : `62${digits}`;
  const text = encodeURIComponent(
    `Halo Admin, saya ingin berkonsultasi mengenai produk *${productName}* (${sku}). Apakah stok saat ini tersedia?`,
  );
  return `https://wa.me/${normalized}?text=${text}`;
}

function PublicProductDetailPage() {
  const { slug } = Route.useParams();
  const cart = useWaCart();
  const [qty, setQty] = useState(1);
  const [selectedAgeNote, setSelectedAgeNote] = useState<string | undefined>(undefined);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [activeTab, setActiveTab] = useState<DetailTab>('description');
  const [addedFlash, setAddedFlash] = useState(false);
  const tabsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setQty(1);
    setSelectedAgeNote(undefined);
    setSelectedImageIdx(0);
    setActiveTab('description');
  }, [slug]);

  const layoutQuery = useQuery({
    queryKey: ['public-layout'],
    queryFn: () => apiFetch<PublicLayoutResponse>('/api/public/layout'),
    staleTime: 60_000,
    retry: false,
  });

  const { data, isLoading, isError } = useQuery({
    queryKey: ['public-product', slug],
    staleTime: 30_000,
    queryFn: () => apiFetch<PublicProductDetailResponse>(`/api/public/products/${slug}`),
  });

  const item = data?.item;
  const whatsappAdmin = layoutQuery.data?.cms.whatsappAdmin ?? '628110000001';

  const handleAddToCart = () => {
    if (!item || item.stockBadge === 'HABIS') return;
    cart.addItem({
      productId: item.id,
      slug: item.slug,
      name: item.name,
      unit: item.baseUnit,
      price: Number(item.sellingPrice),
      qty,
      ageNote: selectedAgeNote,
    });
    setAddedFlash(true);
    window.setTimeout(() => setAddedFlash(false), 1800);
  };

  const jumpToReviewsTab = () => {
    setActiveTab('reviews');
    tabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const gallery = item?.images ?? [];
  const activeImageUrl = gallery[selectedImageIdx] ?? gallery[0] ?? item?.imageUrl ?? null;

  const starCounts = ([5, 4, 3, 2, 1] as const).map((star) => ({
    star,
    count:
      item?.ratingBreakdown?.[star] ??
      (item?.reviews ?? []).filter((r) => r.rating === star).length,
  }));

  return (
    <StorefrontLayout>
      <div className="bg-gradient-to-b from-[#0a1f13] via-[#0c2617] to-[#08190f] py-6 text-white sm:py-9">
        <div className="mx-auto max-w-6xl space-y-10 px-4 sm:px-6">
          {/* Clean Breadcrumb Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-800/45 pb-3.5">
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-1.5 text-xs text-emerald-100/70"
            >
              <Link to="/" className="shrink-0 transition-colors hover:text-white">
                Beranda
              </Link>
              <span aria-hidden="true" className="text-emerald-200/35">
                /
              </span>
              <Link to="/produk" className="shrink-0 transition-colors hover:text-white">
                Katalog
              </Link>
              {item ? (
                <>
                  <span aria-hidden="true" className="text-emerald-200/35">
                    /
                  </span>
                  <span className="max-w-[200px] truncate font-medium text-lime-300 sm:max-w-md">
                    {item.name}
                  </span>
                </>
              ) : null}
            </nav>

            <Link
              to="/produk"
              className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-emerald-100/80 transition-colors hover:text-lime-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali ke Katalog</span>
            </Link>
          </div>

          {isLoading ? (
            <div className="grid gap-8 lg:grid-cols-12">
              <div className="h-80 animate-pulse rounded-xl border border-emerald-800/50 bg-[#0b2114]/70 lg:col-span-6 sm:h-[420px]" />
              <div className="space-y-4 lg:col-span-6">
                <div className="h-5 w-36 animate-pulse rounded bg-emerald-900/60" />
                <div className="h-8 w-3/4 animate-pulse rounded bg-emerald-900/60" />
                <div className="h-7 w-44 animate-pulse rounded bg-emerald-900/60" />
                <div className="h-24 w-full animate-pulse rounded bg-emerald-900/50" />
              </div>
            </div>
          ) : isError || !item ? (
            <Card className="border-emerald-800/60 bg-[#0b2114]/80 py-12 text-center text-white">
              <Sprout className="mx-auto h-9 w-9 text-lime-400/70" />
              <p className="mt-3 text-sm font-semibold">Produk tidak ditemukan</p>
              <p className="mt-1 text-xs text-emerald-100/70">
                Produk yang Anda cari mungkin sudah tidak aktif atau dipindahkan.
              </p>
              <Link
                to="/produk"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-lime-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-lime-400"
              >
                Jelajahi Katalog Produk
              </Link>
            </Card>
          ) : (
            <>
              {/* Hero 2-Column Product Layout (Clean, No Heavy Outer Box) */}
              <div className="grid gap-7 lg:grid-cols-12 lg:gap-10">
                {/* Left: Photo Gallery */}
                <div className="space-y-3 lg:col-span-6">
                  <div className="relative overflow-hidden rounded-xl border border-emerald-800/60 bg-emerald-950">
                    {activeImageUrl ? (
                      <img
                        src={resolveApiUrl(activeImageUrl)}
                        alt={item.name}
                        fetchPriority="high"
                        decoding="async"
                        className="h-72 w-full object-cover object-center sm:h-[420px]"
                      />
                    ) : (
                      <div className="flex h-72 w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-lime-300/80 sm:h-[420px]">
                        {item.productType === 'BIBIT_SAWIT' ? (
                          <Sprout className="h-16 w-16" />
                        ) : (
                          <Package className="h-16 w-16" />
                        )}
                        <span className="text-xs font-medium text-emerald-100/70">
                          {item.productType === 'BIBIT_SAWIT'
                            ? 'Bibit Kelapa Sawit Resmi'
                            : 'Pupuk Perkebunan Resmi'}
                        </span>
                      </div>
                    )}

                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#081a0f]/80 via-[#081a0f]/25 to-transparent"
                    />

                    {item.badgeLabel ? (
                      <span
                        className={`absolute left-3 top-3 ${storefrontPhotoBadgeClass('default')}`}
                      >
                        {item.badgeLabel}
                      </span>
                    ) : null}

                    <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
                      <StorefrontCategoryBadge
                        productType={item.productType}
                        long
                        variant="overlay"
                      />
                      <StorefrontStockBadge
                        stockBadge={item.stockBadge}
                        label={`Stok ${formatQty(item.stockQty)} ${item.baseUnit}`}
                        variant="overlay"
                      />
                    </div>
                  </div>

                  {gallery.length > 1 ? (
                    <div className="flex items-center gap-2.5">
                      {gallery.map((imgUrl, idx) => (
                        <button
                          key={imgUrl}
                          type="button"
                          onClick={() => setSelectedImageIdx(idx)}
                          className={cn(
                            'overflow-hidden rounded-lg border-2 transition-all',
                            selectedImageIdx === idx
                              ? 'border-lime-400'
                              : 'border-emerald-800/70 opacity-65 hover:opacity-100',
                          )}
                          aria-label={`Lihat foto ${String(idx + 1)}`}
                        >
                          <img
                            src={resolveApiUrl(imgUrl)}
                            alt={`${item.name} — foto ${String(idx + 1)}`}
                            decoding="async"
                            className="h-16 w-20 object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* Right: Key Info, Highlights & CTA */}
                <div className="flex flex-col justify-between space-y-6 lg:col-span-6">
                  <div className="space-y-4">
                    {/* Meta row: SKU & Rating */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-emerald-200/70">
                      <span className="font-mono text-[11px] uppercase tracking-wide text-emerald-200/60">
                        {item.sku}
                      </span>
                      <span aria-hidden="true" className="text-emerald-700">
                        ·
                      </span>
                      {item.reviewsCount > 0 && item.avgRating !== null ? (
                        <button
                          type="button"
                          onClick={jumpToReviewsTab}
                          className="inline-flex items-center gap-1 text-xs text-emerald-100/85 transition-colors hover:text-lime-300"
                        >
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          <strong className="font-semibold text-white">
                            {item.avgRating.toFixed(1)}
                          </strong>
                          <span className="underline decoration-emerald-600 underline-offset-4">
                            ({String(item.reviewsCount)} ulasan)
                          </span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[11.5px] text-emerald-200/70">
                          <ShieldCheck className="h-3.5 w-3.5 text-lime-400/90" />
                          Stok resmi langsung dari unit pembibitan
                        </span>
                      )}
                    </div>

                    {/* Product Title & Price */}
                    <div className="space-y-2">
                      <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                        {item.name}
                      </h1>
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <p className="text-2xl font-extrabold tabular-nums text-lime-400">
                          {formatRupiah(item.sellingPrice)}
                          <span className="text-xs font-normal text-emerald-200/70">
                            {' '}
                            / {item.baseUnit}
                          </span>
                        </p>
                        {item.compareAtPrice &&
                        Number(item.compareAtPrice) > Number(item.sellingPrice) ? (
                          <span className="text-sm tabular-nums text-emerald-200/50 line-through">
                            {formatRupiah(item.compareAtPrice)}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {/* Short Description */}
                    <p className="text-sm leading-relaxed text-emerald-100/80">
                      {item.shortDescription ??
                        'Produk perkebunan resmi berkualitas teruji dan siap kirim langsung ke kebun Anda.'}
                    </p>

                    {/* Clean Borderless Highlights */}
                    {item.highlights.length > 0 ? (
                      <ul className="space-y-2 pt-1">
                        {item.highlights.map((hl) => (
                          <li
                            key={hl}
                            className="flex items-start gap-2.5 text-xs leading-relaxed text-emerald-50/90 sm:text-[13px]"
                          >
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime-400/90" />
                            <span>{hl}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    {/* Mentoring Benefit (Editorial Left-Accent Strip) */}
                    {item.hasMentoringBenefit ? (
                      <div className="flex items-start gap-2.5 border-l-2 border-lime-400/70 bg-emerald-950/55 py-2.5 pl-3.5 pr-3 text-xs">
                        <Award className="mt-0.5 h-4 w-4 shrink-0 text-lime-400" />
                        <div>
                          <p className="font-semibold text-white">
                            Termasuk Pendampingan Ahli {String(item.mentoringDurationMonths)} Bulan
                          </p>
                          <p className="mt-0.5 text-[11.5px] text-emerald-100/75">
                            Aktif otomatis untuk pembelian minimal{' '}
                            <strong className="font-medium text-lime-300">
                              {formatQty(item.mentoringMinQty)} {item.baseUnit}
                            </strong>
                            .
                          </p>
                        </div>
                      </div>
                    ) : null}

                    {/* Seedling Age Groups */}
                    {item.availableAgeGroups.length > 0 ? (
                      <div className="space-y-2 pt-1">
                        <p className="text-xs font-medium text-emerald-100/80">
                          Kelompok Umur Bibit
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {item.availableAgeGroups.map((g) => {
                            const note = `Kelompok ${g.batchCode} • Umur ${String(g.ageMonths)} bln`;
                            const active = selectedAgeNote === note;
                            return (
                              <button
                                key={g.batchCode}
                                type="button"
                                onClick={() => setSelectedAgeNote(active ? undefined : note)}
                                className={cn(
                                  'rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                                  active
                                    ? 'border-lime-400/70 bg-lime-400/12 text-lime-200'
                                    : 'border-emerald-800/70 bg-[#0b2114]/80 text-white hover:border-emerald-700 hover:bg-[#112e1d]',
                                )}
                              >
                                <p className="font-semibold">Umur {String(g.ageMonths)} Bulan</p>
                                <p className="text-[11px] text-emerald-200/70">
                                  Stok {formatQty(g.availableQty)} {item.baseUnit}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Qty & Action Buttons */}
                  <div className="space-y-3 border-t border-emerald-800/50 pt-5">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-medium text-emerald-100/75">Jumlah</span>
                      <div className="flex items-center overflow-hidden rounded-lg border border-emerald-800/80 bg-[#081a0f]">
                        <button
                          type="button"
                          onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                          aria-label="Kurangi jumlah"
                          className="flex h-9 w-9 items-center justify-center text-emerald-100 transition-colors hover:bg-emerald-800/50"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          aria-label="Jumlah pembelian"
                          value={qty}
                          onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                          className="h-9 w-16 bg-transparent text-center text-xs font-bold tabular-nums text-white focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          onClick={() => setQty((prev) => prev + 1)}
                          aria-label="Tambah jumlah"
                          className="flex h-9 w-9 items-center justify-center text-emerald-100 transition-colors hover:bg-emerald-800/50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <span className="text-xs text-emerald-200/65">{item.baseUnit}</span>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <Button
                        className="h-10 bg-lime-500 font-bold text-slate-950 hover:bg-lime-400"
                        disabled={item.stockBadge === 'HABIS'}
                        onClick={handleAddToCart}
                      >
                        {addedFlash ? (
                          <>
                            <Check className="h-4 w-4" />
                            Masuk Keranjang!
                          </>
                        ) : (
                          <>
                            <ShoppingBag className="h-4 w-4" />
                            Tambah ke Keranjang WA
                          </>
                        )}
                      </Button>
                      <a
                        href={buildProductConsultWaUrl(whatsappAdmin, item.name, item.sku)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-emerald-700/70 bg-transparent px-4 text-xs font-semibold text-emerald-50 transition-colors hover:border-lime-400/50 hover:bg-emerald-900/40"
                      >
                        <MessageCircle className="h-4 w-4 text-lime-400" />
                        Konsultasi via WhatsApp
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              {/* Product Details & Verified Reviews Tabs (Flat, Editorial) */}
              <section ref={tabsRef} className="scroll-mt-24 pt-2">
                <div
                  role="tablist"
                  aria-label="Informasi Detail Produk"
                  className="no-scrollbar flex items-center gap-6 overflow-x-auto border-b border-emerald-800/55"
                >
                  {(
                    [
                      { id: 'description', label: 'Deskripsi' },
                      { id: 'specifications', label: 'Spesifikasi' },
                      { id: 'care', label: 'Cara Perawatan' },
                      {
                        id: 'reviews',
                        label: `Ulasan (${String(item.reviewsCount)})`,
                      },
                    ] as const
                  ).map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(tab.id)}
                        className={cn(
                          'relative whitespace-nowrap pb-3 text-xs font-semibold transition-colors sm:text-sm',
                          active
                            ? 'text-lime-300 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-lime-400'
                            : 'text-emerald-100/65 hover:text-white',
                        )}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="pt-6">
                  {activeTab === 'description' ? (
                    <div className="max-w-4xl space-y-4">
                      {item.descriptionHtml ? (
                        <div
                          className="rich-content text-sm leading-relaxed text-emerald-50/90"
                          dangerouslySetInnerHTML={{ __html: item.descriptionHtml }}
                        />
                      ) : (
                        <p className="text-sm leading-relaxed text-emerald-100/80">
                          {item.shortDescription ??
                            'Deskripsi detail produk belum ditambahkan oleh admin.'}
                        </p>
                      )}
                      {item.videoUrl ? (
                        <div className="pt-2">
                          <a
                            href={item.videoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-4 py-2 text-xs font-semibold text-lime-300 transition-colors hover:border-lime-400/50 hover:bg-emerald-900/50"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            Tonton Video Profil Produk
                          </a>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {activeTab === 'specifications' ? (
                    <div className="max-w-4xl">
                      {item.specificationsHtml ? (
                        <div
                          className="rich-content text-sm leading-relaxed text-emerald-50/90"
                          dangerouslySetInnerHTML={{ __html: item.specificationsHtml }}
                        />
                      ) : (
                        <p className="text-xs text-emerald-100/75">
                          Spesifikasi teknis produk ini dapat ditanyakan langsung kepada admin kami
                          melalui WhatsApp.
                        </p>
                      )}
                    </div>
                  ) : null}

                  {activeTab === 'care' ? (
                    <div className="max-w-4xl">
                      {item.careInstructionsHtml ? (
                        <div
                          className="rich-content text-sm leading-relaxed text-emerald-50/90"
                          dangerouslySetInnerHTML={{ __html: item.careInstructionsHtml }}
                        />
                      ) : (
                        <p className="text-xs text-emerald-100/75">
                          Panduan dosis dan perawatan lapangan tersedia melalui layanan konsultasi
                          tim agronomi kami.
                        </p>
                      )}
                    </div>
                  ) : null}

                  {activeTab === 'reviews' ? (
                    <div className="space-y-6">
                      {/* Rating Summary */}
                      <div className="grid gap-6 border-b border-emerald-800/45 pb-6 sm:grid-cols-12 sm:items-center">
                        <div className="flex items-center gap-4 sm:col-span-4 sm:flex-col sm:items-start sm:gap-1.5">
                          <p className="text-4xl font-extrabold tabular-nums text-lime-400">
                            {item.avgRating !== null ? item.avgRating.toFixed(1) : '—'}
                          </p>
                          <div>
                            <div className="flex items-center gap-0.5 text-amber-400">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <Star
                                  key={s}
                                  className={cn(
                                    'h-4 w-4',
                                    item.avgRating !== null && s <= Math.round(item.avgRating)
                                      ? 'fill-current'
                                      : 'text-emerald-200/25',
                                  )}
                                />
                              ))}
                            </div>
                            <p className="mt-1 text-xs text-emerald-100/70">
                              {item.reviewsCount > 0
                                ? `Dari ${String(item.reviewsCount)} ulasan terverifikasi`
                                : 'Belum ada ulasan terverifikasi'}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-2 sm:col-span-8">
                          {starCounts.map(({ star, count }) => {
                            const pct =
                              item.reviewsCount > 0
                                ? Math.round((count / item.reviewsCount) * 100)
                                : 0;
                            return (
                              <div key={star} className="flex items-center gap-2.5 text-xs">
                                <span className="inline-flex w-9 items-center justify-end gap-0.5 font-medium tabular-nums text-emerald-100/80">
                                  {star}
                                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                </span>
                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-emerald-950/90">
                                  <div
                                    className="h-full rounded-full bg-lime-400 transition-all"
                                    style={{ width: `${String(pct)}%` }}
                                  />
                                </div>
                                <span className="w-7 text-right text-[11px] tabular-nums text-emerald-200/65">
                                  {String(count)}
                                </span>
                              </div>
                            );
                          })}
                          <p className="pt-1 text-[11px] text-emerald-200/60">
                            Seluruh ulasan berasal dari tautan nota terverifikasi setelah transaksi
                            selesai.
                          </p>
                        </div>
                      </div>

                      {/* Reviews List */}
                      {item.reviewsCount > item.reviews.length ? (
                        <p className="text-[11px] text-emerald-200/70">
                          Menampilkan {String(item.reviews.length)} ulasan terbaru dari total{' '}
                          {String(item.reviewsCount)} ulasan terverifikasi.
                        </p>
                      ) : null}
                      {item.reviews.length === 0 ? (
                        <div className="py-8 text-center">
                          <MessageSquareQuote className="mx-auto h-7 w-7 text-lime-400/55" />
                          <p className="mt-2 text-xs font-medium text-white">
                            Belum ada ulasan untuk produk ini
                          </p>
                          <p className="mt-1 text-[11px] text-emerald-100/65">
                            Pembeli menerima tautan ulasan khusus pada nota untuk membagikan
                            pengalamannya.
                          </p>
                        </div>
                      ) : (
                        <div className="grid gap-3.5 md:grid-cols-2">
                          {item.reviews.map((rev) => (
                            <div
                              key={rev.id}
                              className="rounded-xl border border-emerald-800/50 bg-[#0b2114]/75 p-4"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="text-xs font-semibold text-white">
                                    {rev.displayName}
                                  </p>
                                  {rev.isVerifiedBuyer ? (
                                    <span className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] font-medium text-lime-300/90">
                                      <CheckCircle2 className="h-3 w-3" />
                                      Pembeli Terverifikasi
                                    </span>
                                  ) : null}
                                </div>
                                <span className="text-[10.5px] text-emerald-200/55">
                                  {new Date(rev.createdAt).toLocaleDateString('id-ID', {
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                  })}
                                </span>
                              </div>
                              <div className="mt-2 flex items-center gap-0.5 text-amber-400">
                                {[1, 2, 3, 4, 5].map((s) => (
                                  <Star
                                    key={s}
                                    className={cn(
                                      'h-3.5 w-3.5',
                                      s <= rev.rating ? 'fill-current' : 'text-emerald-200/25',
                                    )}
                                  />
                                ))}
                              </div>
                              <p className="mt-2 text-xs leading-relaxed text-emerald-100/85">
                                {rev.comment}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              </section>

              {/* Related Products (Same Shared StorefrontProductCard) */}
              {item.relatedProducts.length > 0 ? (
                <section className="space-y-4 border-t border-emerald-800/45 pt-8">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-white sm:text-lg">Produk Lainnya</h2>
                    <Link
                      to="/produk"
                      className="text-xs font-semibold text-lime-400 hover:underline"
                    >
                      Lihat Semua Katalog →
                    </Link>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
                    {item.relatedProducts.map((rel) => (
                      <StorefrontProductCard
                        key={rel.id}
                        product={rel}
                        onAddToCart={() =>
                          cart.addItem({
                            productId: rel.id,
                            slug: rel.slug,
                            name: rel.name,
                            unit: rel.baseUnit,
                            price: Number(rel.sellingPrice),
                            qty: 1,
                          })
                        }
                      />
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>
      </div>
    </StorefrontLayout>
  );
}
