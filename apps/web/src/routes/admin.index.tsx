import { DASHBOARD_PRESET, PRODUCT_TYPE, SALE_STATUS, type DashboardPreset } from '@repo/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Database,
  MessageCircle,
  MessageSquareQuote,
  PackagePlus,
  RefreshCw,
  ShoppingCart,
  Sprout,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import {
  DashboardAnalyticsChart,
  type DashboardTrendPoint,
} from '@/components/shared/dashboard-analytics-chart';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs, type SegmentedTabItem } from '@/components/shared/segmented-tabs';
import { Badge, Button, Card, DateRangePicker, StatCard } from '@/components/ui';
import { apiFetch } from '@/lib/api-client';
import { formatQty, formatRupiah, todayIsoDate } from '@/lib/format';

interface DashboardSummaryResponse {
  readonly summary: {
    readonly period: {
      readonly preset: DashboardPreset;
      readonly startDate: string;
      readonly endDate: string;
      readonly previousStartDate: string;
      readonly previousEndDate: string;
      readonly dayCount: number;
      readonly todayDate: string;
      readonly productType: string | null;
    };
    readonly cacheHit: boolean;
    readonly cacheEngine: 'redis' | 'memory' | 'none';
    readonly kpis: {
      readonly periodRevenue: string;
      readonly previousPeriodRevenue: string;
      readonly revenueGrowthPercent: number | null;
      readonly periodTxCount: number;
      readonly avgOrderValue: string;
      readonly periodCost: string | null;
      readonly periodProfit: string | null;
      readonly previousPeriodProfit: string | null;
      readonly profitMarginPercent: number | null;
      readonly inventorySellValue: string;
      readonly inventoryBuyValue: string | null;
      readonly totalProductsCount: number;
      readonly periodInboundTotal: string | null;
      readonly periodInboundCount: number;
      readonly inboundInternalCount: number;
      readonly inboundExternalCount: number;
      readonly periodLossTotal: string | null;
      readonly periodOpnameLoss: string | null;
      readonly periodVoidLoss: string | null;
      readonly periodDamagedQty: string;
      readonly lowStockCount: number;
      readonly overAgeBatchCount: number;
      readonly activeMentoringCount: number | null;
      readonly expiringSoonMentoringCount: number | null;
      readonly pendingReviewsCount: number | null;
    };
    readonly salesTrend: readonly DashboardTrendPoint[];
    readonly categoryBreakdown: readonly {
      readonly productType: 'BIBIT_SAWIT' | 'PUPUK';
      readonly label: string;
      readonly revenue: string;
      readonly profit: string | null;
      readonly qtySold: string;
      readonly sharePercent: number;
    }[];
    readonly paymentBreakdown: readonly {
      readonly paymentMethod: 'CASH' | 'BANK_TRANSFER';
      readonly label: string;
      readonly revenue: string;
      readonly txCount: number;
      readonly sharePercent: number;
    }[];
    readonly topProductsByQty: readonly {
      readonly productId: string;
      readonly productName: string;
      readonly productType: string;
      readonly unit: string;
      readonly qtySold: string;
      readonly revenue: string;
      readonly profit: string | null;
    }[];
    readonly topProductsByProfit: readonly {
      readonly productId: string;
      readonly productName: string;
      readonly productType: string;
      readonly unit: string;
      readonly qtySold: string;
      readonly revenue: string;
      readonly profit: string | null;
    }[];
    readonly seedlingAgeDistribution: {
      readonly totalStockQty: string;
      readonly youngQty: string;
      readonly readyQty: string;
      readonly nearOverAgeQty: string;
      readonly overAgeQty: string;
    };
    readonly overAgeBatches: readonly {
      readonly batchCode: string;
      readonly productName: string;
      readonly currentAgeMonths: number;
      readonly maxAgeMonths: number;
      readonly ageStatus: string;
      readonly remainingQty: string;
    }[];
    readonly lowStockItems: readonly {
      readonly id: string;
      readonly name: string;
      readonly productType: string;
      readonly stockQty: string;
      readonly minStock: string;
    }[];
    readonly mentoringExpiringSoon: readonly {
      readonly id: string;
      readonly mentoringNumber: string;
      readonly customerName: string;
      readonly customerPhone: string | null;
      readonly productNameSnapshot: string;
      readonly endDate: string;
      readonly remainingDays: number;
    }[];
    readonly recentActivities: readonly {
      readonly id: string;
      readonly invoiceNumber: string;
      readonly saleDate: string;
      readonly customerNameSnapshot: string;
      readonly netAmount: string;
      readonly status: string;
      readonly paymentMethod: string;
    }[];
  };
}

function buildQuickWaUrl(phone: string, customerName: string, productName: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const normalized = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
      ? digits
      : `62${digits}`;
  const text = encodeURIComponent(
    `Halo ${customerName}, kami dari tim Pendampingan Ahli ingin menindaklanjuti perkembangan ${productName} sebelum masa pendampingan berakhir.`,
  );
  return `https://wa.me/${normalized}?text=${text}`;
}

export const Route = createFileRoute('/admin/')({
  component: AdminDashboardPage,
});

function AdminDashboardPage() {
  const today = todayIsoDate();
  const [preset, setPreset] = useState<DashboardPreset>(DASHBOARD_PRESET.FourteenDays);
  const [customStart, setCustomStart] = useState(`${today.slice(0, 7)}-01`);
  const [customEnd, setCustomEnd] = useState(today);
  const [productTypeFilter, setProductTypeFilter] = useState<'' | 'BIBIT_SAWIT' | 'PUPUK'>('');
  const [chartMode, setChartMode] = useState<'revenue_profit' | 'transactions'>('revenue_profit');
  const [topTab, setTopTab] = useState<'qty' | 'profit'>('qty');

  const summaryQuery = useQuery({
    queryKey: ['dashboard-summary', preset, customStart, customEnd, productTypeFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set('preset', preset);
      if (preset === DASHBOARD_PRESET.Custom) {
        if (customStart) qs.set('startDate', customStart);
        if (customEnd) qs.set('endDate', customEnd);
      }
      if (productTypeFilter) qs.set('productType', productTypeFilter);
      return apiFetch<DashboardSummaryResponse>(`/api/dashboard/summary?${qs.toString()}`);
    },
  });

  const presetTabs: readonly SegmentedTabItem<DashboardPreset>[] = [
    { id: DASHBOARD_PRESET.SevenDays, label: '7 Hari' },
    { id: DASHBOARD_PRESET.FourteenDays, label: '14 Hari' },
    { id: DASHBOARD_PRESET.ThirtyDays, label: '30 Hari' },
    { id: DASHBOARD_PRESET.ThisMonth, label: 'Bulan Ini' },
    { id: DASHBOARD_PRESET.Custom, label: 'Kustom' },
  ];

  const s = summaryQuery.data?.summary;
  const canViewProfit = s ? s.kpis.periodProfit !== null : false;
  const canViewMentoring = s ? s.kpis.activeMentoringCount !== null : false;

  if (summaryQuery.isLoading || !s) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Dashboard Analitik"
          description="Memuat metrik penjualan, keuntungan, batch bibit, & operasional..."
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Card key={idx} className="h-24 animate-pulse bg-muted/40 p-4" />
          ))}
        </div>
      </div>
    );
  }

  const growth = s.kpis.revenueGrowthPercent;
  const activeTopList =
    topTab === 'profit' && canViewProfit ? s.topProductsByProfit : s.topProductsByQty;
  const topMaxVal = Math.max(
    1,
    ...activeTopList.map((p) =>
      topTab === 'profit' && canViewProfit ? Math.max(0, Number(p.profit ?? 0)) : Number(p.qtySold),
    ),
  );

  const ageTotal = Math.max(1, Number(s.seedlingAgeDistribution.totalStockQty));
  const youngPct = (Number(s.seedlingAgeDistribution.youngQty) / ageTotal) * 100;
  const readyPct = (Number(s.seedlingAgeDistribution.readyQty) / ageTotal) * 100;
  const nearPct = (Number(s.seedlingAgeDistribution.nearOverAgeQty) / ageTotal) * 100;
  const overPct = (Number(s.seedlingAgeDistribution.overAgeQty) / ageTotal) * 100;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Dashboard Analitik"
        description={`Periode ${s.period.startDate} s.d. ${s.period.endDate} (${String(s.period.dayCount)} hari) • Dibandingkan ${s.period.previousStartDate} s.d. ${s.period.previousEndDate}`}
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void summaryQuery.refetch()}
              disabled={summaryQuery.isFetching}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${summaryQuery.isFetching ? 'animate-spin' : ''}`}
              />
              Refresh
            </Button>
            <Link
              to="/admin/pos"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground shadow-2xs transition hover:bg-primary/90"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              Buka Kasir
            </Link>
          </div>
        }
      />

      {/* Bilah Filter Global Interaktif */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="Filter kategori produk dashboard"
            className="inline-flex items-center gap-0.5 rounded-xl border border-border/80 bg-muted/60 p-1"
          >
            {(
              [
                { id: '', label: 'Semua Produk' },
                { id: PRODUCT_TYPE.BibitSawit, label: 'Bibit Sawit' },
                { id: PRODUCT_TYPE.Pupuk, label: 'Pupuk' },
              ] as const
            ).map((tab) => {
              const active = productTypeFilter === tab.id;
              return (
                <button
                  key={tab.id || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setProductTypeFilter(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs transition-all ${
                    active
                      ? 'bg-card font-semibold text-foreground shadow-2xs'
                      : 'font-medium text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <span
            className="hidden items-center gap-1.5 text-[11px] text-muted-foreground sm:inline-flex"
            title={
              s.cacheEngine === 'redis'
                ? 'Didukung Redis Cache Production'
                : 'Cache memori lokal aktif'
            }
          >
            <Database className="h-3.5 w-3.5 text-muted-foreground/75" />
            <span>{s.cacheEngine === 'redis' ? 'Redis Cache' : 'Cache Lokal'}</span>
            {s.cacheHit ? (
              <span className="inline-flex items-center gap-1 text-success-fg">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-success" />
                HIT
              </span>
            ) : null}
          </span>
        </div>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <SegmentedTabs
            items={presetTabs}
            value={preset}
            onChange={setPreset}
            ariaLabel="Filter rentang tanggal dashboard"
          />

          {preset === DASHBOARD_PRESET.Custom ? (
            <DateRangePicker
              align="right"
              startDate={customStart}
              endDate={customEnd}
              onChange={(range) => {
                setCustomStart(range.startDate);
                setCustomEnd(range.endDate);
              }}
            />
          ) : null}
        </div>
      </div>

      {(s.kpis.pendingReviewsCount ?? 0) > 0 ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-warning-border bg-warning-bg/50 px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-warning-bg text-warning-fg ring-1 ring-warning-border">
              <MessageSquareQuote className="h-4 w-4" />
            </span>
            <div>
              <p className="font-semibold text-foreground">
                {String(s.kpis.pendingReviewsCount)} ulasan pembeli menunggu moderasi
              </p>
              <p className="text-[11px] text-muted-foreground">
                Tinjau dan setujui ulasan terverifikasi agar tampil di halaman detail produk.
              </p>
            </div>
          </div>
          <Link
            to="/admin/cms"
            search={{ tab: 'reviews' }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90"
          >
            Moderasi Sekarang
          </Link>
        </Card>
      ) : null}

      {/* Baris 1: 6 KPI StatCards */}
      <div
        className={`grid gap-3 sm:grid-cols-2 ${canViewProfit ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}
      >
        <StatCard
          label={`Penjualan (${String(s.period.dayCount)} Hari)`}
          value={formatRupiah(s.kpis.periodRevenue)}
          hint={`${String(s.kpis.periodTxCount)} transaksi • Rata-rata ${formatRupiah(s.kpis.avgOrderValue)}${
            growth !== null ? ` • ${growth >= 0 ? '▲ +' : '▼ '}${String(growth)}% vs lalu` : ''
          }`}
          accent="sky"
        />

        {canViewProfit && s.kpis.periodProfit !== null ? (
          <StatCard
            label="Keuntungan Bersih"
            value={formatRupiah(s.kpis.periodProfit)}
            hint={`Margin ${String(s.kpis.profitMarginPercent ?? 0)}% • Modal ${formatRupiah(s.kpis.periodCost ?? 0)}`}
            accent="emerald"
          />
        ) : null}

        <StatCard
          label="Nilai Aset Stok Aktif"
          value={formatRupiah(s.kpis.inventorySellValue)}
          hint={
            s.kpis.inventoryBuyValue !== null
              ? `Modal beli: ${formatRupiah(s.kpis.inventoryBuyValue)} • ${String(s.kpis.totalProductsCount)} produk`
              : `${String(s.kpis.totalProductsCount)} produk aktif`
          }
          accent="sky"
        />

        <StatCard
          label="Barang Masuk Periode Ini"
          value={
            s.kpis.periodInboundTotal !== null
              ? formatRupiah(s.kpis.periodInboundTotal)
              : `${String(s.kpis.periodInboundCount)} Catatan`
          }
          hint={`Internal (${String(s.kpis.inboundInternalCount)}) • External (${String(s.kpis.inboundExternalCount)})`}
          accent="amber"
        />

        {canViewProfit && s.kpis.periodLossTotal !== null ? (
          <StatCard
            label="Kerugian Barang Rusak"
            value={formatRupiah(s.kpis.periodLossTotal)}
            hint={`Opname ${formatRupiah(s.kpis.periodOpnameLoss ?? 0)} • Void Rusak ${formatRupiah(s.kpis.periodVoidLoss ?? 0)}`}
            accent="rose"
          />
        ) : null}

        {canViewMentoring && s.kpis.activeMentoringCount !== null ? (
          <StatCard
            label="Pendampingan Berjalan"
            value={`${String(s.kpis.activeMentoringCount)} Pelanggan`}
            hint={
              (s.kpis.expiringSoonMentoringCount ?? 0) > 0
                ? `${String(s.kpis.expiringSoonMentoringCount)} berakhir ≤ 30 hari`
                : 'Tidak ada yang berakhir dalam 30 hari'
            }
            accent="slate"
          />
        ) : (
          <StatCard
            label="Peringatan Stok & Bibit"
            value={`${String(s.kpis.lowStockCount)} Menipis`}
            hint={`${String(s.kpis.overAgeBatchCount)} batch bibit perlu perhatian`}
            accent="amber"
          />
        )}
      </div>

      {/* Baris 2: Grafik Tren Interaktif + Komposisi Kategori & Pembayaran */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="p-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                <h2 className="text-xs font-semibold text-foreground">
                  Grafik Tren Penjualan Interaktif
                </h2>
                {growth !== null ? (
                  <Badge tone={growth >= 0 ? 'success' : 'danger'}>
                    <span className="inline-flex items-center gap-0.5">
                      {growth >= 0 ? (
                        <ArrowUpRight className="h-3 w-3" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3" />
                      )}
                      {growth >= 0 ? '+' : ''}
                      {String(growth)}%
                    </span>
                  </Badge>
                ) : null}
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Arahkan kursor ke batang/titik tanggal untuk detail omzet, modal, untung &amp; nota.
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setChartMode('revenue_profit')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  chartMode === 'revenue_profit'
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {canViewProfit ? 'Omzet & Untung' : 'Omzet Harian'}
              </button>
              <button
                type="button"
                onClick={() => setChartMode('transactions')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  chartMode === 'transactions'
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Transaksi
              </button>
            </div>
          </div>

          <div className="mt-3">
            <DashboardAnalyticsChart
              data={s.salesTrend}
              mode={chartMode}
              canViewProfit={canViewProfit}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-4 border-t border-border pt-2 text-[11px] text-muted-foreground">
            {chartMode === 'revenue_profit' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-primary" />
                  Omzet Bersih
                </span>
                {canViewProfit ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-chart-profit" />
                    Keuntungan Bersih
                  </span>
                ) : null}
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                Jumlah Nota Transaksi Harian
              </span>
            )}
          </div>
        </Card>

        <div className="space-y-4 lg:col-span-4">
          {/* Komposisi Bibit Sawit vs Pupuk */}
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-primary" />
                <h2 className="text-xs font-semibold text-foreground">Komposisi Kategori Produk</h2>
              </div>
              {productTypeFilter ? (
                <button
                  type="button"
                  onClick={() => setProductTypeFilter('')}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Reset Filter
                </button>
              ) : null}
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Klik kategori untuk menyaring grafik &amp; peringkat.
            </p>
            <div className="mt-3 space-y-3">
              {s.categoryBreakdown.map((cat) => {
                const isSelected = productTypeFilter === cat.productType;
                const isSawit = cat.productType === PRODUCT_TYPE.BibitSawit;
                return (
                  <button
                    key={cat.productType}
                    type="button"
                    onClick={() => setProductTypeFilter(isSelected ? '' : cat.productType)}
                    className={`w-full rounded-lg border p-2.5 text-left transition ${
                      isSelected
                        ? 'border-primary bg-primary/10'
                        : 'border-border bg-muted/20 hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-foreground">{cat.label}</span>
                      <span className="font-bold tabular-nums text-foreground">
                        {String(cat.sharePercent)}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${isSawit ? 'bg-emerald-500' : 'bg-sky-500'}`}
                        style={{ width: `${String(Math.min(100, cat.sharePercent))}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                      <span>Omzet: {formatRupiah(cat.revenue)}</span>
                      {canViewProfit && cat.profit !== null ? (
                        <span className="font-medium text-success-fg">
                          +{formatRupiah(cat.profit)}
                        </span>
                      ) : (
                        <span>{formatQty(cat.qtySold)} unit</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Metode Pembayaran */}
          <Card className="p-4">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-primary" />
              <h2 className="text-xs font-semibold text-foreground">Metode Pembayaran</h2>
            </div>
            <div className="mt-3 space-y-2.5">
              {s.paymentBreakdown.map((pm) => (
                <div key={pm.paymentMethod} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-foreground">{pm.label}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {String(pm.txCount)} nota •{' '}
                      <strong className="text-foreground">{formatRupiah(pm.revenue)}</strong>
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full ${
                        pm.paymentMethod === 'CASH' ? 'bg-amber-500' : 'bg-indigo-500'
                      }`}
                      style={{ width: `${String(Math.min(100, pm.sharePercent))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* Baris 3: Top 5 Produk Terbaik & Distribusi Umur Bibit Sawit */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold text-foreground">Top 5 Produk Periode Ini</h2>
              <p className="text-[11px] text-muted-foreground">
                Peringkat penjualan bersih setelah dikurangi item void.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setTopTab('qty')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  topTab === 'qty'
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Terlaris (Qty)
              </button>
              {canViewProfit ? (
                <button
                  type="button"
                  onClick={() => setTopTab('profit')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    topTab === 'profit'
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Untung Tertinggi
                </button>
              ) : null}
            </div>
          </div>

          {activeTopList.length === 0 ? (
            <p className="mt-4 text-xs text-muted-foreground">
              Belum ada produk terjual pada rentang tanggal ini.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {activeTopList.map((prod, idx) => {
                const metricVal =
                  topTab === 'profit' && canViewProfit
                    ? Math.max(0, Number(prod.profit ?? 0))
                    : Number(prod.qtySold);
                const pct = Math.max(6, Math.round((metricVal / topMaxVal) * 100));
                return (
                  <Link
                    key={prod.productId}
                    to="/admin/produk"
                    className="block rounded-lg border border-border bg-muted/15 p-2.5 transition hover:border-primary/40 hover:bg-muted/35"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-primary/15 text-[10.5px] font-bold text-primary">
                          {String(idx + 1)}
                        </span>
                        <span className="truncate font-semibold text-foreground">
                          {prod.productName}
                        </span>
                      </div>
                      <span className="shrink-0 font-bold tabular-nums text-foreground">
                        {topTab === 'profit' && canViewProfit && prod.profit !== null
                          ? `+${formatRupiah(prod.profit)}`
                          : `${formatQty(prod.qtySold)} ${prod.unit}`}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${
                          topTab === 'profit' ? 'bg-emerald-500' : 'bg-primary'
                        }`}
                        style={{ width: `${String(pct)}%` }}
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10.5px] text-muted-foreground tabular-nums">
                      <span>
                        Terjual {formatQty(prod.qtySold)} {prod.unit}
                      </span>
                      <span>Omzet: {formatRupiah(prod.revenue)}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Card>

        {/* Distribusi Umur Batch Bibit Sawit */}
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sprout className="h-4 w-4 text-emerald-500" />
              <div>
                <h2 className="text-xs font-semibold text-foreground">
                  Distribusi Umur Bibit Sawit
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Total stok aktif: {formatQty(s.seedlingAgeDistribution.totalStockQty)} Pokok
                </p>
              </div>
            </div>
            <Link
              to="/admin/opname"
              className="text-[11px] font-medium text-primary hover:underline"
            >
              Opname / Afkir →
            </Link>
          </div>

          <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-muted">
            {youngPct > 0 ? (
              <div
                className="bg-sky-500"
                style={{ width: `${String(youngPct)}%` }}
                title={`Muda (<12 bln): ${formatQty(s.seedlingAgeDistribution.youngQty)} Pokok`}
              />
            ) : null}
            {readyPct > 0 ? (
              <div
                className="bg-emerald-500"
                style={{ width: `${String(readyPct)}%` }}
                title={`Siap Tanam: ${formatQty(s.seedlingAgeDistribution.readyQty)} Pokok`}
              />
            ) : null}
            {nearPct > 0 ? (
              <div
                className="bg-amber-500"
                style={{ width: `${String(nearPct)}%` }}
                title={`Mendekati Batas: ${formatQty(s.seedlingAgeDistribution.nearOverAgeQty)} Pokok`}
              />
            ) : null}
            {overPct > 0 ? (
              <div
                className="bg-rose-500"
                style={{ width: `${String(overPct)}%` }}
                title={`Lewat Umur: ${formatQty(s.seedlingAgeDistribution.overAgeQty)} Pokok`}
              />
            ) : null}
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
            <div className="rounded-md border border-border bg-muted/20 px-2 py-1.5">
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-sky-500" />
                &lt; 12 Bln
              </span>
              <p className="mt-0.5 font-semibold tabular-nums text-foreground">
                {formatQty(s.seedlingAgeDistribution.youngQty)}
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/20 px-2 py-1.5">
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Siap Tanam
              </span>
              <p className="mt-0.5 font-semibold tabular-nums text-foreground">
                {formatQty(s.seedlingAgeDistribution.readyQty)}
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/20 px-2 py-1.5">
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                Mendekati
              </span>
              <p className="mt-0.5 font-semibold tabular-nums text-warning-fg">
                {formatQty(s.seedlingAgeDistribution.nearOverAgeQty)}
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/20 px-2 py-1.5">
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                Over-Age
              </span>
              <p className="mt-0.5 font-semibold tabular-nums text-destructive-fg">
                {formatQty(s.seedlingAgeDistribution.overAgeQty)}
              </p>
            </div>
          </div>

          <div className="mt-3 border-t border-border pt-2.5">
            {s.overAgeBatches.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Seluruh kelompok umur bibit sawit berada dalam batas layak tanam.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {s.overAgeBatches.slice(0, 4).map((b) => (
                  <div
                    key={b.batchCode}
                    className="flex items-center justify-between py-1.5 text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate font-semibold text-foreground">
                        {b.productName} ({b.batchCode})
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Umur {String(b.currentAgeMonths)} bln (maks {String(b.maxAgeMonths)} bln) •
                        Sisa {formatQty(b.remainingQty)} Pokok
                      </p>
                    </div>
                    <Badge
                      tone={b.ageStatus === 'OVER_AGE' ? 'danger' : 'warning'}
                      className="shrink-0 whitespace-nowrap"
                    >
                      {b.ageStatus === 'OVER_AGE' ? 'Lewat Umur' : 'Mendekati'}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Baris 4: Follow-Up Pendampingan & Stok Menipis (1 baris berdua) */}
      <div className={`grid gap-4 ${canViewMentoring ? 'lg:grid-cols-2' : 'grid-cols-1'}`}>
        {canViewMentoring ? (
          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-semibold text-foreground">Follow-Up Pendampingan</h2>
                <span className="text-[11px] text-muted-foreground">≤ 30 hari</span>
              </div>
              <Link
                to="/admin/pendampingan"
                className="text-xs font-medium text-primary transition-colors hover:underline"
              >
                Lihat Semua →
              </Link>
            </div>
            {s.mentoringExpiringSoon.length === 0 ? (
              <div className="mt-4 flex items-center gap-3 rounded-lg bg-muted/35 px-3.5 py-3">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success-fg" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground">
                    Belum ada pendampingan yang segera berakhir
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Seluruh program pendampingan aktif masih berada di atas batas 30 hari.
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-3 divide-y divide-border/70 border-t border-border/70">
                {s.mentoringExpiringSoon.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{m.customerName}</p>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {m.productNameSnapshot} · Sisa{' '}
                        <span className="font-medium text-warning-fg">
                          {String(m.remainingDays)} hari
                        </span>{' '}
                        (
                        {new Date(`${m.endDate}T00:00:00`).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                        )
                      </p>
                    </div>
                    {m.customerPhone ? (
                      <a
                        href={buildQuickWaUrl(
                          m.customerPhone,
                          m.customerName,
                          m.productNameSnapshot,
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                      >
                        <MessageCircle className="h-3 w-3" />
                        Hubungi WA
                      </a>
                    ) : (
                      <span className="shrink-0 text-[11px] font-medium tabular-nums text-warning-fg">
                        {String(m.remainingDays)} hr lagi
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        ) : null}

        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-warning" />
              <h2 className="text-sm font-semibold text-foreground">Stok Menipis</h2>
              {s.lowStockItems.length > 0 ? (
                <span className="text-[11px] font-medium tabular-nums text-warning-fg">
                  ({String(s.lowStockItems.length)})
                </span>
              ) : null}
            </div>
            <Link
              to="/admin/stok-masuk"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary transition-colors hover:underline"
            >
              <PackagePlus className="h-3.5 w-3.5" />
              Barang Masuk →
            </Link>
          </div>
          {s.lowStockItems.length === 0 ? (
            <div className="mt-4 flex items-center gap-3 rounded-lg bg-muted/35 px-3.5 py-3">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success-fg" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">
                  Stok seluruh produk masih aman
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Tidak ada produk yang berada di bawah batas stok minimum saat ini.
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-3 divide-y divide-border/70 border-t border-border/70">
              {s.lowStockItems.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <span className="truncate font-medium text-foreground">{item.name}</span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums text-[11px]">
                    <span className="font-semibold text-warning-fg">
                      Sisa {formatQty(item.stockQty)}
                    </span>
                    <span className="text-muted-foreground"> / min {formatQty(item.minStock)}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Baris 5: Transaksi Terbaru (Full Width) */}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Transaksi Terbaru</h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Ringkasan nota penjualan terakhir yang tercatat di kasir.
            </p>
          </div>
          <Link
            to="/admin/penjualan"
            className="text-xs font-medium text-primary transition-colors hover:underline"
          >
            Semua Nota →
          </Link>
        </div>

        {s.recentActivities.length === 0 ? (
          <div className="border-t border-border/70 px-5 py-8 text-center text-xs text-muted-foreground">
            Belum ada transaksi penjualan yang tercatat.
          </div>
        ) : (
          <div className="dms-table-wrapper border-t border-border/70">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-border/70 bg-muted/35 text-[11px] font-medium text-muted-foreground">
                <tr>
                  <th className="whitespace-nowrap px-5 py-2.5">No. Nota</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Pelanggan</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Tanggal</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Pembayaran</th>
                  <th className="whitespace-nowrap px-4 py-2.5">Status</th>
                  <th className="whitespace-nowrap px-5 py-2.5 text-right">Total Bersih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {s.recentActivities.map((act) => {
                  const statusDot =
                    act.status === SALE_STATUS.Void
                      ? 'bg-destructive'
                      : act.status === SALE_STATUS.PartialVoid
                        ? 'bg-warning'
                        : 'bg-success';
                  const statusLabel =
                    act.status === SALE_STATUS.Void
                      ? 'Dibatalkan'
                      : act.status === SALE_STATUS.PartialVoid
                        ? 'Void Sebagian'
                        : 'Selesai';
                  const statusTextClass =
                    act.status === SALE_STATUS.Void
                      ? 'text-destructive-fg'
                      : act.status === SALE_STATUS.PartialVoid
                        ? 'text-warning-fg'
                        : 'text-foreground';

                  return (
                    <tr key={act.id} className="transition-colors hover:bg-muted/30">
                      <td className="whitespace-nowrap px-5 py-3 font-medium tracking-wide text-foreground">
                        {act.invoiceNumber}
                      </td>
                      <td className="max-w-[260px] truncate px-4 py-3 text-foreground">
                        {act.customerNameSnapshot}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                        {new Date(`${act.saleDate}T00:00:00`).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                        {act.paymentMethod === 'CASH' ? 'Tunai' : 'Transfer'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${statusTextClass}`}
                        >
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDot}`}
                          />
                          <span>{statusLabel}</span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-foreground">
                        {formatRupiah(act.netAmount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
