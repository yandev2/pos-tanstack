import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  ClipboardList,
  FileText,
  Leaf,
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
import { StorefrontLayout, type PublicLayoutResponse } from '../components/storefront-layout';
import { Badge, Button, Card } from '../components/ui';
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

  const starCounts = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: (item?.reviews ?? []).filter((r) => r.rating === star).length,
  }));

  return (
    <StorefrontLayout>
      <div className="bg-gradient-to-b from-[#0a1f13] via-[#0c2617] to-[#08190f] py-8 text-white">
        <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-6">
          {/* Breadcrumb & Back */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <nav
              aria-label="Breadcrumb"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-[#0e2718]/80 px-3 py-1.5 text-[11px] text-emerald-100/80"
            >
              <Link to="/" className="transition-colors hover:text-lime-300">
                Beranda
              </Link>
              <span aria-hidden="true" className="text-emerald-200/40">
                /
              </span>
              <Link to="/produk" className="transition-colors hover:text-lime-300">
                Produk
              </Link>
              {item ? (
                <>
                  <span aria-hidden="true" className="text-emerald-200/40">
                    /
                  </span>
                  <span className="max-w-[200px] truncate font-semibold text-white sm:max-w-xs">
                    {item.name}
                  </span>
                </>
              ) : null}
            </nav>

            <Link
              to="/produk"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-lime-400 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali ke Katalog
            </Link>
          </div>

          {isLoading ? (
            <Card className="border-emerald-800/60 bg-[#0e2718]/90 p-10 text-center text-xs text-emerald-100/75">
              Memuat detail produk...
            </Card>
          ) : isError || !item ? (
            <Card className="border-emerald-800/60 bg-[#0e2718]/90 p-10 text-center text-white">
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
              {/* Hero 2-Column Product Card */}
              <Card className="overflow-hidden border-emerald-800/60 bg-[#0e2718]/90 p-5 text-white shadow-xl sm:p-6">
                <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
                  {/* Left: Photo Gallery */}
                  <div className="space-y-3 lg:col-span-6">
                    <div className="relative overflow-hidden rounded-2xl border border-emerald-800/70 bg-emerald-950">
                      {activeImageUrl ? (
                        <img
                          src={resolveApiUrl(activeImageUrl)}
                          alt={item.name}
                          fetchPriority="high"
                          decoding="async"
                          className="h-64 w-full object-cover object-center sm:h-96"
                        />
                      ) : (
                        <div className="flex h-64 w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 text-lime-300/80 sm:h-96">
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

                      {item.badgeLabel ? (
                        <span className="absolute left-3 top-3 rounded-lg bg-lime-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 shadow-sm">
                          {item.badgeLabel}
                        </span>
                      ) : null}

                      <span className="absolute right-3 top-3 rounded-lg bg-emerald-950/85 px-2.5 py-1 text-[11px] font-semibold text-emerald-50 backdrop-blur-xs">
                        Stok {formatQty(item.stockQty)} {item.baseUnit}
                      </span>
                    </div>

                    {gallery.length > 1 ? (
                      <div className="flex items-center gap-2.5">
                        {gallery.map((imgUrl, idx) => (
                          <button
                            key={imgUrl}
                            type="button"
                            onClick={() => setSelectedImageIdx(idx)}
                            className={cn(
                              'overflow-hidden rounded-xl border-2 transition-all',
                              selectedImageIdx === idx
                                ? 'border-lime-400 ring-2 ring-lime-400/30'
                                : 'border-emerald-800/70 opacity-75 hover:opacity-100',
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
                  <div className="flex flex-col justify-between space-y-5 lg:col-span-6">
                    <div className="space-y-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={item.productType === 'BIBIT_SAWIT' ? 'success' : 'info'}>
                          {item.productType === 'BIBIT_SAWIT'
                            ? 'Bibit Kelapa Sawit'
                            : 'Pupuk Perkebunan'}
                        </Badge>
                        <Badge
                          tone={
                            item.stockBadge === 'TERSEDIA'
                              ? 'success'
                              : item.stockBadge === 'STOK_TERBATAS'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {item.stockBadge.replace('_', ' ')}
                        </Badge>
                        <span className="font-mono text-[11px] text-emerald-200/65">
                          SKU: {item.sku}
                        </span>
                      </div>

                      <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                        {item.name}
                      </h1>

                      {/* Rating summary button */}
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        {item.reviewsCount > 0 && item.avgRating !== null ? (
                          <button
                            type="button"
                            onClick={jumpToReviewsTab}
                            className="inline-flex items-center gap-1.5 rounded-md border border-lime-400/30 bg-lime-400/10 px-2.5 py-1 text-[11px] text-lime-200 transition-colors hover:bg-lime-400/20"
                          >
                            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                            <strong className="font-bold text-white">
                              {item.avgRating.toFixed(1)}
                            </strong>
                            <span className="text-emerald-100/80">
                              ({String(item.reviewsCount)} ulasan terverifikasi)
                            </span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-200/70">
                            <ShieldCheck className="h-3.5 w-3.5 text-lime-400" />
                            Stok resmi langsung dari unit pembibitan &amp; gudang
                          </span>
                        )}
                      </div>

                      {/* Price */}
                      <div className="flex flex-wrap items-baseline gap-2 pt-0.5">
                        <p className="text-lg font-bold tabular-nums text-lime-400 sm:text-xl">
                          {formatRupiah(item.sellingPrice)}
                          <span className="text-xs font-normal text-emerald-200/70">
                            {' '}
                            / {item.baseUnit}
                          </span>
                        </p>
                        {item.compareAtPrice &&
                        Number(item.compareAtPrice) > Number(item.sellingPrice) ? (
                          <span className="text-xs text-emerald-200/50 line-through tabular-nums">
                            {formatRupiah(item.compareAtPrice)}
                          </span>
                        ) : null}
                      </div>

                      {/* Short Description */}
                      <p className="text-xs leading-relaxed text-emerald-100/85 sm:text-sm">
                        {item.shortDescription ??
                          'Produk perkebunan resmi berkualitas teruji dan siap kirim langsung ke kebun Anda.'}
                      </p>

                      {/* 3 Highlights */}
                      {item.highlights.length > 0 ? (
                        <ul className="space-y-2 rounded-xl border border-emerald-800/60 bg-[#091c11]/70 p-3.5">
                          {item.highlights.map((hl) => (
                            <li key={hl} className="flex items-start gap-2 text-xs text-emerald-50">
                              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime-400" />
                              <span>{hl}</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}

                      {/* Mentoring Benefit */}
                      {item.hasMentoringBenefit ? (
                        <div className="flex items-start gap-2.5 rounded-xl border border-lime-400/35 bg-lime-400/10 p-3 text-xs text-lime-200">
                          <Award className="mt-0.5 h-4 w-4 shrink-0 text-lime-400" />
                          <div>
                            <p className="font-semibold text-lime-300">
                              Benefit Pendampingan Ahli {String(item.mentoringDurationMonths)} Bulan
                            </p>
                            <p className="mt-0.5 text-[11px] text-emerald-100/80">
                              Otomatis aktif untuk pembelian minimal{' '}
                              <strong className="text-white">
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
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-200/75">
                            Pilih Kelompok Umur Bibit (Opsional)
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
                                      ? 'border-lime-400 bg-lime-400/15 text-lime-200'
                                      : 'border-emerald-700/60 bg-[#081a0f] text-white hover:bg-[#12311f]',
                                  )}
                                >
                                  <p className="font-semibold">Umur {String(g.ageMonths)} Bulan</p>
                                  <p className="text-[11px] text-emerald-200/75">
                                    Stok: {formatQty(g.availableQty)} {item.baseUnit}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}
                    </div>

                    {/* Qty & Action Buttons */}
                    <div className="space-y-3 border-t border-emerald-800/60 pt-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center overflow-hidden rounded-lg border border-emerald-700/70 bg-[#081a0f]">
                          <button
                            type="button"
                            onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                            aria-label="Kurangi jumlah"
                            className="flex h-10 w-10 items-center justify-center text-emerald-100 transition-colors hover:bg-emerald-800/50"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            aria-label="Jumlah pembelian"
                            value={qty}
                            onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                            className="h-10 w-16 bg-transparent text-center text-xs font-bold tabular-nums text-white focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          />
                          <button
                            type="button"
                            onClick={() => setQty((prev) => prev + 1)}
                            aria-label="Tambah jumlah"
                            className="flex h-10 w-10 items-center justify-center text-emerald-100 transition-colors hover:bg-emerald-800/50"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <span className="text-xs text-emerald-200/75">{item.baseUnit}</span>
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
                          className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-emerald-600/70 bg-emerald-950/80 px-4 text-xs font-semibold text-emerald-50 transition-colors hover:border-lime-400/60 hover:bg-emerald-900"
                        >
                          <MessageCircle className="h-4 w-4 text-lime-400" />
                          Konsultasi via WhatsApp
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>

              {/* 4-Tab Product Information & Verified Reviews */}
              <div ref={tabsRef} className="scroll-mt-24">
                <Card className="overflow-hidden border-emerald-800/60 bg-[#0e2718]/90 p-0 text-white shadow-xl">
                  <div
                    role="tablist"
                    aria-label="Informasi Detail Produk"
                    className="flex flex-wrap gap-1 border-b border-emerald-800/70 bg-[#091c11]/80 px-3 pt-3 sm:px-5"
                  >
                    {(
                      [
                        { id: 'description', label: 'Deskripsi', icon: FileText },
                        { id: 'specifications', label: 'Spesifikasi', icon: ClipboardList },
                        { id: 'care', label: 'Cara Perawatan', icon: Leaf },
                        {
                          id: 'reviews',
                          label: `Ulasan (${String(item.reviewsCount)})`,
                          icon: MessageSquareQuote,
                        },
                      ] as const
                    ).map((tab) => {
                      const Icon = tab.icon;
                      const active = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setActiveTab(tab.id)}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-t-lg border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors',
                            active
                              ? 'border-lime-400 bg-[#0e2718] text-lime-300'
                              : 'border-transparent text-emerald-100/70 hover:text-white',
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="p-5 sm:p-6">
                    {activeTab === 'description' ? (
                      <div className="space-y-4">
                        {item.descriptionHtml ? (
                          <div
                            className="rich-content text-sm text-emerald-50/90"
                            dangerouslySetInnerHTML={{ __html: item.descriptionHtml }}
                          />
                        ) : (
                          <p className="text-xs leading-relaxed text-emerald-100/80">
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
                              className="inline-flex items-center gap-2 rounded-lg border border-lime-400/40 bg-lime-400/10 px-4 py-2 text-xs font-semibold text-lime-300 transition-colors hover:bg-lime-400/20"
                            >
                              <Play className="h-3.5 w-3.5 fill-current" />
                              Tonton Video Profil Produk
                            </a>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {activeTab === 'specifications' ? (
                      item.specificationsHtml ? (
                        <div
                          className="rich-content text-sm text-emerald-50/90"
                          dangerouslySetInnerHTML={{ __html: item.specificationsHtml }}
                        />
                      ) : (
                        <p className="text-xs text-emerald-100/75">
                          Spesifikasi teknis produk ini dapat ditanyakan langsung kepada admin kami
                          melalui WhatsApp.
                        </p>
                      )
                    ) : null}

                    {activeTab === 'care' ? (
                      item.careInstructionsHtml ? (
                        <div
                          className="rich-content text-sm text-emerald-50/90"
                          dangerouslySetInnerHTML={{ __html: item.careInstructionsHtml }}
                        />
                      ) : (
                        <p className="text-xs text-emerald-100/75">
                          Panduan dosis dan perawatan lapangan tersedia melalui layanan konsultasi
                          tim agronomi kami.
                        </p>
                      )
                    ) : null}

                    {activeTab === 'reviews' ? (
                      <div className="space-y-6">
                        {/* Rating Overview + Distribution */}
                        <div className="grid gap-5 rounded-xl border border-emerald-800/60 bg-[#091c11]/70 p-4 sm:grid-cols-12 sm:p-5">
                          <div className="flex flex-col items-center justify-center border-b border-emerald-800/60 pb-4 text-center sm:col-span-4 sm:border-b-0 sm:border-r sm:pb-0 sm:pr-5">
                            <p className="text-4xl font-extrabold tabular-nums text-lime-400">
                              {item.avgRating !== null ? item.avgRating.toFixed(1) : '—'}
                            </p>
                            <div className="mt-1.5 flex items-center gap-0.5 text-amber-400">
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
                            <p className="mt-1.5 text-xs text-emerald-100/75">
                              {item.reviewsCount > 0
                                ? `Berdasarkan ${String(item.reviewsCount)} ulasan terverifikasi`
                                : 'Belum ada ulasan terverifikasi'}
                            </p>
                          </div>

                          <div className="space-y-2 sm:col-span-8">
                            {starCounts.map(({ star, count }) => {
                              const pct =
                                item.reviewsCount > 0
                                  ? Math.round((count / item.reviewsCount) * 100)
                                  : 0;
                              return (
                                <div key={star} className="flex items-center gap-2.5 text-xs">
                                  <span className="inline-flex w-10 items-center justify-end gap-0.5 font-medium tabular-nums text-emerald-100/85">
                                    {star}
                                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                  </span>
                                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-emerald-950">
                                    <div
                                      className="h-full rounded-full bg-lime-400 transition-all"
                                      style={{ width: `${String(pct)}%` }}
                                    />
                                  </div>
                                  <span className="w-8 text-right text-[11px] tabular-nums text-emerald-200/70">
                                    {String(count)}
                                  </span>
                                </div>
                              );
                            })}
                            <p className="pt-1 text-[11px] text-emerald-200/65">
                              Seluruh ulasan berasal dari tautan nota terverifikasi yang dikirimkan
                              kepada pembeli setelah transaksi selesai.
                            </p>
                          </div>
                        </div>

                        {/* Reviews List */}
                        {item.reviews.length === 0 ? (
                          <div className="rounded-xl border border-emerald-800/50 bg-[#091c11]/50 px-4 py-8 text-center">
                            <MessageSquareQuote className="mx-auto h-7 w-7 text-lime-400/60" />
                            <p className="mt-2 text-xs font-medium text-white">
                              Belum ada ulasan untuk produk ini
                            </p>
                            <p className="mt-1 text-[11px] text-emerald-100/70">
                              Setelah bertransaksi, pembeli menerima tautan ulasan khusus pada nota
                              untuk membagikan pengalamannya.
                            </p>
                          </div>
                        ) : (
                          <div className="grid gap-3.5 md:grid-cols-2">
                            {item.reviews.map((rev) => (
                              <div
                                key={rev.id}
                                className="rounded-xl border border-emerald-800/60 bg-[#091c11]/70 p-4"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <p className="text-xs font-bold text-white">
                                      {rev.displayName}
                                    </p>
                                    {rev.isVerifiedBuyer ? (
                                      <span className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] font-medium text-lime-300">
                                        <CheckCircle2 className="h-3 w-3" />
                                        Pembeli Terverifikasi
                                      </span>
                                    ) : null}
                                  </div>
                                  <span className="text-[10.5px] text-emerald-200/60">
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
                </Card>
              </div>

              {/* Related Products */}
              {item.relatedProducts.length > 0 ? (
                <section className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-white sm:text-lg">Produk Lainnya</h2>
                    <Link
                      to="/produk"
                      className="text-xs font-semibold text-lime-400 hover:underline"
                    >
                      Lihat Semua Katalog →
                    </Link>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {item.relatedProducts.map((rel) => (
                      <Link
                        key={rel.id}
                        to="/produk/$slug"
                        params={{ slug: rel.slug }}
                        className="group overflow-hidden rounded-xl border border-emerald-800/60 bg-[#0e2718]/90 transition-all hover:-translate-y-1 hover:border-lime-400/50"
                      >
                        <div className="relative h-36 w-full overflow-hidden bg-emerald-950">
                          {rel.imageUrl ? (
                            <img
                              src={resolveApiUrl(rel.imageUrl)}
                              alt={rel.name}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-900 to-emerald-950 text-lime-400/75">
                              <Sprout className="h-9 w-9" />
                            </div>
                          )}
                          {rel.badgeLabel ? (
                            <span className="absolute left-2.5 top-2.5 rounded-md bg-lime-500 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                              {rel.badgeLabel}
                            </span>
                          ) : null}
                        </div>
                        <div className="space-y-1.5 p-3.5">
                          <p className="line-clamp-2 text-xs font-bold text-white transition-colors group-hover:text-lime-300">
                            {rel.name}
                          </p>
                          {rel.reviewsCount > 0 && rel.avgRating !== null ? (
                            <div className="inline-flex items-center gap-1 text-[11px] text-emerald-100/80">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                              <span className="font-semibold text-white">
                                {rel.avgRating.toFixed(1)}
                              </span>
                              <span>({String(rel.reviewsCount)})</span>
                            </div>
                          ) : null}
                          <p className="text-sm font-extrabold tabular-nums text-lime-400">
                            {formatRupiah(rel.sellingPrice)}
                            <span className="text-[10.5px] font-normal text-emerald-200/70">
                              {' '}
                              / {rel.baseUnit}
                            </span>
                          </p>
                        </div>
                      </Link>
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
