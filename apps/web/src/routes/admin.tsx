import type { AuthUser } from '@repo/contracts';
import { PERMISSION } from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import {
  Boxes,
  ChevronDown,
  ClipboardCheck,
  Database,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PackagePlus,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sprout,
  Sun,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api-client';
import { applyThemePreference, readStoredTheme, type ThemePreference } from '@/lib/theme';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/admin')({
  component: AdminLayout,
});

interface NavItem {
  readonly label: string;
  readonly to:
    | '/admin'
    | '/admin/pos'
    | '/admin/penjualan'
    | '/admin/pendampingan'
    | '/admin/produk'
    | '/admin/stok-masuk'
    | '/admin/opname'
    | '/admin/export-laporan'
    | '/admin/cms'
    | '/admin/role-permission'
    | '/admin/backup';
  readonly icon: typeof LayoutDashboard;
  readonly requiredPermission?: string;
  readonly requiredAnyPermissions?: readonly string[];
}

interface NavGroup {
  readonly id: string;
  readonly label: string;
  readonly items: readonly NavItem[];
}

const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'operasional-pos',
    label: 'Kasir & Penjualan',
    items: [
      {
        label: 'Kasir (POS)',
        to: '/admin/pos',
        icon: ShoppingCart,
        requiredPermission: PERMISSION.PosCreateSale,
      },
      {
        label: 'Penjualan & Keuntungan',
        to: '/admin/penjualan',
        icon: Receipt,
        requiredPermission: PERMISSION.SalesView,
      },
      {
        label: 'Pendampingan',
        to: '/admin/pendampingan',
        icon: GraduationCap,
        requiredPermission: PERMISSION.MentoringView,
      },
      {
        label: 'Export Laporan',
        to: '/admin/export-laporan',
        icon: FileSpreadsheet,
        requiredPermission: PERMISSION.ReportsExport,
      },
    ],
  },
  {
    id: 'inventori-stok',
    label: 'Produk & Stok',
    items: [
      {
        label: 'Produk & Harga',
        to: '/admin/produk',
        icon: Boxes,
        requiredPermission: PERMISSION.ProductsView,
      },
      {
        label: 'Barang Masuk',
        to: '/admin/stok-masuk',
        icon: PackagePlus,
        requiredPermission: PERMISSION.InboundView,
      },
      {
        label: 'Opname Stok',
        to: '/admin/opname',
        icon: ClipboardCheck,
        requiredPermission: PERMISSION.OpnameView,
      },
    ],
  },
  {
    id: 'pengaturan-akses',
    label: 'Publikasi & Akses',
    items: [
      {
        label: 'Etalase Web (CMS)',
        to: '/admin/cms',
        icon: Globe,
        requiredPermission: PERMISSION.CmsManage,
      },
      {
        label: 'Role & Permission',
        to: '/admin/role-permission',
        icon: ShieldCheck,
        requiredPermission: PERMISSION.RolesManage,
      },
      {
        label: 'Backup & Restore',
        to: '/admin/backup',
        icon: Database,
        requiredAnyPermissions: [PERMISSION.BackupManage, PERMISSION.BackupRestore],
      },
    ],
  },
];

function AdminLayout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [themePanelOpen, setThemePanelOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>('system');
  const [systemDark, setSystemDark] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),
    retry: false,
  });

  useEffect(() => {
    setTheme(readStoredTheme());
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(media.matches);
    const handleMedia = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'color-scheme') {
        const synced = readStoredTheme();
        setTheme(synced);
        applyThemePreference(synced);
      }
    };
    media.addEventListener('change', handleMedia);
    window.addEventListener('storage', handleStorage);
    return () => {
      media.removeEventListener('change', handleMedia);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useEffect(() => {
    if (!userMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
        setThemePanelOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setUserMenuOpen(false);
        setThemePanelOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [userMenuOpen]);

  useEffect(() => {
    if (!meQuery.isPending && (meQuery.isError || !meQuery.data?.user)) {
      void navigate({ to: '/login' });
    }
  }, [meQuery.isPending, meQuery.isError, meQuery.data, navigate]);

  const logoutMutation = useMutation({
    mutationFn: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
    onSuccess: async () => {
      queryClient.clear();
      await navigate({ to: '/login' });
    },
  });

  const isNavItemActive = (to: string): boolean => {
    const cleanPath = pathname.replace(/\/+$/, '') || '/';
    const cleanTo = to.replace(/\/+$/, '') || '/';
    if (cleanTo === '/admin') return cleanPath === '/admin';
    return cleanPath === cleanTo || cleanPath.startsWith(`${cleanTo}/`);
  };

  const handleThemeChange = (next: ThemePreference) => {
    setTheme(next);
    applyThemePreference(next);
  };

  const isDark = theme === 'dark' || (theme === 'system' && systemDark);
  const user = meQuery.data?.user;
  const perms = new Set(user?.permissions ?? []);
  const canManageCms = user?.role === 'superadmin' || perms.has(PERMISSION.CmsManage);

  const pendingReviewsQuery = useQuery({
    queryKey: ['admin-pending-reviews-count'],
    enabled: Boolean(user && canManageCms),
    staleTime: 60_000,
    queryFn: () => apiFetch<{ pendingCount: number }>('/api/cms/reviews/pending-count'),
  });
  const pendingReviewsCount = pendingReviewsQuery.data?.pendingCount ?? 0;
  const userInitials = (user?.name ?? 'U')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="min-h-screen bg-background text-foreground">
      <aside
        aria-label="Navigasi Panel Admin"
        className={cn(
          'fixed inset-y-0 left-0 z-30 flex w-64 flex-col border-r border-border bg-card transition-transform duration-200 lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-border px-4">
          <Link
            to="/admin"
            className="flex min-w-0 items-center gap-2 font-semibold tracking-tight"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Sprout className="h-4 w-4" />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-semibold">POS Sawit &amp; Pupuk</div>
              <div className="truncate text-[11px] font-normal text-muted-foreground">
                Stok &amp; Kasir Ringkas
              </div>
            </div>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Tutup menu navigasi"
            onClick={() => setSidebarOpen(false)}
          >
            <X />
          </Button>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 py-3">
          <div>
            {(() => {
              const active = isNavItemActive('/admin');
              return (
                <Link
                  to="/admin"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setSidebarOpen(false)}
                  className={cn(
                    'flex items-center justify-between rounded-lg border px-2.5 py-2 text-[13px] transition-colors',
                    active
                      ? 'border-primary bg-primary font-semibold text-primary-foreground shadow-sm shadow-primary/25'
                      : 'border-transparent font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <LayoutDashboard
                      className={cn(
                        'h-4 w-4 shrink-0',
                        active ? 'text-primary-foreground' : 'text-muted-foreground',
                      )}
                    />
                    <span>Dashboard</span>
                  </span>
                </Link>
              );
            })()}
          </div>

          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => {
              if (item.requiredAnyPermissions && item.requiredAnyPermissions.length > 0) {
                return item.requiredAnyPermissions.some((p) => perms.has(p));
              }
              return !item.requiredPermission || perms.has(item.requiredPermission);
            });
            if (visibleItems.length === 0) return null;

            const isCollapsed = Boolean(collapsedGroups[group.id]);
            return (
              <div key={group.id} className="space-y-1">
                <button
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={() =>
                    setCollapsedGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                  }
                  className="flex w-full items-center justify-between px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground/80 transition-colors hover:text-foreground"
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={cn(
                      'h-3.5 w-3.5 transition-transform duration-150',
                      isCollapsed ? '-rotate-90' : 'rotate-0',
                    )}
                  />
                </button>

                {!isCollapsed ? (
                  <div className="space-y-0.5">
                    {visibleItems.map((item) => {
                      const Icon = item.icon;
                      const active = isNavItemActive(item.to);
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          aria-current={active ? 'page' : undefined}
                          onClick={() => setSidebarOpen(false)}
                          className={cn(
                            'flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[13px] transition-colors',
                            active
                              ? 'border-primary bg-primary font-semibold text-primary-foreground shadow-sm shadow-primary/25'
                              : 'border-transparent font-normal text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              className={cn(
                                'h-3.5 w-3.5 shrink-0',
                                active ? 'text-primary-foreground' : 'text-muted-foreground',
                              )}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.to === '/admin/cms' && pendingReviewsCount > 0 ? (
                            <span
                              title={`${String(pendingReviewsCount)} ulasan produk menunggu moderasi`}
                              className={cn(
                                'ml-2 inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                                active
                                  ? 'bg-primary-foreground/20 text-primary-foreground'
                                  : 'bg-warning-bg text-warning-fg ring-1 ring-warning-border',
                              )}
                            >
                              {pendingReviewsCount > 99 ? '99+' : String(pendingReviewsCount)}
                            </span>
                          ) : null}
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>
      </aside>

      {sidebarOpen ? (
        <button
          type="button"
          aria-label="Tutup overlay navigasi"
          className="fixed inset-0 z-20 bg-scrim/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-border bg-card/90 px-4 backdrop-blur-sm lg:px-6">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Buka menu navigasi"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu />
            </Button>
            <span className="hidden text-sm font-medium text-muted-foreground md:inline">
              Panel Operasional Unit Bisnis Bibit Sawit &amp; Pupuk
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-10 w-10 rounded-lg border-border/80 bg-background/60 text-muted-foreground hover:text-foreground"
              aria-label={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
              title={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
              onClick={() => handleThemeChange(isDark ? 'light' : 'dark')}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                onClick={() => {
                  setUserMenuOpen((prev) => !prev);
                  if (userMenuOpen) setThemePanelOpen(false);
                }}
                className={cn(
                  'flex h-10 items-center gap-2.5 rounded-lg border px-2.5 text-left transition-colors',
                  userMenuOpen
                    ? 'border-primary/40 bg-primary/10'
                    : 'border-border/80 bg-background/60 hover:bg-accent/60',
                )}
              >
                <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/15 text-xs font-semibold text-primary">
                  {userInitials}
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-xs bg-success ring-2 ring-card"
                  />
                </span>
                <div className="hidden min-w-0 max-w-[150px] sm:block">
                  <div className="truncate text-xs font-semibold leading-tight text-foreground">
                    {user?.name ?? 'Memuat...'}
                  </div>
                  <div className="truncate text-[10px] leading-tight text-muted-foreground">
                    {user?.role ?? '-'}
                  </div>
                </div>
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
                    userMenuOpen && 'rotate-180 text-primary',
                  )}
                />
              </button>

              {userMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Menu akun pengguna"
                  className="dms-animate-popover absolute right-0 top-full z-50 mt-2 w-64 origin-top-right rounded-xl border border-border bg-card p-1.5 shadow-lg"
                >
                  <div className="flex items-center gap-2.5 px-2.5 py-2">
                    <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-xs font-bold text-primary">
                      {userInitials}
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-xs bg-success ring-2 ring-card"
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-foreground">
                        {user?.name ?? 'Memuat...'}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {user?.email ?? '-'}
                      </div>
                    </div>
                  </div>

                  <div className="my-1.5 h-px bg-border" />

                  <div className="space-y-0.5">
                    <Link
                      to="/"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                    >
                      <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span>Lihat Etalase Publik</span>
                    </Link>

                    <button
                      type="button"
                      role="menuitem"
                      aria-expanded={themePanelOpen}
                      onClick={() => setThemePanelOpen((prev) => !prev)}
                      className={cn(
                        'flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors',
                        themePanelOpen
                          ? 'bg-primary/10 text-primary'
                          : 'text-foreground hover:bg-primary/10 hover:text-primary',
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <Settings className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span>Preferensi Tampilan</span>
                      </span>
                      <ChevronDown
                        className={cn(
                          'h-3.5 w-3.5 text-muted-foreground transition-transform',
                          themePanelOpen && 'rotate-180 text-primary',
                        )}
                      />
                    </button>

                    {themePanelOpen ? (
                      <div className="mx-1 mt-1 rounded-lg border border-border bg-muted/30 p-1.5">
                        <div
                          className="grid grid-cols-3 gap-1"
                          role="group"
                          aria-label="Pilih tema"
                        >
                          {(
                            [
                              { value: 'system', label: 'Sistem', Icon: Monitor },
                              { value: 'light', label: 'Terang', Icon: Sun },
                              { value: 'dark', label: 'Gelap', Icon: Moon },
                            ] as const
                          ).map(({ value, label, Icon }) => (
                            <button
                              key={value}
                              type="button"
                              aria-pressed={theme === value}
                              onClick={() => handleThemeChange(value)}
                              className={cn(
                                'flex flex-col items-center justify-center gap-0.5 rounded-md py-1.5 text-[11px] font-medium transition-colors',
                                theme === value
                                  ? 'bg-primary text-primary-foreground shadow-2xs'
                                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                              )}
                            >
                              <Icon className="h-3.5 w-3.5" />
                              <span>{label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="my-1.5 h-px bg-border" />
                  <button
                    type="button"
                    role="menuitem"
                    disabled={logoutMutation.isPending}
                    onClick={() => logoutMutation.mutate()}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
                  >
                    <LogOut className="h-4 w-4 shrink-0" />
                    <span>Keluar</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 overflow-x-clip p-4 lg:p-6">
          {meQuery.isPending ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Memeriksa sesi autentikasi...
            </div>
          ) : user ? (
            <Outlet />
          ) : null}
        </main>
      </div>
    </div>
  );
}
