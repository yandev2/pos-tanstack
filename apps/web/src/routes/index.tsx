import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  Clock,
  MessageCircle,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Sprout,
  Star,
  Truck,
} from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { StorefrontLayout, type PublicLayoutResponse } from '../components/storefront-layout';
import { Badge, Button, Card } from '../components/ui';
import { apiFetch, resolveApiUrl } from '../lib/api-client';
import { buildBannerOverlayGradient } from '../lib/banner-overlay';
import { formatRupiah } from '../lib/format';
import { useWaCart } from '../lib/wa-cart';

interface CmsPublicItem {
  readonly id: string;
  readonly itemType: string;
  readonly title: string;
  readonly subtitle: string | null;
  readonly content: string;
  readonly imageUrl: string | null;
  readonly icon: string | null;
  readonly rating: number;
}

interface PublicHomeTestimonialItem {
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

interface PublicHomeResponse extends PublicLayoutResponse {
  readonly cms: PublicLayoutResponse['cms'] & {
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
    readonly bottomCtaTitle: string | null;
    readonly bottomCtaSubtitle: string | null;
    readonly bottomCtaImageUrl: string | null;
    readonly bottomCtaButtonLabel: string | null;
  };
  readonly stats: {
    readonly productsCount: number;
    readonly bibitCount: number;
    readonly pupukCount: number;
    readonly mentoringProductsCount: number;
  };
  readonly pillars: readonly CmsPublicItem[];
  readonly advantages: readonly CmsPublicItem[];
  readonly featuredProducts: readonly {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly productType: string;
    readonly baseUnit: string;
    readonly sellingPrice: string;
    readonly badgeLabel: string | null;
    readonly stockBadge: string;
    readonly shortDescription: string | null;
    readonly imageUrl: string | null;
    readonly avgRating: number | null;
    readonly reviewsCount: number;
  }[];
  readonly faqs: readonly CmsPublicItem[];
  readonly testimonials: readonly PublicHomeTestimonialItem[];
}

function renderCmsIcon(name: string | null, className: string) {
  switch (name) {
    case 'ShieldCheck':
      return <ShieldCheck className={className} />;
    case 'Award':
      return <Award className={className} />;
    case 'Truck':
      return <Truck className={className} />;
    case 'Clock':
      return <Clock className={className} />;
    case 'MessageCircle':
      return <MessageCircle className={className} />;
    case 'CheckCircle2':
      return <CheckCircle2 className={className} />;
    case 'Sparkles':
      return <Sparkles className={className} />;
    default:
      return <Sprout className={className} />;
  }
}

function useInfiniteAutoCarousel(itemCount: number, intervalMs = 3500) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [userPaused, setUserPaused] = useState(false);
  const [interactionPaused, setInteractionPaused] = useState(false);

  // Initialize scroll position at the middle copy (Copy 1) and silently wrap at edges
  useEffect(() => {
    if (typeof window === 'undefined' || itemCount < 2) return;
    const el = containerRef.current;
    if (!el) return;

    const getMetrics = () => {
      if (el.scrollWidth <= el.clientWidth + 8) return null;
      const first = el.children[0] as HTMLElement | undefined;
      const middleFirst = el.children[itemCount] as HTMLElement | undefined;
      if (!first || !middleFirst) return null;
      const singleSetWidth = middleFirst.offsetLeft - first.offsetLeft;
      const second = el.children[1] as HTMLElement | undefined;
      const step = second ? second.offsetLeft - first.offsetLeft : Math.round(el.clientWidth * 0.8);
      return { singleSetWidth, step };
    };

    const initMetrics = getMetrics();
    if (initMetrics && initMetrics.singleSetWidth > 0) {
      el.scrollTo({ left: initMetrics.singleSetWidth, behavior: 'auto' });
    }

    let settleTimer = 0;
    const handleScroll = () => {
      if (settleTimer) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        const metrics = getMetrics();
        if (!metrics || metrics.singleSetWidth <= 0) return;
        const { singleSetWidth } = metrics;
        if (el.scrollLeft < singleSetWidth * 0.45) {
          el.scrollTo({ left: el.scrollLeft + singleSetWidth, behavior: 'auto' });
        } else if (el.scrollLeft >= singleSetWidth * 1.85) {
          el.scrollTo({ left: el.scrollLeft - singleSetWidth, behavior: 'auto' });
        }
      }, 140);
    };

    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      if (settleTimer) window.clearTimeout(settleTimer);
      el.removeEventListener('scroll', handleScroll);
    };
  }, [itemCount]);

  // Auto-advance smoothly to the next card
  useEffect(() => {
    if (typeof window === 'undefined' || itemCount < 2) return;
    if (userPaused || interactionPaused) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const timer = window.setInterval(() => {
      const el = containerRef.current;
      if (!el || el.scrollWidth <= el.clientWidth + 8) return;
      const first = el.children[0] as HTMLElement | undefined;
      const second = el.children[1] as HTMLElement | undefined;
      const step =
        first && second ? second.offsetLeft - first.offsetLeft : Math.round(el.clientWidth * 0.8);
      el.scrollTo({ left: el.scrollLeft + step, behavior: 'smooth' });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [itemCount, intervalMs, userPaused, interactionPaused]);

  return {
    containerRef,
    userPaused,
    togglePause: () => setUserPaused((p) => !p),
    interactionProps: {
      onMouseEnter: () => setInteractionPaused(true),
      onMouseLeave: () => setInteractionPaused(false),
      onTouchStart: () => setInteractionPaused(true),
      onTouchEnd: () => setInteractionPaused(false),
      onFocus: () => setInteractionPaused(true),
      onBlur: () => setInteractionPaused(false),
    },
  };
}

export const Route = createFileRoute('/')({
  component: PublicHomePage,
});

function PublicHomePage() {
  const cart = useWaCart();
  const { data } = useQuery({
    queryKey: ['public-home'],
    queryFn: () => apiFetch<PublicHomeResponse>('/api/public/home'),
    staleTime: 60_000,
    retry: false,
  });

  const cms = data?.cms;
  const waAdmin = (cms?.whatsappAdmin ?? data?.store.whatsapp ?? '628110000001').replace(/\D/g, '');
  const heroBg = cms?.heroBackgroundImageUrl || cms?.heroImageUrl || null;
  const aboutImg = cms?.aboutImageUrl || cms?.heroImageUrl || null;

  const pillars = data?.pillars ?? [];
  const advantages = data?.advantages ?? [];
  const testimonials = data?.testimonials ?? [];
  const faqs = data?.faqs ?? [];
  const featuredProducts = data?.featuredProducts ?? [];
  const visiblePillars = pillars.slice(0, 5);
  const advantagesCarousel = useInfiniteAutoCarousel(advantages.length, 3400);
  const testimonialsCarousel = useInfiniteAutoCarousel(testimonials.length, 3800);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof CSS === 'undefined') return;
    if (
      CSS.supports('(animation-timeline: view()) and (animation-range: entry)') ||
      !window.matchMedia('(prefers-reduced-motion: no-preference)').matches
    ) {
      return;
    }

    const targets = Array.from(document.querySelectorAll<HTMLElement>('.scroll-reveal'));
    if (targets.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.remove('scroll-reveal-pending');
            entry.target.classList.add('scroll-reveal-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -24px 0px' },
    );

    for (const el of targets) {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) {
        el.classList.add('scroll-reveal-visible');
      } else {
        el.classList.add('scroll-reveal-pending');
        observer.observe(el);
      }
    }

    return () => observer.disconnect();
  }, [
    visiblePillars.length,
    advantages.length,
    testimonials.length,
    faqs.length,
    featuredProducts.length,
  ]);

  return (
    <StorefrontLayout
      storeName={cms?.siteName ?? data?.store.name}
      adminWhatsapp={cms?.whatsappAdmin ?? data?.store.whatsapp}
      address={cms?.storeAddress ?? data?.store.address}
      openingHours={cms?.openingHours}
    >
      {/* Hero + Strip Pilar */}
      <section className="relative isolate overflow-hidden bg-[#0d2616] text-white">
        {heroBg ? (
          <img
            src={resolveApiUrl(heroBg)}
            alt={cms?.heroTitle ?? 'Hero Banner'}
            fetchPriority="high"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        ) : null}
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background: buildBannerOverlayGradient(cms?.heroOverlayOpacity),
          }}
        />

        <div className="relative z-10 mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-16">
          <div className="hero-fade-in max-w-2xl">
            <Badge
              tone="success"
              className="border border-lime-400/35 bg-lime-400/15 text-lime-200"
            >
              {cms?.heroBadge || 'Bibit Sawit Terukur Umur & Pupuk Resmi'}
            </Badge>
            <h1 className="mt-2.5 text-[22px] font-extrabold leading-tight tracking-tight sm:mt-3 sm:text-4xl">
              {cms?.heroTitle || 'Bibit Sawit Unggul & Pupuk Asli Langsung dari Unit Pembibitan'}
            </h1>
            <p className="mt-2.5 max-w-2xl text-[13px] leading-relaxed text-emerald-100/90 sm:mt-3 sm:text-base">
              {cms?.heroSubtitle ||
                'Tersedia berbagai kelompok umur bibit sawit siap tanam dan stok pupuk resmi dengan pengiriman langsung ke kebun Anda.'}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2 sm:mt-6 sm:flex sm:flex-wrap sm:gap-2.5">
              <Link
                to="/produk"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-lime-500 px-3 py-2.5 text-center text-xs font-bold text-slate-950 shadow-sm hover:bg-lime-400 sm:gap-2 sm:px-4"
              >
                <span>Jelajahi Produk</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </Link>
              {cms?.heroProfileVideoUrl ? (
                <a
                  href={cms.heroProfileVideoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-2.5 text-center text-xs font-semibold text-white hover:bg-white/20 sm:gap-2 sm:px-4"
                >
                  <Play className="h-3.5 w-3.5 shrink-0" />
                  <span>Video Profil</span>
                </a>
              ) : (
                <a
                  href={`https://wa.me/${waAdmin}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-800/60 px-3 py-2.5 text-center text-xs font-semibold text-white hover:bg-emerald-700/70 sm:gap-2 sm:px-4"
                >
                  <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>WhatsApp Admin</span>
                </a>
              )}
            </div>

            {cms?.heroFloatingText ? (
              <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-[11px] font-medium text-lime-200 backdrop-blur-xs sm:mt-5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-lime-400" />
                <span>{cms.heroFloatingText}</span>
              </div>
            ) : null}
          </div>

          {visiblePillars.length > 0 ? (
            <div className="mt-7 grid grid-cols-2 gap-2.5 border-t border-white/15 pt-5 sm:mt-10 sm:gap-4 sm:pt-7 lg:grid-cols-5">
              {visiblePillars.map((pillar, idx) => {
                const isOddLast =
                  visiblePillars.length % 2 === 1 && idx === visiblePillars.length - 1;
                return (
                  <div
                    key={pillar.id}
                    style={{ '--reveal-delay': `${String(80 + idx * 55)}ms` } as CSSProperties}
                    className={`hero-fade-in flex flex-col items-center rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-center backdrop-blur-xs lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none ${
                      isOddLast ? 'col-span-2 lg:col-span-1' : ''
                    }`}
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-lime-400/30 bg-lime-400/15 text-lime-300 sm:h-10 sm:w-10 sm:rounded-xl">
                      {renderCmsIcon(pillar.icon, 'h-4 w-4 sm:h-5 sm:w-5')}
                    </div>
                    <h3 className="mt-2 text-[11.5px] font-bold leading-snug text-white sm:mt-2.5 sm:text-xs">
                      {pillar.title}
                    </h3>
                    {pillar.subtitle ? (
                      <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-emerald-100/75 sm:text-[11px]">
                        {pillar.subtitle}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </section>

      {/* Blok Tentang Kami & Statistik Nyata 2x2 */}
      <section
        id="tentang-kami"
        className="scroll-mt-20 border-t border-emerald-800/40 bg-gradient-to-br from-[#0a1e12] via-[#102d1b] to-[#08190f] py-8 text-white sm:py-12"
      >
        <div className="scroll-reveal mx-auto grid max-w-6xl gap-5 px-4 sm:gap-6 sm:px-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-4">
            <div className="aspect-[16/9] overflow-hidden rounded-xl border border-emerald-700/50 bg-[#0d2616] shadow-lg sm:aspect-[4/3]">
              {aboutImg ? (
                <img
                  src={resolveApiUrl(aboutImg)}
                  alt={cms?.aboutTitle || cms?.siteName || 'Tentang Kami'}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 p-6 text-center text-white">
                  <Sprout className="h-10 w-10 text-lime-400" />
                  <p className="mt-2 text-sm font-bold">{cms?.siteName ?? 'Unit Bisnis'}</p>
                  {cms?.openingHours ? (
                    <p className="mt-1 text-[11px] text-emerald-100/80">{cms.openingHours}</p>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2.5 lg:col-span-4">
            <Badge
              tone="success"
              className="border border-lime-400/35 bg-lime-400/15 text-lime-200"
            >
              {cms?.aboutBadge || 'Tentang Kami'}
            </Badge>
            <h2 className="text-xl font-bold tracking-tight text-white">
              {cms?.aboutTitle || cms?.tagline || 'Unit Pembibitan & Sarana Kebun Terpercaya'}
            </h2>
            <p className="text-xs leading-relaxed text-emerald-100/80">
              {cms?.aboutDescription ||
                'Menyediakan bibit sawit bersertifikat dengan catatan umur tanam akurat dan pupuk resmi berkualitas, didukung layanan pendampingan teknis budidaya.'}
            </p>
            {cms?.storeAddress ? (
              <p className="text-[11px] text-emerald-200/70">{cms.storeAddress}</p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3 lg:col-span-4">
            <Card className="border-emerald-700/50 bg-[#12311e]/85 p-3.5 text-center text-white backdrop-blur-xs">
              <div className="text-xl font-extrabold tabular-nums text-lime-400">
                {String(data?.stats.productsCount ?? 0)}
              </div>
              <div className="mt-0.5 text-[11px] text-emerald-100/75">Produk Aktif</div>
            </Card>
            <Card className="border-emerald-700/50 bg-[#12311e]/85 p-3.5 text-center text-white backdrop-blur-xs">
              <div className="text-xl font-extrabold tabular-nums text-lime-400">
                {String(data?.stats.bibitCount ?? 0)}
              </div>
              <div className="mt-0.5 text-[11px] text-emerald-100/75">Varian Bibit Sawit</div>
            </Card>
            <Card className="border-emerald-700/50 bg-[#12311e]/85 p-3.5 text-center text-white backdrop-blur-xs">
              <div className="text-xl font-extrabold tabular-nums text-lime-400">
                {String(data?.stats.pupukCount ?? 0)}
              </div>
              <div className="mt-0.5 text-[11px] text-emerald-100/75">Varian Pupuk</div>
            </Card>
            <Card className="border-emerald-700/50 bg-[#12311e]/85 p-3.5 text-center text-white backdrop-blur-xs">
              <div className="text-xl font-extrabold tabular-nums text-lime-400">
                {String(data?.stats.mentoringProductsCount ?? 0)}
              </div>
              <div className="mt-0.5 text-[11px] text-emerald-100/75">Program Pendampingan</div>
            </Card>
          </div>
        </div>
      </section>

      {/* Section Keunggulan */}
      {advantages.length > 0 ? (
        <section
          id="keunggulan"
          className="scroll-mt-20 border-y border-emerald-800/45 bg-gradient-to-b from-[#081a10] via-[#0d2617] to-[#0a1f13] py-8 text-white sm:py-12"
        >
          <div className="scroll-reveal mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex items-start justify-between gap-3">
              <div className="max-w-2xl">
                <Badge
                  tone="success"
                  className="border border-lime-400/35 bg-lime-400/15 text-lime-200"
                >
                  {cms?.advantagesBadge || 'Keunggulan Produk Kami'}
                </Badge>
                <h2 className="mt-2.5 text-lg font-bold tracking-tight text-white sm:text-2xl">
                  {cms?.advantagesTitle || 'Mengapa Memilih Produk Kami?'}
                </h2>
                {cms?.advantagesSubtitle ? (
                  <p className="mt-1.5 text-xs leading-relaxed text-emerald-100/80 sm:text-sm">
                    {cms.advantagesSubtitle}
                  </p>
                ) : null}
              </div>
              {advantages.length > 1 ? (
                <button
                  type="button"
                  onClick={advantagesCarousel.togglePause}
                  aria-label={
                    advantagesCarousel.userPaused
                      ? 'Putar otomatis carousel keunggulan'
                      : 'Jeda carousel keunggulan'
                  }
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-emerald-100 backdrop-blur-xs transition hover:border-lime-400/45 hover:text-lime-300 sm:hidden"
                >
                  {advantagesCarousel.userPaused ? (
                    <Play className="h-3.5 w-3.5" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" />
                  )}
                </button>
              ) : null}
            </div>

            <div
              ref={advantagesCarousel.containerRef}
              {...advantagesCarousel.interactionProps}
              className="no-scrollbar -mx-4 mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-[10vw] pb-1 sm:mx-0 sm:mt-7 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4"
            >
              {(advantages.length >= 2
                ? [
                    ...advantages.map((adv) => ({ adv, copy: 0 })),
                    ...advantages.map((adv) => ({ adv, copy: 1 })),
                    ...advantages.map((adv) => ({ adv, copy: 2 })),
                  ]
                : advantages.map((adv) => ({ adv, copy: 1 }))
              ).map(({ adv, copy }) => (
                <Link
                  key={`${adv.id}-copy-${String(copy)}`}
                  to="/produk"
                  aria-hidden={copy !== 1 ? true : undefined}
                  tabIndex={copy !== 1 ? -1 : undefined}
                  className={`group flex w-[80vw] max-w-[340px] shrink-0 snap-center flex-col rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d2616] sm:w-auto sm:max-w-none ${
                    copy !== 1 ? 'sm:hidden' : ''
                  }`}
                >
                  <div className="relative h-44 w-full overflow-hidden rounded-2xl border border-emerald-800/50 bg-[#102b1b] shadow-md transition-all duration-300 ease-out group-hover:-translate-y-1 group-hover:border-lime-400/45 group-hover:shadow-xl group-hover:shadow-black/35 motion-reduce:transform-none motion-reduce:transition-none sm:h-56">
                    {adv.imageUrl ? (
                      <img
                        src={resolveApiUrl(adv.imageUrl)}
                        alt={adv.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transform-none"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-900 via-emerald-950 to-[#0a1e12] pb-8 text-lime-300/80 transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transform-none">
                        {renderCmsIcon(
                          adv.icon,
                          'h-14 w-14 opacity-85 transition-transform duration-300 group-hover:scale-110',
                        )}
                      </div>
                    )}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#091c11]/45 via-transparent to-transparent transition-opacity duration-300 group-hover:opacity-75"
                    />
                  </div>

                  <div className="relative z-10 mx-3 -mt-10 flex-1 rounded-2xl rounded-tl-3xl rounded-br-3xl border border-emerald-800/60 bg-[#12311f] px-4 py-4 text-center shadow-lg transition-all duration-300 ease-out group-hover:-translate-y-2 group-hover:border-lime-400/55 group-hover:bg-[#173d27] group-hover:shadow-2xl motion-reduce:transform-none motion-reduce:transition-none">
                    <h3 className="text-xs font-bold leading-snug text-white sm:text-[13px]">
                      {adv.title}
                    </h3>
                    <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-emerald-100/80">
                      {adv.subtitle || adv.content}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Featured Products */}
      <section className="bg-gradient-to-br from-[#0e2919] via-[#11311e] to-[#091c11] py-8 text-white sm:py-12">
        <div className="scroll-reveal mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex items-end justify-between gap-3 sm:gap-4">
            <div>
              <Badge
                tone="success"
                className="border border-lime-400/35 bg-lime-400/15 text-lime-200"
              >
                {cms?.featuredBadge || 'Katalog Pilihan'}
              </Badge>
              <h2 className="mt-2 text-lg font-bold tracking-tight text-white sm:text-xl">
                {cms?.featuredTitle || 'Produk Unggulan'}
              </h2>
              <p className="text-[11px] text-emerald-100/75 sm:text-xs">
                Stok real-time langsung dari pembibitan &amp; gudang pupuk kami.
              </p>
            </div>
            <Link
              to="/produk"
              className="shrink-0 whitespace-nowrap text-xs font-semibold text-lime-400 hover:underline"
            >
              Lihat Semua →
            </Link>
          </div>

          {(data?.featuredProducts.length ?? 0) === 0 ? (
            <Card className="mt-5 border-emerald-800/60 bg-[#0b2114]/90 p-6 text-center text-white">
              <Sprout className="mx-auto h-7 w-7 text-lime-400" />
              <p className="mt-2 text-xs text-emerald-100/75">
                Belum ada produk unggulan yang dipublikasikan. Tambahkan produk melalui Panel Admin.
              </p>
            </Card>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:mt-5 sm:gap-4 lg:grid-cols-4">
              {featuredProducts.map((p) => (
                <Card
                  key={p.id}
                  className="group flex flex-col justify-between overflow-hidden border-emerald-800/60 bg-[#0b2114]/90 p-0 text-white transition-all duration-200 hover:-translate-y-1 hover:border-lime-400/45 hover:shadow-lg"
                >
                  <div>
                    <Link
                      to="/produk/$slug"
                      params={{ slug: p.slug }}
                      className="relative block h-28 w-full overflow-hidden bg-emerald-950 sm:h-36"
                    >
                      {p.imageUrl ? (
                        <img
                          src={resolveApiUrl(p.imageUrl)}
                          alt={p.name}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-900 to-emerald-950 text-lime-400/75">
                          <Sprout className="h-8 w-8 sm:h-9 sm:w-9" />
                        </div>
                      )}
                      {p.badgeLabel ? (
                        <span className="absolute left-2 top-2 rounded-md bg-lime-500 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-950 shadow-xs sm:left-2.5 sm:top-2.5 sm:px-2 sm:text-[10px]">
                          {p.badgeLabel}
                        </span>
                      ) : null}
                    </Link>
                    <div className="p-2.5 sm:p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-1 sm:gap-2">
                        <Badge tone={p.productType === 'BIBIT_SAWIT' ? 'success' : 'info'}>
                          {p.productType === 'BIBIT_SAWIT' ? 'Bibit Sawit' : 'Pupuk'}
                        </Badge>
                        <Badge
                          tone={
                            p.stockBadge === 'TERSEDIA'
                              ? 'success'
                              : p.stockBadge === 'STOK_TERBATAS'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {p.stockBadge.replace('_', ' ')}
                        </Badge>
                      </div>
                      <Link
                        to="/produk/$slug"
                        params={{ slug: p.slug }}
                        className="mt-2 line-clamp-2 block text-xs font-semibold leading-snug text-white transition-colors group-hover:text-lime-300 sm:mt-2.5 sm:text-sm"
                      >
                        {p.name}
                      </Link>
                      {p.reviewsCount > 0 && p.avgRating !== null ? (
                        <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-emerald-100/80 sm:text-[11px]">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                          <span className="font-semibold text-white">{p.avgRating.toFixed(1)}</span>
                          <span>({String(p.reviewsCount)})</span>
                        </div>
                      ) : null}
                      <p className="mt-1 hidden line-clamp-2 text-xs text-emerald-100/75 sm:block">
                        {p.shortDescription ??
                          'Tersedia untuk pembelian eceran maupun partai kebun.'}
                      </p>
                    </div>
                  </div>
                  <div className="border-t border-emerald-800/60 bg-[#091a10]/70 p-2.5 sm:p-3.5">
                    <p className="text-sm font-bold tabular-nums text-lime-400 sm:text-base">
                      {formatRupiah(p.sellingPrice)}
                      <span className="text-[10px] font-normal text-emerald-200/70 sm:text-[11px]">
                        {' '}
                        / {p.baseUnit}
                      </span>
                    </p>
                    <Button
                      size="sm"
                      className="mt-2 w-full bg-lime-500 px-2 text-[11px] font-bold text-slate-950 hover:bg-lime-400 sm:mt-2.5 sm:px-3 sm:text-xs"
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
                      <span className="sm:hidden">+ Keranjang</span>
                      <span className="hidden sm:inline">Tambah ke Keranjang WA</span>
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Section Testimoni */}
      {testimonials.length > 0 ? (
        <section
          id="testimoni"
          className="scroll-mt-20 border-t border-emerald-800/45 bg-gradient-to-tr from-[#07160d] via-[#0d2718] to-[#0f2e1c] py-8 text-white sm:py-12"
        >
          <div className="scroll-reveal mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex items-start justify-between gap-3">
              <div className="max-w-2xl">
                <Badge
                  tone="success"
                  className="border border-lime-400/35 bg-lime-400/15 text-lime-200"
                >
                  {cms?.testimonialsBadge || 'Testimoni'}
                </Badge>
                <h2 className="mt-2 text-lg font-bold tracking-tight text-white sm:text-xl">
                  {cms?.testimonialsTitle || 'Apa Kata Mitra & Petani?'}
                </h2>
                {cms?.testimonialsSubtitle ? (
                  <p className="mt-1 text-xs text-emerald-100/75">{cms.testimonialsSubtitle}</p>
                ) : null}
              </div>
              {testimonials.length > 1 ? (
                <button
                  type="button"
                  onClick={testimonialsCarousel.togglePause}
                  aria-label={
                    testimonialsCarousel.userPaused
                      ? 'Putar otomatis carousel testimoni'
                      : 'Jeda carousel testimoni'
                  }
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-emerald-100 backdrop-blur-xs transition hover:border-lime-400/45 hover:text-lime-300 sm:hidden"
                >
                  {testimonialsCarousel.userPaused ? (
                    <Play className="h-3.5 w-3.5" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" />
                  )}
                </button>
              ) : null}
            </div>

            <div
              ref={testimonialsCarousel.containerRef}
              {...testimonialsCarousel.interactionProps}
              className="no-scrollbar -mx-4 mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-[10vw] pb-1 sm:mx-0 sm:mt-6 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3"
            >
              {(testimonials.length >= 2
                ? [
                    ...testimonials.map((t) => ({ t, copy: 0 })),
                    ...testimonials.map((t) => ({ t, copy: 1 })),
                    ...testimonials.map((t) => ({ t, copy: 2 })),
                  ]
                : testimonials.map((t) => ({ t, copy: 1 }))
              ).map(({ t, copy }) => (
                <Card
                  key={`${t.id}-copy-${String(copy)}`}
                  aria-hidden={copy !== 1 ? true : undefined}
                  className={`flex w-[80vw] max-w-[340px] shrink-0 snap-center flex-col justify-between border-emerald-700/50 bg-[#12301e]/85 p-4 text-emerald-50 sm:w-auto sm:max-w-none ${
                    copy !== 1 ? 'sm:hidden' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-0.5 text-amber-400">
                        {Array.from({ length: Math.max(1, Math.min(5, t.rating ?? 5)) }).map(
                          (_, i) => (
                            <Star key={i} className="h-3.5 w-3.5 fill-current" />
                          ),
                        )}
                      </div>
                      {t.isVerifiedBuyer ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-lime-400/25 bg-lime-400/10 px-1.5 py-0.5 text-[10px] font-medium text-lime-300">
                          <CheckCircle2 className="h-2.5 w-2.5" />
                          Terverifikasi
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-emerald-50/90">
                      &ldquo;{t.comment}&rdquo;
                    </p>
                  </div>
                  <div className="mt-4 flex items-center gap-2.5 border-t border-emerald-700/50 pt-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lime-400/15 text-xs font-bold text-lime-300">
                      {t.displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">
                        {t.displayName}
                      </div>
                      <Link
                        to="/produk/$slug"
                        params={{ slug: t.productSlug }}
                        tabIndex={copy !== 1 ? -1 : undefined}
                        className="block truncate text-[11px] text-lime-300/85 hover:text-lime-200 hover:underline"
                      >
                        {t.productName}
                      </Link>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Section FAQ (Accordion) */}
      {faqs.length > 0 ? (
        <section
          id="faq"
          className="scroll-mt-20 border-t border-emerald-800/40 bg-gradient-to-b from-[#0b2214] to-[#08190f] py-8 text-white sm:py-12"
        >
          <div className="scroll-reveal mx-auto grid max-w-6xl gap-6 px-4 sm:gap-8 sm:px-6 lg:grid-cols-12">
            <div className="space-y-2.5 lg:col-span-4">
              <Badge
                tone="success"
                className="border border-lime-400/35 bg-lime-400/15 text-lime-200"
              >
                {cms?.faqBadge || 'Pertanyaan Umum'}
              </Badge>
              <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                {cms?.faqTitle || 'Pertanyaan yang Sering Diajukan'}
              </h2>
              {cms?.faqSubtitle ? (
                <p className="text-xs leading-relaxed text-emerald-100/75">{cms.faqSubtitle}</p>
              ) : null}
              <div className="pt-2">
                <a
                  href={`https://wa.me/${waAdmin}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-700/60 bg-[#12311f] px-3.5 py-2 text-xs font-semibold text-white transition hover:border-lime-400/40 hover:bg-[#173d26]"
                >
                  <MessageCircle className="h-3.5 w-3.5 text-lime-400" />
                  Tanya Admin via WhatsApp
                </a>
              </div>
            </div>

            <div className="space-y-2.5 lg:col-span-8">
              {faqs.map((faq, idx) => (
                <details
                  key={faq.id}
                  open={idx === 0}
                  className="group rounded-xl border border-emerald-800/60 bg-[#102b1b]/90 text-white open:border-lime-400/50"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-xs font-semibold text-white select-none">
                    <span>{faq.title}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-emerald-200/75 transition-transform group-open:rotate-180 group-open:text-lime-400" />
                  </summary>
                  <div className="border-t border-emerald-800/60 px-4 py-3 text-xs leading-relaxed text-emerald-100/80">
                    {faq.content}
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Bottom CTA Banner */}
      <section className="bg-gradient-to-b from-[#08190f] to-[#07180e] pb-8 pt-2 sm:pb-12 sm:pt-4">
        <div className="scroll-reveal mx-auto max-w-6xl px-4 sm:px-6">
          <div
            className="relative overflow-hidden rounded-xl border border-emerald-800/40 bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900 p-5 text-white shadow-md sm:p-8"
            style={
              cms?.bottomCtaImageUrl
                ? {
                    backgroundImage: `linear-gradient(120deg, rgba(13,38,22,0.92), rgba(13,38,22,0.62)), url('${resolveApiUrl(
                      cms.bottomCtaImageUrl,
                    )}')`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }
                : undefined
            }
          >
            <div className="relative z-10 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div className="max-w-2xl">
                <h2 className="text-lg font-bold tracking-tight sm:text-2xl">
                  {cms?.bottomCtaTitle || 'Siap Mengoptimalkan Produktivitas Kebun Anda?'}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-emerald-100/90 sm:text-sm">
                  {cms?.bottomCtaSubtitle ||
                    'Konsultasikan kebutuhan bibit sawit, pupuk, atau jadwal pendampingan ahli bersama tim kami.'}
                </p>
              </div>
              <a
                href={`https://wa.me/${waAdmin}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-lime-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm hover:bg-lime-400 sm:w-auto"
              >
                <MessageCircle className="h-4 w-4" />
                <span>{cms?.bottomCtaButtonLabel || 'Hubungi Kami'}</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </StorefrontLayout>
  );
}
