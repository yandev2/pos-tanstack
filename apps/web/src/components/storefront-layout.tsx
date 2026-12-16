import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import {
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Sprout,
  Trash2,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { apiFetch, resolveApiUrl } from '@/lib/api-client';
import { buildWhatsAppOrderUrl, formatRupiah } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useWaCart } from '@/lib/wa-cart';

export interface PublicLayoutResponse {
  readonly store: {
    readonly name: string;
    readonly tagline: string | null;
    readonly address: string | null;
    readonly phone: string | null;
    readonly whatsapp: string | null;
  };
  readonly cms: {
    readonly siteName: string;
    readonly tagline: string | null;
    readonly logoUrl: string | null;
    readonly whatsappAdmin: string;
    readonly email: string | null;
    readonly storeAddress: string | null;
    readonly openingHours: string | null;
    readonly copyrightText: string | null;
    readonly catalogBannerTitle: string | null;
    readonly catalogBannerSubtitle: string | null;
    readonly catalogBannerImageUrl: string | null;
    readonly catalogBannerOverlayOpacity: number;
    readonly sidebarPromoTitle: string | null;
    readonly sidebarPromoSubtitle: string | null;
    readonly sidebarPromoImageUrl: string | null;
    readonly sidebarPromoUrl: string | null;
    readonly socialLinks: Readonly<Record<string, string>>;
  };
  readonly menus: readonly {
    readonly id: string;
    readonly location: string;
    readonly label: string;
    readonly targetUrl: string;
  }[];
  readonly pages: readonly {
    readonly id: string;
    readonly slug: string;
    readonly title: string;
    readonly menuGroup: string;
  }[];
}

interface ResolvedNavItem {
  readonly key: string;
  readonly label: string;
  readonly targetUrl: string;
}

function extractHomeHash(targetUrl: string): string | null {
  const trimmed = targetUrl.trim();
  if (trimmed.startsWith('/#')) return trimmed.slice(1);
  if (trimmed.startsWith('#')) return trimmed;
  return null;
}

function isCatalogTarget(targetUrl: string): boolean {
  const clean = targetUrl.trim().split('?')[0]?.replace(/\/+$/, '') ?? '';
  return clean === '/produk';
}

let cancelActiveScroll: (() => void) | null = null;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function animateScrollTo(targetTop: number): number {
  if (cancelActiveScroll) {
    cancelActiveScroll();
    cancelActiveScroll = null;
  }

  const startY = window.scrollY;
  const delta = targetTop - startY;
  if (Math.abs(delta) < 2) {
    window.scrollTo(0, targetTop);
    return 0;
  }

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    window.scrollTo(0, targetTop);
    return 0;
  }

  const duration = Math.min(760, Math.max(420, Math.round(Math.abs(delta) * 0.42)));
  const startTime = performance.now();
  let rafId = 0;

  const stop = () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    window.removeEventListener('wheel', stop);
    window.removeEventListener('touchstart', stop);
    window.removeEventListener('pointerdown', stop);
    if (cancelActiveScroll === stop) cancelActiveScroll = null;
  };

  cancelActiveScroll = stop;
  window.addEventListener('wheel', stop, { passive: true, once: true });
  window.addEventListener('touchstart', stop, { passive: true, once: true });
  window.addEventListener('pointerdown', stop, { passive: true, once: true });

  const step = (now: number) => {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const eased = easeInOutCubic(progress);
    window.scrollTo(0, startY + delta * eased);
    if (progress < 1) {
      rafId = window.requestAnimationFrame(step);
    } else {
      stop();
    }
  };

  rafId = window.requestAnimationFrame(step);
  return duration;
}

function scrollToSectionHash(hash: string): {
  readonly found: boolean;
  readonly durationMs: number;
} {
  const id = hash.replace(/^#/, '');
  if (!id) {
    return { found: true, durationMs: animateScrollTo(0) };
  }
  const el = document.getElementById(id);
  if (!el) return { found: false, durationMs: 0 };
  const headerOffset = 72;
  const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - headerOffset);
  return { found: true, durationMs: animateScrollTo(top) };
}

export function StorefrontLayout({
  storeName,
  adminWhatsapp,
  address,
  openingHours,
  children,
}: {
  readonly storeName?: string | undefined;
  readonly adminWhatsapp?: string | null | undefined;
  readonly address?: string | null | undefined;
  readonly openingHours?: string | null | undefined;
  readonly children: ReactNode;
}) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const cart = useWaCart();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');
  const [activeSectionHash, setActiveSectionHash] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [customerWa, setCustomerWa] = useState('');
  const [deliveryType, setDeliveryType] = useState<'PICKUP' | 'DELIVERY'>('PICKUP');
  const [deliveryAddress, setDeliveryAddress] = useState('');

  const navRef = useRef<HTMLElement>(null);
  const linkRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());
  const scrollLockUntilRef = useRef(0);
  const [indicator, setIndicator] = useState<{
    readonly left: number;
    readonly width: number;
    readonly visible: boolean;
  }>({ left: 0, width: 0, visible: false });

  const layoutQuery = useQuery({
    queryKey: ['public-layout'],
    queryFn: () => apiFetch<PublicLayoutResponse>('/api/public/layout'),
    staleTime: 60_000,
    retry: false,
  });

  const layoutData = layoutQuery.data;
  const effectiveStoreName =
    storeName ??
    layoutData?.cms.siteName ??
    layoutData?.store.name ??
    'Unit Bisnis Bibit Sawit & Pupuk';
  const effectiveTagline =
    layoutData?.cms.tagline ??
    layoutData?.store.tagline ??
    'Bibit Unggul Bersertifikat & Pupuk Resmi';
  const effectiveLogoUrl = layoutData?.cms.logoUrl ?? null;
  const waTarget =
    adminWhatsapp ?? layoutData?.cms.whatsappAdmin ?? layoutData?.store.whatsapp ?? '628110000001';
  const waDigits = waTarget.replace(/\D/g, '');
  const effectiveAddress =
    address ??
    layoutData?.cms.storeAddress ??
    layoutData?.store.address ??
    'Jl. Poros Perkebunan No. 1';
  const effectiveHours =
    openingHours ?? layoutData?.cms.openingHours ?? 'Senin - Sabtu, 08:00 - 17:00 WIB';
  const effectiveEmail = layoutData?.cms.email ?? null;
  const effectiveCopyright =
    layoutData?.cms.copyrightText ??
    `© ${String(new Date().getFullYear())} ${effectiveStoreName}. Semua hak dilindungi.`;
  const socials = layoutData?.cms.socialLinks ?? {};

  const headerMenus = useMemo(
    () => (layoutData?.menus ?? []).filter((m) => m.location === 'HEADER'),
    [layoutData?.menus],
  );
  const footerMenus = (layoutData?.menus ?? []).filter((m) => m.location === 'FOOTER_MENU');
  const navbarPages = useMemo(
    () => (layoutData?.pages ?? []).filter((p) => p.menuGroup === 'NAVBAR'),
    [layoutData?.pages],
  );
  const footerInfoPages = (layoutData?.pages ?? []).filter((p) => p.menuGroup === 'FOOTER_INFO');

  // Build ordered navigation list with "Katalog Produk" always placed last
  const navItems: readonly ResolvedNavItem[] = useMemo(() => {
    const baseItems: ResolvedNavItem[] =
      headerMenus.length > 0
        ? headerMenus.map((m) => ({
            key: `menu-${m.id}`,
            label: m.label,
            targetUrl: m.targetUrl,
          }))
        : [
            { key: 'default-home', label: 'Beranda', targetUrl: '/' },
            { key: 'default-keunggulan', label: 'Keunggulan', targetUrl: '/#keunggulan' },
            { key: 'default-testimoni', label: 'Testimoni', targetUrl: '/#testimoni' },
            { key: 'default-faq', label: 'FAQ', targetUrl: '/#faq' },
            { key: 'default-produk', label: 'Katalog Produk', targetUrl: '/produk' },
          ];

    const pageItems: ResolvedNavItem[] = navbarPages.map((p) => ({
      key: `page-${p.id}`,
      label: p.title,
      targetUrl: `/informasi/${p.slug}`,
    }));

    const combined = [...baseItems, ...pageItems];
    const nonCatalog = combined.filter((item) => !isCatalogTarget(item.targetUrl));
    const catalog = combined.filter((item) => isCatalogTarget(item.targetUrl));
    return [...nonCatalog, ...catalog];
  }, [headerMenus, navbarPages]);

  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const isHome = cleanPath === '/';
  const isCatalog = cleanPath === '/produk' || cleanPath.startsWith('/produk/');

  // Scroll-spy for home sections
  const sectionHashes = useMemo(
    () =>
      navItems
        .map((item) => extractHomeHash(item.targetUrl))
        .filter((h): h is string => Boolean(h)),
    [navItems],
  );

  useEffect(() => {
    if (!isHome) {
      setActiveSectionHash('');
      return;
    }

    let pendingObserver: MutationObserver | null = null;
    let pendingTimeout = 0;

    const clearPending = () => {
      if (pendingObserver) {
        pendingObserver.disconnect();
        pendingObserver = null;
      }
      if (pendingTimeout) {
        window.clearTimeout(pendingTimeout);
        pendingTimeout = 0;
      }
    };

    const syncFromHash = () => {
      clearPending();
      const hash = window.location.hash;
      if (!hash) return;

      const attemptJump = () => {
        const res = scrollToSectionHash(hash);
        if (res.found) {
          scrollLockUntilRef.current = Date.now() + res.durationMs + 80;
          setActiveSectionHash(hash);
          clearPending();
          return true;
        }
        return false;
      };

      if (attemptJump()) return;

      // Wait briefly if landing from another route while sections finish rendering
      pendingObserver = new MutationObserver(() => {
        attemptJump();
      });
      pendingObserver.observe(document.body, { childList: true, subtree: true });
      pendingTimeout = window.setTimeout(clearPending, 2500);
    };

    syncFromHash();

    let rafId = 0;
    const updateActiveByScroll = () => {
      if (Date.now() < scrollLockUntilRef.current) return;

      const scrollY = window.scrollY;
      if (scrollY < 160) {
        setActiveSectionHash('');
        return;
      }

      const sectionEls = sectionHashes
        .map((hash) => {
          const el = document.getElementById(hash.slice(1));
          return el ? { hash, el } : null;
        })
        .filter((entry): entry is { hash: string; el: HTMLElement } => Boolean(entry));

      if (sectionEls.length === 0) {
        setActiveSectionHash('');
        return;
      }

      const nearBottom = window.innerHeight + scrollY >= document.documentElement.scrollHeight - 48;
      if (nearBottom) {
        const last = sectionEls[sectionEls.length - 1];
        if (last) setActiveSectionHash(last.hash);
        return;
      }

      let currentHash = '';
      for (const item of sectionEls) {
        if (item.el.getBoundingClientRect().top <= 140) {
          currentHash = item.hash;
        }
      }
      setActiveSectionHash(currentHash);
    };

    const handleScroll = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(updateActiveByScroll);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('hashchange', syncFromHash);
    return () => {
      clearPending();
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('hashchange', syncFromHash);
    };
  }, [isHome, sectionHashes]);

  const activeNavKey = useMemo(() => {
    if (isCatalog) {
      return navItems.find((i) => isCatalogTarget(i.targetUrl))?.key ?? null;
    }
    if (cleanPath.startsWith('/informasi/')) {
      return navItems.find((i) => i.targetUrl === cleanPath)?.key ?? null;
    }
    if (isHome) {
      if (activeSectionHash) {
        const matchedHash = navItems.find(
          (i) => extractHomeHash(i.targetUrl) === activeSectionHash,
        );
        if (matchedHash) return matchedHash.key;
      }
      return navItems.find((i) => i.targetUrl.replace(/\/+$/, '') === '')?.key ?? null;
    }
    return null;
  }, [activeSectionHash, cleanPath, isCatalog, isHome, navItems]);

  const measureIndicator = useCallback(() => {
    if (!activeNavKey) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const targetEl = linkRefs.current.get(activeNavKey);
    if (!targetEl) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const nextLeft = targetEl.offsetLeft;
    const nextWidth = targetEl.offsetWidth;
    setIndicator((prev) =>
      prev.left === nextLeft && prev.width === nextWidth && prev.visible
        ? prev
        : { left: nextLeft, width: nextWidth, visible: true },
    );
  }, [activeNavKey]);

  useEffect(() => {
    measureIndicator();
  }, [measureIndicator, navItems]);

  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl) return;
    const observer = new ResizeObserver(() => measureIndicator());
    observer.observe(navEl);
    window.addEventListener('resize', measureIndicator);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measureIndicator);
    };
  }, [measureIndicator]);

  const handleNavClick = async (
    e: MouseEvent<HTMLAnchorElement>,
    item: ResolvedNavItem,
    closeMobile = false,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (closeMobile) setMobileMenuOpen(false);

    const raw = item.targetUrl.trim();
    if (/^https?:\/\//i.test(raw)) return;

    const hash = extractHomeHash(raw);
    const cleanTarget = raw.split('?')[0]?.replace(/\/+$/, '') || '/';

    if (hash) {
      e.preventDefault();
      setActiveSectionHash(hash);
      if (isHome) {
        const res = scrollToSectionHash(hash);
        scrollLockUntilRef.current = Date.now() + res.durationMs + 80;
        window.history.replaceState(null, '', `/${hash}`);
      } else {
        await navigate({ to: '/', hash: hash.slice(1) });
      }
      return;
    }

    if (cleanTarget === '/') {
      e.preventDefault();
      setActiveSectionHash('');
      if (isHome) {
        const res = scrollToSectionHash('');
        scrollLockUntilRef.current = Date.now() + res.durationMs + 80;
        window.history.replaceState(null, '', '/');
      } else {
        await navigate({ to: '/' });
        window.scrollTo(0, 0);
      }
      return;
    }

    if (cleanTarget === '/produk') {
      e.preventDefault();
      await navigate({ to: '/produk', search: {} });
      window.scrollTo(0, 0);
      return;
    }

    if (cleanTarget.startsWith('/informasi/')) {
      const slug = cleanTarget.slice('/informasi/'.length);
      if (slug) {
        e.preventDefault();
        await navigate({ to: '/informasi/$slug', params: { slug } });
        window.scrollTo(0, 0);
      }
    }
  };

  const handleNavSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    await navigate({
      to: '/produk',
      search: navSearch.trim() ? { q: navSearch.trim() } : {},
    });
  };

  const handleCheckoutWa = () => {
    if (cart.items.length === 0) return;
    const url = buildWhatsAppOrderUrl({
      adminWhatsapp: waTarget,
      customerName: customerName.trim() || 'Calon Pembeli',
      customerWhatsapp: customerWa.trim() || '-',
      deliveryType,
      address: deliveryAddress.trim() || '-',
      items: cart.items,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-[#081a0f] via-[#0b2214] to-[#07160d] text-emerald-50">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0d2616]/65 shadow-lg shadow-black/20 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3.5 sm:h-16 sm:gap-4 sm:px-6">
          <Link to="/" className="group flex min-w-0 items-center gap-2 sm:gap-2.5">
            {effectiveLogoUrl ? (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-white/10 p-0.5 backdrop-blur-xs transition-transform duration-300 group-hover:scale-105 sm:h-10 sm:w-10">
                <img
                  src={resolveApiUrl(effectiveLogoUrl)}
                  alt={effectiveStoreName}
                  decoding="async"
                  className="h-full w-full rounded-lg object-cover"
                />
              </div>
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-lime-400/30 bg-lime-400/15 text-lime-300 backdrop-blur-xs transition-transform duration-300 group-hover:scale-105 sm:h-10 sm:w-10">
                <Sprout className="h-4 w-4 sm:h-5 sm:w-5" />
              </span>
            )}
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[13px] font-bold tracking-tight text-white transition-colors group-hover:text-lime-300 sm:text-sm">
                {effectiveStoreName}
              </div>
              <div className="hidden truncate text-[11px] text-emerald-200/75 sm:block">
                {effectiveTagline}
              </div>
            </div>
          </Link>

          <nav
            ref={navRef}
            aria-label="Navigasi Portal Publik"
            className="relative hidden items-center gap-5 md:flex"
          >
            {navItems.map((item) => {
              const active = activeNavKey === item.key;
              return (
                <a
                  key={item.key}
                  ref={(el) => {
                    if (el) {
                      linkRefs.current.set(item.key, el);
                    } else {
                      linkRefs.current.delete(item.key);
                    }
                  }}
                  href={item.targetUrl}
                  onClick={(e) => void handleNavClick(e, item)}
                  className={cn(
                    'inline-flex shrink-0 items-center whitespace-nowrap px-1 py-1.5 text-xs font-medium transition-colors duration-200',
                    active ? 'font-semibold text-lime-400' : 'text-emerald-100/80 hover:text-white',
                  )}
                >
                  {item.label}
                </a>
              );
            })}
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-lime-400 shadow-[0_0_10px_rgba(163,230,53,0.75)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
                indicator.visible ? 'opacity-100' : 'opacity-0',
              )}
              style={{
                width: `${String(indicator.width)}px`,
                transform: `translateX(${String(indicator.left)}px)`,
              }}
            />
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <form
              onSubmit={(e) => void handleNavSearchSubmit(e)}
              className="hidden items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 backdrop-blur-md transition focus-within:border-lime-400/60 focus-within:bg-white/15 lg:flex"
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-emerald-200/70" />
              <input
                type="search"
                value={navSearch}
                onChange={(e) => setNavSearch(e.target.value)}
                placeholder="Cari produk..."
                aria-label="Cari produk etalase"
                className="w-32 bg-transparent text-xs text-white placeholder:text-emerald-200/60 focus:outline-none"
              />
            </form>

            <button
              type="button"
              onClick={() => cart.setIsOpen(true)}
              aria-label="Buka keranjang WhatsApp"
              className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white backdrop-blur-md transition hover:border-lime-400/50 hover:bg-white/15"
            >
              <ShoppingCart className="h-3.5 w-3.5 text-lime-400" />
              <span className="hidden sm:inline">Keranjang</span>
              <span className="inline-flex min-w-5 items-center justify-center rounded-md bg-lime-500 px-1.5 py-0.5 text-[10.5px] font-extrabold text-slate-950 tabular-nums">
                {String(cart.totalCount)}
              </span>
            </button>

            <a
              href={`https://wa.me/${waDigits}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-lime-500 px-3.5 text-xs font-bold text-slate-950 shadow-sm shadow-lime-500/20 transition hover:bg-lime-400 sm:inline-flex"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Hubungi Kami</span>
            </a>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle menu mobile"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-emerald-100 backdrop-blur-md md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <nav className="dms-animate-popover border-t border-white/10 bg-[#0b2114]/95 px-4 py-3 backdrop-blur-xl md:hidden">
            <div className="flex flex-col gap-2">
              <form
                onSubmit={(e) => void handleNavSearchSubmit(e)}
                className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5"
              >
                <Search className="h-3.5 w-3.5 shrink-0 text-emerald-200/70" />
                <input
                  type="search"
                  value={navSearch}
                  onChange={(e) => setNavSearch(e.target.value)}
                  placeholder="Cari produk..."
                  className="w-full bg-transparent text-xs text-white placeholder:text-emerald-200/60 focus:outline-none"
                />
              </form>

              {navItems.map((item) => {
                const active = activeNavKey === item.key;
                return (
                  <a
                    key={item.key}
                    href={item.targetUrl}
                    onClick={(e) => void handleNavClick(e, item, true)}
                    className={cn(
                      'rounded-lg px-2.5 py-2 text-xs font-medium transition-colors',
                      active
                        ? 'bg-lime-500/15 font-semibold text-lime-300'
                        : 'text-emerald-100/85 hover:bg-white/10 hover:text-white',
                    )}
                  >
                    {item.label}
                  </a>
                );
              })}

              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileMenuOpen(false)}
                className="mt-1 flex h-9 items-center justify-center gap-2 rounded-lg bg-lime-500 text-xs font-bold text-slate-950"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Hubungi Kami via WhatsApp</span>
              </a>
            </div>
          </nav>
        ) : null}
      </header>

      <main key={cleanPath} className="dms-page-enter flex-1">
        {children}
      </main>

      <footer className="mt-auto border-t border-emerald-800/45 bg-gradient-to-b from-[#07180e] to-[#040f08] text-emerald-100/75">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="grid gap-8 md:grid-cols-12">
            <div className="space-y-3 md:col-span-4">
              <div className="flex items-center gap-2.5">
                {effectiveLogoUrl ? (
                  <img
                    src={resolveApiUrl(effectiveLogoUrl)}
                    alt={effectiveStoreName}
                    loading="lazy"
                    decoding="async"
                    className="h-9 w-9 rounded-lg border border-white/15 object-cover"
                  />
                ) : (
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-lime-400/30 bg-lime-400/15 text-lime-300">
                    <Sprout className="h-5 w-5" />
                  </span>
                )}
                <div>
                  <div className="text-sm font-bold text-white">{effectiveStoreName}</div>
                  <div className="text-[11px] text-emerald-200/70">{effectiveTagline}</div>
                </div>
              </div>
              <div className="flex items-start gap-2 text-xs">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lime-400/80" />
                <span>{effectiveAddress}</span>
              </div>
              {effectiveEmail ? (
                <div className="flex items-center gap-2 text-xs">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-lime-400/80" />
                  <span>{effectiveEmail}</span>
                </div>
              ) : null}
              <p className="text-[11px] text-emerald-200/65">{effectiveHours}</p>
            </div>

            <div className="space-y-2 md:col-span-3">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-white">
                Menu Etalase
              </h3>
              <ul className="space-y-1.5 text-xs">
                {footerMenus.length > 0 ? (
                  footerMenus.map((m) => (
                    <li key={m.id}>
                      <a href={m.targetUrl} className="hover:text-lime-300">
                        {m.label}
                      </a>
                    </li>
                  ))
                ) : (
                  <>
                    <li>
                      <Link to="/" className="hover:text-lime-300">
                        Beranda
                      </Link>
                    </li>
                    <li>
                      <Link to="/produk" className="hover:text-lime-300">
                        Katalog Produk
                      </Link>
                    </li>
                  </>
                )}
              </ul>
            </div>

            <div className="space-y-2 md:col-span-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-white">
                Informasi
              </h3>
              <ul className="space-y-1.5 text-xs">
                {footerInfoPages.map((p) => (
                  <li key={p.id}>
                    <Link
                      to="/informasi/$slug"
                      params={{ slug: p.slug }}
                      className="hover:text-lime-300"
                    >
                      {p.title}
                    </Link>
                  </li>
                ))}
                {Object.entries(socials).map(([net, url]) =>
                  url ? (
                    <li key={net}>
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="capitalize hover:text-lime-300"
                      >
                        {net}
                      </a>
                    </li>
                  ) : null,
                )}
              </ul>
            </div>

            <div className="flex flex-col items-start gap-2.5 md:col-span-3 md:items-end">
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-lime-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-xs transition hover:bg-lime-400"
              >
                <MessageCircle className="h-4 w-4" />
                Hubungi WhatsApp Admin
              </a>
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-2 border-t border-emerald-800/45 pt-4 text-[11px] sm:flex-row sm:items-center sm:justify-between">
            <span>{effectiveCopyright}</span>
            <span>
              Dikembangkan oleh:{' '}
              <strong className="font-bold uppercase text-white">RIAN DINATA</strong>
            </span>
          </div>
        </div>
      </footer>

      {cart.isOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Keranjang Pesanan WhatsApp"
        >
          <div className="flex h-full w-full max-w-md flex-col border-l border-emerald-800/70 bg-[#0d2416] text-emerald-50 shadow-2xl">
            <div className="flex items-center justify-between border-b border-emerald-800/60 px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-white">Keranjang Pesanan WhatsApp</h2>
                <p className="text-[11px] text-emerald-200/75">
                  Pesanan diteruskan langsung ke WhatsApp Admin Unit Bisnis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => cart.setIsOpen(false)}
                aria-label="Tutup keranjang"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-800/60 bg-emerald-900/50 text-emerald-100 hover:bg-emerald-800/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {cart.items.length === 0 ? (
                <p className="py-8 text-center text-xs text-emerald-200/70">
                  Keranjang pesanan Anda masih kosong.
                </p>
              ) : (
                cart.items.map((item) => (
                  <div
                    key={`${item.productId}-${item.ageNote ?? ''}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-emerald-800/60 bg-[#12301e] p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-white">{item.name}</p>
                      <p className="text-[11px] text-emerald-200/75">
                        {formatRupiah(item.price)} / {item.unit}
                        {item.ageNote ? ` • ${item.ageNote}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <div className="flex items-center overflow-hidden rounded-md border border-emerald-700/70 bg-[#091a10]">
                        <button
                          type="button"
                          onClick={() => cart.updateQty(item.productId, Math.max(1, item.qty - 1))}
                          disabled={item.qty <= 1}
                          aria-label={`Kurangi jumlah ${item.name}`}
                          className="flex h-8 w-7 items-center justify-center text-emerald-100 transition-colors hover:bg-emerald-800/60 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          aria-label={`Jumlah ${item.name}`}
                          value={item.qty}
                          onChange={(e) =>
                            cart.updateQty(item.productId, Math.max(1, Number(e.target.value) || 1))
                          }
                          className="h-8 w-10 bg-transparent text-center text-xs font-semibold tabular-nums text-white focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          onClick={() => cart.updateQty(item.productId, item.qty + 1)}
                          aria-label={`Tambah jumlah ${item.name}`}
                          className="flex h-8 w-7 items-center justify-center text-emerald-100 transition-colors hover:bg-emerald-800/60"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => cart.removeItem(item.productId)}
                        aria-label="Hapus item"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}

              {cart.items.length > 0 ? (
                <div className="space-y-2.5 border-t border-emerald-800/60 pt-3 text-xs">
                  <input
                    placeholder="Nama Lengkap Anda"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="h-9 w-full rounded-md border border-emerald-700/70 bg-[#091a10] px-3 text-xs text-white placeholder:text-emerald-200/50 focus:border-lime-400 focus:outline-none"
                  />
                  <input
                    placeholder="Nomor WhatsApp Anda"
                    value={customerWa}
                    onChange={(e) => setCustomerWa(e.target.value)}
                    className="h-9 w-full rounded-md border border-emerald-700/70 bg-[#091a10] px-3 text-xs text-white placeholder:text-emerald-200/50 focus:border-lime-400 focus:outline-none"
                  />
                  <Select
                    variant="storefront"
                    aria-label="Metode pengambilan atau pengantaran"
                    value={deliveryType}
                    onChange={(e) => setDeliveryType(e.target.value as 'PICKUP' | 'DELIVERY')}
                  >
                    <option value="PICKUP">Ambil Sendiri di Lokasi</option>
                    <option value="DELIVERY">Diantar ke Lokasi Kebun</option>
                  </Select>
                  {deliveryType === 'DELIVERY' ? (
                    <textarea
                      rows={3}
                      placeholder="Alamat Lengkap / Lokasi Kebun"
                      aria-label="Alamat Lengkap / Lokasi Kebun"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      className="min-h-[76px] w-full resize-y rounded-md border border-emerald-700/70 bg-[#091a10] px-3 py-2 text-xs leading-relaxed text-white placeholder:text-emerald-200/50 focus:border-lime-400 focus:outline-none"
                    />
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="space-y-2.5 border-t border-emerald-800/60 bg-[#091a10] p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-100">
                <span>Estimasi Total</span>
                <span className="text-sm font-bold text-lime-400">
                  {formatRupiah(cart.totalAmount)}
                </span>
              </div>
              <Button
                className="w-full bg-lime-500 font-bold text-slate-950 hover:bg-lime-400"
                disabled={cart.items.length === 0}
                onClick={handleCheckoutWa}
              >
                <MessageCircle className="h-4 w-4" />
                Pesan via WhatsApp Admin
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
