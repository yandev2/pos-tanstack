import {
  PERMISSION,
  SALE_STATUS,
  VOID_ITEM_CONDITION,
  type AuthUser,
  type VoidItemCondition,
} from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
  CalendarPlus,
  Check,
  Copy,
  ExternalLink,
  Eye,
  MessageCircle,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCcw,
  Star,
  TrendingUp,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { ReviewQrCard } from '@/components/shared/review-qr-card';
import { SegmentedTabs, type SegmentedTabItem } from '@/components/shared/segmented-tabs';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import {
  AlertBanner,
  Badge,
  Button,
  DatePicker,
  Input,
  Label,
  Select,
  StatCard,
} from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { copyTextToClipboard } from '@/lib/clipboard';
import { formatQty, formatRupiah } from '@/lib/format';

interface SaleRow {
  readonly id: string;
  readonly invoiceNumber: string;
  readonly customerNameSnapshot: string;
  readonly customerPhoneSnapshot: string | null;
  readonly customerAddressSnapshot: string | null;
  readonly saleDate: string;
  readonly totalAmount: string;
  readonly totalCost: string | null;
  readonly totalProfit: string | null;
  readonly voidedAmount: string;
  readonly voidedCost: string | null;
  readonly netAmount: string;
  readonly netProfit: string | null;
  readonly paymentMethod: string;
  readonly paidAmount: string;
  readonly status: string;
  readonly notes: string | null;
  readonly createdAt: string;
}

interface SaleVoidItemRow {
  readonly id: string;
  readonly voidNumber: string;
  readonly voidDate: string;
  readonly reason: string;
  readonly saleId: string;
  readonly invoiceNumber: string;
  readonly saleDate: string;
  readonly customerNameSnapshot: string;
  readonly productId: string;
  readonly productNameSnapshot: string;
  readonly unitSnapshot: string;
  readonly qtyVoided: string;
  readonly condition: string;
  readonly restoredToStock: boolean;
  readonly unitPrice: string;
  readonly voidAmount: string;
  readonly unitCost: string | null;
  readonly totalCost: string | null;
  readonly lossAmount: string | null;
}

interface SaleDetailResponse {
  readonly item: {
    readonly sale: SaleRow & {
      readonly createdByName: string | null;
      readonly voidedByName: string | null;
      readonly voidedAt: string | null;
      readonly voidReason: string | null;
    };
    readonly items: readonly {
      readonly id: string;
      readonly productId: string;
      readonly productNameSnapshot: string;
      readonly productTypeSnapshot: string;
      readonly unitSnapshot: string;
      readonly qty: string;
      readonly voidedQty: string;
      readonly remainingQty: string;
      readonly unitPrice: string;
      readonly subtotal: string;
      readonly netSubtotal: string;
      readonly totalCogs: string | null;
      readonly netCogs: string | null;
      readonly profit: string | null;
      readonly netProfit: string | null;
      readonly batches: readonly {
        readonly batchCode: string;
        readonly qty: string;
        readonly unitCost: string | null;
      }[];
    }[];
    readonly voidItems: readonly SaleVoidItemRow[];
    readonly mentoringRecords: readonly {
      readonly id: string;
      readonly mentoringNumber: string;
      readonly productNameSnapshot: string;
      readonly durationMonthsSnapshot: number;
      readonly startDate: string;
      readonly endDate: string;
      readonly status: string;
    }[];
    readonly reviewToken: {
      readonly token: string;
      readonly status: string;
      readonly expiresAt: string;
      readonly submittedAt: string | null;
      readonly reviewedProductsCount: number;
      readonly totalReviewableProductsCount: number;
    } | null;
  };
}

function formatDateTimeId(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildSaleWaUrl(phone: string, customerName: string, invoiceNumber: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const normalized = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
      ? digits
      : `62${digits}`;
  const text = encodeURIComponent(
    `Halo ${customerName}, berikut informasi transaksi ${invoiceNumber} dari toko kami.`,
  );
  return `https://wa.me/${normalized}?text=${text}`;
}

function buildReviewWaUrl(
  phone: string,
  customerName: string,
  invoiceNumber: string,
  reviewUrl: string,
  expiresAt: string,
): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const normalized = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
      ? digits
      : `62${digits}`;
  const expDate = new Date(expiresAt).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const text = encodeURIComponent(
    `Halo ${customerName}, terima kasih telah berbelanja (Nota ${invoiceNumber}). Mohon bantuannya untuk memberikan ulasan pada produk yang dibeli melalui tautan terverifikasi berikut (berlaku hingga ${expDate}):\n${reviewUrl}`,
  );
  return `https://wa.me/${normalized}?text=${text}`;
}

interface VoidListResponse {
  readonly items: readonly SaleVoidItemRow[];
  readonly summary: {
    readonly totalVoidItems: number;
    readonly totalQtyVoided: string;
    readonly totalRestoredQty: string;
    readonly totalDamagedQty: string;
    readonly totalVoidAmount: string;
    readonly totalLossAmount: string | null;
  };
}

interface ProfitReportResponse {
  readonly report: {
    readonly startDate: string;
    readonly endDate: string;
    readonly totalTransactions: number;
    readonly totalQtySold: string;
    readonly totalRevenue: string;
    readonly totalCost: string;
    readonly totalProfit: string;
    readonly products: readonly {
      readonly productId: string;
      readonly productName: string;
      readonly unit: string;
      readonly qtySold: string;
      readonly totalRevenue: string;
      readonly totalCost: string;
      readonly totalProfit: string;
    }[];
  };
}

interface VoidDraftLine {
  readonly qty: number;
  readonly condition: VoidItemCondition;
}

export const Route = createFileRoute('/admin/penjualan')({
  component: AdminSalesHistoryPage,
});

function AdminSalesHistoryPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'sales' | 'voids'>('sales');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [voidConditionFilter, setVoidConditionFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [detailSaleId, setDetailSaleId] = useState<string | null>(null);
  const [copiedReviewToken, setCopiedReviewToken] = useState<string | null>(null);
  const [showDetailReviewQr, setShowDetailReviewQr] = useState(false);
  const [detailReviewAlert, setDetailReviewAlert] = useState<{
    tone: 'success' | 'danger';
    msg: string;
  } | null>(null);
  const [profitModalOpen, setProfitModalOpen] = useState(false);

  const [voidTarget, setVoidTarget] = useState<SaleRow | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidDrafts, setVoidDrafts] = useState<Record<string, VoidDraftLine>>({});
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),
  });
  const user = meQuery.data?.user;
  const perms = new Set(user?.permissions ?? []);
  const canViewProfit = user?.role === 'superadmin' || perms.has(PERMISSION.ProfitReportView);
  const canViewCost =
    canViewProfit || user?.role === 'superadmin' || perms.has(PERMISSION.ProductsViewCost);
  const canVoid = user?.role === 'superadmin' || perms.has(PERMISSION.SalesVoid);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-sales', statusFilter, startDate, endDate],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      return apiFetch<{ items: SaleRow[] }>(`/api/sales?${qs.toString()}`);
    },
  });

  const voidsQuery = useQuery({
    queryKey: ['admin-sales-voids', voidConditionFilter, startDate, endDate, search],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (voidConditionFilter) qs.set('condition', voidConditionFilter);
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      if (activeTab === 'voids' && search.trim()) qs.set('search', search.trim());
      return apiFetch<VoidListResponse>(`/api/sales/voids?${qs.toString()}`);
    },
  });

  const profitQuery = useQuery({
    queryKey: ['admin-profit-report', startDate, endDate],
    enabled: canViewProfit,
    queryFn: () => {
      const qs = new URLSearchParams();
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      return apiFetch<ProfitReportResponse>(`/api/reports/profit?${qs.toString()}`);
    },
  });

  const detailQuery = useQuery({
    queryKey: ['admin-sale-detail', detailSaleId],
    enabled: Boolean(detailSaleId),
    queryFn: () => apiFetch<SaleDetailResponse>(`/api/sales/${detailSaleId ?? ''}`),
  });

  const voidDetailQuery = useQuery({
    queryKey: ['admin-sale-void-target', voidTarget?.id],
    enabled: Boolean(voidTarget),
    queryFn: async () => {
      const res = await apiFetch<SaleDetailResponse>(`/api/sales/${voidTarget?.id ?? ''}`);
      const initialDrafts: Record<string, VoidDraftLine> = {};
      const activeItems = res.item.items.filter((i) => Number(i.remainingQty) > 0);
      for (const item of activeItems) {
        initialDrafts[item.id] = {
          qty: activeItems.length === 1 ? Number(item.remainingQty) : 0,
          condition: VOID_ITEM_CONDITION.Good,
        };
      }
      setVoidDrafts(initialDrafts);
      return res;
    },
  });

  const voidMutation = useMutation({
    mutationFn: (payload: {
      saleId: string;
      reason: string;
      items: readonly { saleItemId: string; qty: number; condition: VoidItemCondition }[];
    }) =>
      apiFetch<{
        item: {
          voidNumber: string;
          totalLossAmount: string | null;
        };
      }>(`/api/sales/${payload.saleId}/void`, {
        method: 'POST',
        body: JSON.stringify({
          reason: payload.reason,
          items: payload.items,
        }),
      }),
    onSuccess: async (res) => {
      const lossNum = Number(res.item.totalLossAmount ?? 0);
      setFeedback({
        tone: 'success',
        msg:
          lossNum > 0
            ? `Void ${res.item.voidNumber} berhasil disimpan. Total kerugian barang rusak: ${formatRupiah(lossNum)}.`
            : `Void ${res.item.voidNumber} berhasil disimpan & barang layak jual dikembalikan ke stok.`,
      });
      setVoidTarget(null);
      setVoidReason('');
      setVoidDrafts({});
      await queryClient.invalidateQueries({ queryKey: ['admin-sales'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-sales-voids'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-sale-detail'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-profit-report'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-product-detail'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-product-voids'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-mentoring'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal memproses void transaksi.',
      });
    },
  });

  const extendReviewTokenMutation = useMutation({
    mutationFn: (payload: { saleId: string; extraDays: number; regenerateToken?: boolean }) =>
      apiFetch<{
        item: {
          token: string;
          status: string;
          expiresAt: string;
          submittedAt: string | null;
          reviewedProductsCount: number;
          totalReviewableProductsCount: number;
        };
      }>(`/api/sales/${payload.saleId}/review-token/extend`, {
        method: 'POST',
        body: JSON.stringify({
          extraDays: payload.extraDays,
          regenerateToken: Boolean(payload.regenerateToken),
        }),
      }),
    onSuccess: async (res, vars) => {
      setDetailReviewAlert({
        tone: 'success',
        msg: vars.regenerateToken
          ? `Tautan ulasan baru berhasil diterbitkan dan berlaku hingga ${formatDateTimeId(res.item.expiresAt)}.`
          : `Masa berlaku tautan ulasan diperpanjang +${String(vars.extraDays)} hari hingga ${formatDateTimeId(res.item.expiresAt)}.`,
      });
      await queryClient.invalidateQueries({ queryKey: ['admin-sale-detail', vars.saleId] });
    },
    onError: (err) => {
      setDetailReviewAlert({
        tone: 'danger',
        msg:
          err instanceof ApiClientError
            ? err.message
            : 'Gagal memperpanjang masa berlaku tautan ulasan.',
      });
    },
  });

  const openVoidModal = (sale: SaleRow) => {
    setVoidTarget(sale);
    setVoidReason('');
    setVoidDrafts({});
  };

  const voidTargetItems = (voidDetailQuery.data?.item.items ?? []).filter(
    (i) => Number(i.remainingQty) > 0,
  );
  const selectedVoidLines = voidTargetItems
    .map((item) => {
      const draft = voidDrafts[item.id];
      const qty = draft?.qty ?? 0;
      const condition = draft?.condition ?? VOID_ITEM_CONDITION.Good;
      const origQty = Number(item.qty);
      const unitCost =
        item.totalCogs !== null && origQty > 0 ? Number(item.totalCogs) / origQty : 0;
      const estimatedLoss =
        condition === VOID_ITEM_CONDITION.Damaged && qty > 0 ? qty * unitCost : 0;
      return {
        item,
        qty,
        condition,
        remainingQty: Number(item.remainingQty),
        estimatedLoss,
      };
    })
    .filter((x) => x.qty > 0);

  const totalEstimatedLoss = selectedVoidLines.reduce((sum, l) => sum + l.estimatedLoss, 0);
  const totalSelectedRestored = selectedVoidLines.filter(
    (l) => l.condition === VOID_ITEM_CONDITION.Good,
  ).length;
  const totalSelectedDamaged = selectedVoidLines.filter(
    (l) => l.condition === VOID_ITEM_CONDITION.Damaged,
  ).length;
  const hasInvalidVoidQty = selectedVoidLines.some(
    (l) =>
      l.qty > l.remainingQty + 1e-9 ||
      (l.item.productTypeSnapshot === 'BIBIT_SAWIT' && !Number.isInteger(l.qty)),
  );

  const handleSubmitVoid = (e: FormEvent) => {
    e.preventDefault();
    if (!voidTarget || selectedVoidLines.length === 0 || hasInvalidVoidQty) return;
    voidMutation.mutate({
      saleId: voidTarget.id,
      reason: voidReason.trim(),
      items: selectedVoidLines.map((l) => ({
        saleItemId: l.item.id,
        qty: l.qty,
        condition: l.condition,
      })),
    });
  };

  const rows = (data?.items ?? []).filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.invoiceNumber.toLowerCase().includes(q) || s.customerNameSnapshot.toLowerCase().includes(q)
    );
  });

  const voidRows = voidsQuery.data?.items ?? [];
  const voidSummary = voidsQuery.data?.summary;

  const modalFilterCount =
    activeTab === 'sales'
      ? [statusFilter, startDate, endDate].filter(Boolean).length
      : [voidConditionFilter, startDate, endDate].filter(Boolean).length;
  const activeFilterCount = modalFilterCount + (search.trim() ? 1 : 0);
  const report = profitQuery.data?.report;

  const tabItems: readonly SegmentedTabItem<'sales' | 'voids'>[] = [
    {
      id: 'sales',
      label: 'Riwayat Penjualan',
      icon: Receipt,
      badge: rows.length,
    },
    {
      id: 'voids',
      label: 'Riwayat Item Void & Kerugian',
      icon: RotateCcw,
      badge: voidSummary?.totalVoidItems ?? voidRows.length,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Penjualan & Rekap Keuntungan"
        description="Catatan transaksi penjualan, pembatalan (void) item sebagian/penuh, serta pantauan kerugian barang rusak."
        actions={
          canViewProfit && report ? (
            <Button size="sm" variant="outline" onClick={() => setProfitModalOpen(true)}>
              <TrendingUp className="h-3.5 w-3.5 text-success" />
              Untung per Produk
            </Button>
          ) : undefined
        }
      />

      {feedback ? (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.msg}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      {activeTab === 'sales' && canViewProfit && report ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            label="Total Harga Jual Bersih"
            value={formatRupiah(report.totalRevenue)}
            hint={`${String(report.totalTransactions)} transaksi (${report.startDate} s.d. ${report.endDate})`}
            accent="sky"
          />
          <StatCard
            label="Total Harga Beli (Modal)"
            value={formatRupiah(report.totalCost)}
            hint="Akumulasi modal batch terjual bersih"
            accent="amber"
          />
          <StatCard
            label="Total Keuntungan Bersih"
            value={formatRupiah(report.totalProfit)}
            hint="Rumus langsung: Harga Jual - Harga Beli"
            accent="emerald"
          />
        </div>
      ) : null}

      {activeTab === 'voids' && voidSummary ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            label="Total Item Di-Void"
            value={`${String(voidSummary.totalVoidItems)} Baris (${formatQty(voidSummary.totalQtyVoided)} unit)`}
            hint={`Kembali ke stok: ${formatQty(voidSummary.totalRestoredQty)} • Rusak: ${formatQty(voidSummary.totalDamagedQty)}`}
            accent="sky"
          />
          <StatCard
            label="Nilai Penjualan Dibatalkan"
            value={formatRupiah(voidSummary.totalVoidAmount)}
            hint="Akumulasi nominal jual dari item void"
            accent="amber"
          />
          <StatCard
            label="Total Kerugian Item Void"
            value={
              canViewCost && voidSummary.totalLossAmount !== null
                ? formatRupiah(voidSummary.totalLossAmount)
                : '—'
            }
            hint="Modal beli item kondisi Rusak (tidak kembali ke stok)"
            accent="rose"
          />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          items={tabItems}
          value={activeTab}
          onChange={setActiveTab}
          ariaLabel="Tab Penjualan dan Void"
        />
      </div>

      <TableFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={
          activeTab === 'sales'
            ? 'Cari nomor nota atau nama pembeli...'
            : 'Cari no. void, no. nota, produk, pembeli, atau alasan...'
        }
        activeFilterCount={activeFilterCount}
        filterModalCount={modalFilterCount}
        filterModalTitle={
          activeTab === 'sales' ? 'Filter Penjualan & Periode' : 'Filter Riwayat Item Void'
        }
        filterModalDescription="Saring data sesuai status, kondisi, dan rentang tanggal."
        resultSummary={
          activeTab === 'sales'
            ? `${String(rows.length)} nota`
            : `${String(voidRows.length)} item void`
        }
        onReset={() => {
          setSearch('');
          setStatusFilter('');
          setVoidConditionFilter('');
          setStartDate('');
          setEndDate('');
        }}
        onResetModalFilters={() => {
          setStatusFilter('');
          setVoidConditionFilter('');
          setStartDate('');
          setEndDate('');
        }}
        filterModalContent={
          <div className="grid gap-3 sm:grid-cols-2">
            {activeTab === 'sales' ? (
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Status Nota</Label>
                <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="">Semua Status</option>
                  <option value={SALE_STATUS.Completed}>Selesai</option>
                  <option value={SALE_STATUS.PartialVoid}>Void Sebagian</option>
                  <option value={SALE_STATUS.Void}>Void Penuh</option>
                </Select>
              </div>
            ) : (
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Kondisi Barang Void</Label>
                <Select
                  value={voidConditionFilter}
                  onChange={(e) => setVoidConditionFilter(e.target.value)}
                >
                  <option value="">Semua Kondisi</option>
                  <option value={VOID_ITEM_CONDITION.Good}>
                    Masih Bisa Dijual (Kembali ke Stok)
                  </option>
                  <option value={VOID_ITEM_CONDITION.Damaged}>Rusak (Tidak Kembali ke Stok)</option>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Dari Tanggal</Label>
              <DatePicker value={startDate} onChange={setStartDate} placeholder="Pilih mulai" />
            </div>
            <div className="space-y-1.5">
              <Label>Sampai Tanggal</Label>
              <DatePicker
                value={endDate}
                onChange={setEndDate}
                align="right"
                placeholder="Pilih akhir"
              />
            </div>
          </div>
        }
      />

      {activeTab === 'sales' ? (
        <div className="dms-table-wrapper rounded-lg border border-border bg-card shadow-xs">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="whitespace-nowrap px-3 py-2.5">No. Nota</th>
                <th className="whitespace-nowrap px-3 py-2.5">Tanggal</th>
                <th className="whitespace-nowrap px-3 py-2.5">Pembeli</th>
                <th className="whitespace-nowrap px-3 py-2.5">Metode</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right">Total Jual</th>
                {canViewProfit ? (
                  <>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right">Harga Beli</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right">Keuntungan</th>
                  </>
                ) : null}
                <th className="whitespace-nowrap px-3 py-2.5">Status</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={canViewProfit ? 9 : 7}
                    className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                  >
                    Memuat riwayat penjualan...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={canViewProfit ? 9 : 7}
                    className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                  >
                    Belum ada data penjualan yang cocok.
                  </td>
                </tr>
              ) : (
                rows.map((s) => {
                  return (
                    <tr key={s.id} className="transition-colors hover:bg-muted/40">
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] font-semibold text-foreground">
                        {s.invoiceNumber}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground tabular-nums">
                        {s.saleDate}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-foreground">
                        {s.customerNameSnapshot}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {s.paymentMethod === 'CASH' ? 'Tunai' : 'Transfer'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums">
                        {formatRupiah(s.netAmount)}
                      </td>
                      {canViewProfit ? (
                        <>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                            {s.totalCost !== null
                              ? formatRupiah(
                                  s.status === SALE_STATUS.Void
                                    ? 0
                                    : Math.max(0, Number(s.totalCost) - Number(s.voidedCost ?? 0)),
                                )
                              : '—'}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                            {s.netProfit !== null ? (
                              <Badge
                                tone={Number(s.netProfit) >= 0 ? 'success' : 'danger'}
                                className="whitespace-nowrap"
                              >
                                {Number(s.netProfit) >= 0 ? '+' : ''}
                                {formatRupiah(s.netProfit)}
                              </Badge>
                            ) : (
                              '—'
                            )}
                          </td>
                        </>
                      ) : null}
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {s.status === SALE_STATUS.Void ? (
                          <Badge tone="danger" className="whitespace-nowrap">
                            VOID
                          </Badge>
                        ) : s.status === SALE_STATUS.PartialVoid ? (
                          <Badge tone="warning" className="whitespace-nowrap">
                            Void Sebagian
                          </Badge>
                        ) : (
                          <Badge tone="success" className="whitespace-nowrap">
                            Selesai
                          </Badge>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setDetailSaleId(s.id)}>
                            <Eye className="h-3.5 w-3.5" />
                            Detail
                          </Button>
                          {canVoid && s.status !== SALE_STATUS.Void ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openVoidModal(s)}
                              className="text-destructive-fg"
                            >
                              Void
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="dms-table-wrapper rounded-lg border border-border bg-card shadow-xs">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="whitespace-nowrap px-3.5 py-2.5">No. Void &amp; Tgl</th>
                <th className="whitespace-nowrap px-3.5 py-2.5">Transaksi / Nota</th>
                <th className="whitespace-nowrap px-3.5 py-2.5">Item Produk</th>
                <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Qty Void</th>
                <th className="whitespace-nowrap px-3.5 py-2.5">Kondisi &amp; Stok</th>
                {canViewCost ? (
                  <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Total Kerugian</th>
                ) : null}
                <th className="whitespace-nowrap px-3.5 py-2.5">Alasan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {voidsQuery.isLoading ? (
                <tr>
                  <td
                    colSpan={canViewCost ? 7 : 6}
                    className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                  >
                    Memuat riwayat void item...
                  </td>
                </tr>
              ) : voidRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={canViewCost ? 7 : 6}
                    className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                  >
                    Belum ada data item yang di-void.
                  </td>
                </tr>
              ) : (
                voidRows.map((v) => (
                  <tr key={v.id} className="transition-colors hover:bg-muted/40">
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="font-mono text-[11px] font-semibold text-foreground">
                        {v.voidNumber}
                      </div>
                      <div className="text-[10.5px] tabular-nums text-muted-foreground">
                        {v.voidDate}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => setDetailSaleId(v.saleId)}
                        className="font-mono text-[11px] font-semibold text-primary hover:underline"
                      >
                        {v.invoiceNumber}
                      </button>
                      <div className="text-[11px] text-muted-foreground">
                        {v.customerNameSnapshot} • {v.saleDate}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-foreground">{v.productNameSnapshot}</div>
                      <div className="whitespace-nowrap text-[10.5px] text-muted-foreground tabular-nums">
                        Batal jual: {formatRupiah(v.voidAmount)}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums">
                      {formatQty(v.qtyVoided)} {v.unitSnapshot}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {v.restoredToStock ? (
                        <Badge tone="success" className="whitespace-nowrap">
                          Masih Bisa Dijual
                        </Badge>
                      ) : (
                        <Badge tone="danger" className="whitespace-nowrap">
                          Rusak
                        </Badge>
                      )}
                    </td>
                    {canViewCost ? (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                        {v.restoredToStock ? (
                          <span className="text-muted-foreground">Rp 0</span>
                        ) : v.lossAmount !== null ? (
                          <Badge tone="danger" className="whitespace-nowrap">
                            Rugi {formatRupiah(v.lossAmount)}
                          </Badge>
                        ) : (
                          '—'
                        )}
                      </td>
                    ) : null}
                    <td className="max-w-[220px] px-3 py-2.5 text-[11px] text-muted-foreground">
                      <p className="line-clamp-2">{v.reason}</p>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Detail Nota */}
      <FormDialog
        open={Boolean(detailSaleId)}
        onOpenChange={(open) => {
          if (!open) {
            setDetailSaleId(null);
            setShowDetailReviewQr(false);
            setDetailReviewAlert(null);
          }
        }}
        title={detailQuery.data?.item.sale.invoiceNumber ?? 'Detail Transaksi'}
        description={
          detailQuery.data
            ? `${formatDateTimeId(detailQuery.data.item.sale.createdAt)} · Kasir: ${detailQuery.data.item.sale.createdByName ?? 'Sistem'}`
            : 'Memuat rincian transaksi...'
        }
        widthClassName="max-w-3xl"
      >
        {detailQuery.isLoading ? (
          <p className="py-6 text-center text-xs text-muted-foreground">Memuat rincian nota...</p>
        ) : detailQuery.data ? (
          (() => {
            const detail = detailQuery.data.item;
            const sale = detail.sale;
            const hasVoidOnSale = Number(sale.voidedAmount) > 0;
            const totalVoidLoss = detail.voidItems.reduce(
              (sum, v) => sum + (v.restoredToStock ? 0 : Number(v.lossAmount ?? 0)),
              0,
            );
            const netCost =
              sale.totalCost !== null
                ? sale.status === SALE_STATUS.Void
                  ? 0
                  : Math.max(0, Number(sale.totalCost) - Number(sale.voidedCost ?? 0))
                : null;
            const netAmountNum = Number(sale.netAmount);
            const netProfitNum = sale.netProfit !== null ? Number(sale.netProfit) : null;
            const marginPct =
              netProfitNum !== null && netAmountNum > 0
                ? ((netProfitNum / netAmountNum) * 100).toFixed(1)
                : null;
            const changeAmount = Math.max(0, Number(sale.paidAmount) - Number(sale.totalAmount));

            return (
              <div className="space-y-4">
                {/* Ringkasan Pembeli & Pembayaran (flat hairline, tanpa nested box) */}
                <div className="grid gap-4 border-b border-border pb-4 text-xs sm:grid-cols-2">
                  <div className="space-y-1">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Pembeli
                    </p>
                    <p className="text-sm font-semibold text-foreground">
                      {sale.customerNameSnapshot}
                    </p>
                    {sale.customerPhoneSnapshot || sale.customerAddressSnapshot ? (
                      <div className="space-y-0.5 text-[11px] text-muted-foreground">
                        {sale.customerPhoneSnapshot ? (
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-foreground">
                              {sale.customerPhoneSnapshot}
                            </span>
                            <a
                              href={buildSaleWaUrl(
                                sale.customerPhoneSnapshot,
                                sale.customerNameSnapshot,
                                sale.invoiceNumber,
                              )}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                            >
                              <MessageCircle className="h-3 w-3" />
                              Chat WA
                            </a>
                          </div>
                        ) : null}
                        {sale.customerAddressSnapshot ? (
                          <p>{sale.customerAddressSnapshot}</p>
                        ) : null}
                      </div>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        Kontak &amp; alamat tidak dicatat
                      </p>
                    )}
                    {sale.notes ? (
                      <p className="pt-0.5 text-[11px] text-muted-foreground">
                        Catatan: {sale.notes}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1 sm:text-right">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Pembayaran &amp; Status
                    </p>
                    <div className="flex items-center gap-2 sm:justify-end">
                      <span className="font-medium text-foreground">
                        {sale.paymentMethod === 'CASH' ? 'Tunai' : 'Transfer Bank'}
                      </span>
                      {sale.status === SALE_STATUS.Void ? (
                        <Badge tone="danger">VOID</Badge>
                      ) : sale.status === SALE_STATUS.PartialVoid ? (
                        <Badge tone="warning">Void Sebagian</Badge>
                      ) : (
                        <Badge tone="success">Selesai</Badge>
                      )}
                    </div>
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                      Dibayar {formatRupiah(sale.paidAmount)}
                      {changeAmount > 0 ? ` · Kembali ${formatRupiah(changeAmount)}` : ''}
                    </p>
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                      Tgl Nota: {sale.saleDate}
                    </p>
                  </div>
                </div>

                {/* Tabel Item Terjual */}
                <div className="dms-table-wrapper rounded-lg border border-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-border bg-muted/70 text-[11px] font-medium text-muted-foreground">
                      <tr>
                        <th className="whitespace-nowrap px-3 py-2">Produk</th>
                        <th className="whitespace-nowrap px-3 py-2 text-right">Harga</th>
                        <th className="whitespace-nowrap px-3 py-2 text-right">Qty</th>
                        <th className="whitespace-nowrap px-3 py-2 text-right">Void</th>
                        <th className="whitespace-nowrap px-3 py-2 text-right">Aktif</th>
                        <th className="whitespace-nowrap px-3 py-2 text-right">Subtotal</th>
                        {canViewProfit ? (
                          <>
                            <th className="whitespace-nowrap px-3 py-2 text-right">Modal</th>
                            <th className="whitespace-nowrap px-3 py-2 text-right">Untung</th>
                          </>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {detail.items.map((item) => {
                        const hasVoid = Number(item.voidedQty) > 0;
                        return (
                          <tr key={item.id}>
                            <td className="px-3 py-2">
                              <div className="font-medium text-foreground">
                                {item.productNameSnapshot}
                              </div>
                              {item.batches.length > 0 ? (
                                <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                                  {item.batches.map((b, bIdx) => (
                                    <span key={b.batchCode} className="whitespace-nowrap">
                                      {bIdx > 0 ? ', ' : ''}
                                      {b.batchCode} ({formatQty(b.qty)}
                                      {canViewProfit && b.unitCost !== null
                                        ? ` @ ${formatRupiah(b.unitCost)}`
                                        : ''}
                                      )
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted-foreground">
                              {formatRupiah(item.unitPrice)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                              {formatQty(item.qty)} {item.unitSnapshot}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                              {hasVoid ? (
                                <span className="font-medium text-destructive-fg">
                                  −{formatQty(item.voidedQty)} {item.unitSnapshot}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">
                              {formatQty(item.remainingQty)} {item.unitSnapshot}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                              <div className="font-semibold text-foreground">
                                {formatRupiah(item.netSubtotal)}
                              </div>
                              {hasVoid ? (
                                <div className="text-[10px] text-muted-foreground line-through">
                                  {formatRupiah(item.subtotal)}
                                </div>
                              ) : null}
                            </td>
                            {canViewProfit ? (
                              <>
                                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted-foreground">
                                  {item.netCogs !== null ? formatRupiah(item.netCogs) : '—'}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums text-success-fg">
                                  {item.netProfit !== null ? (
                                    <>
                                      {Number(item.netProfit) >= 0 ? '+' : ''}
                                      {formatRupiah(item.netProfit)}
                                    </>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                              </>
                            ) : null}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Ringkasan Total Bergaya Invoice (Rata Kanan) */}
                <div className="flex justify-end">
                  <div className="w-full max-w-xs space-y-1.5 text-xs tabular-nums">
                    {hasVoidOnSale ? (
                      <>
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span>Subtotal Awal</span>
                          <span>{formatRupiah(sale.totalAmount)}</span>
                        </div>
                        <div className="flex items-center justify-between text-destructive-fg">
                          <span>Potongan Void</span>
                          <span>−{formatRupiah(sale.voidedAmount)}</span>
                        </div>
                      </>
                    ) : null}
                    <div className="flex items-center justify-between border-t border-border pt-1.5 font-semibold text-foreground">
                      <span>Total Penjualan Bersih</span>
                      <span className="text-sm">{formatRupiah(sale.netAmount)}</span>
                    </div>
                    {canViewProfit && netCost !== null && netProfitNum !== null ? (
                      <>
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span>Modal Bersih</span>
                          <span>{formatRupiah(netCost)}</span>
                        </div>
                        <div className="flex items-center justify-between font-semibold text-success-fg">
                          <span>Untung Bersih{marginPct !== null ? ` (${marginPct}%)` : ''}</span>
                          <span>
                            {netProfitNum >= 0 ? '+' : ''}
                            {formatRupiah(netProfitNum)}
                          </span>
                        </div>
                      </>
                    ) : null}
                    {canViewCost && totalVoidLoss > 0 ? (
                      <div className="flex items-center justify-between border-t border-border pt-1.5 font-semibold text-destructive-fg">
                        <span>Kerugian Barang Rusak</span>
                        <span>{formatRupiah(totalVoidLoss)}</span>
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Tautan Ulasan Pembeli Terverifikasi */}
                {sale.status !== SALE_STATUS.Void || detail.reviewToken
                  ? (() => {
                      const rt = detail.reviewToken;
                      const origin = typeof window !== 'undefined' ? window.location.origin : '';
                      const reviewUrl = rt ? `${origin}/ulasan/${rt.token}` : '';
                      const isExpired =
                        rt !== null &&
                        (rt.status === 'EXPIRED' ||
                          (rt.status === 'ACTIVE' &&
                            new Date(rt.expiresAt).getTime() < Date.now()));
                      const allReviewed =
                        rt !== null &&
                        rt.totalReviewableProductsCount > 0 &&
                        rt.reviewedProductsCount >= rt.totalReviewableProductsCount;
                      const effectiveStatus = !rt
                        ? 'MISSING'
                        : rt.status === 'USED' || allReviewed
                          ? 'USED'
                          : rt.status === 'CANCELLED' || sale.status === SALE_STATUS.Void
                            ? 'CANCELLED'
                            : isExpired
                              ? 'EXPIRED'
                              : 'ACTIVE';
                      const isUsable = effectiveStatus === 'ACTIVE';
                      const hasReviewableProducts = rt
                        ? rt.totalReviewableProductsCount > 0 &&
                          rt.reviewedProductsCount < rt.totalReviewableProductsCount
                        : detail.items.some((i) => Number(i.remainingQty) > 0);
                      const canExtend =
                        sale.status !== SALE_STATUS.Void &&
                        effectiveStatus !== 'USED' &&
                        effectiveStatus !== 'CANCELLED' &&
                        hasReviewableProducts;

                      return (
                        <div className="space-y-2 border-t border-border pt-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              <Star className="h-3.5 w-3.5 text-warning-fg" />
                              Tautan Ulasan Pembeli Terverifikasi
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {rt && rt.totalReviewableProductsCount > 0 ? (
                                <Badge tone="neutral">
                                  {String(rt.reviewedProductsCount)} /{' '}
                                  {String(rt.totalReviewableProductsCount)} produk diulas
                                </Badge>
                              ) : null}
                              {effectiveStatus === 'ACTIVE' ? (
                                <Badge tone="success">Aktif</Badge>
                              ) : effectiveStatus === 'USED' ? (
                                <Badge tone="info">Selesai Diulas</Badge>
                              ) : effectiveStatus === 'CANCELLED' ? (
                                <Badge tone="danger">Dibatalkan (Void)</Badge>
                              ) : effectiveStatus === 'EXPIRED' ? (
                                <Badge tone="warning">Kedaluwarsa</Badge>
                              ) : (
                                <Badge tone="neutral">Belum Dibuat</Badge>
                              )}
                            </div>
                          </div>

                          {detailReviewAlert ? (
                            <AlertBanner
                              tone={detailReviewAlert.tone}
                              message={detailReviewAlert.msg}
                              onClose={() => setDetailReviewAlert(null)}
                            />
                          ) : null}

                          {rt ? (
                            <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-mono text-[11px] text-foreground">
                                    /ulasan/{rt.token}
                                  </p>
                                  <p className="text-[10.5px] text-muted-foreground">
                                    {effectiveStatus === 'USED' && rt.submittedAt
                                      ? `Selesai diulas pada ${formatDateTimeId(rt.submittedAt)}`
                                      : `Berlaku hingga ${formatDateTimeId(rt.expiresAt)}`}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      void copyTextToClipboard(reviewUrl).then((ok) => {
                                        if (ok) {
                                          setCopiedReviewToken(rt.token);
                                          window.setTimeout(() => setCopiedReviewToken(null), 2000);
                                        }
                                      });
                                    }}
                                  >
                                    {copiedReviewToken === rt.token ? (
                                      <>
                                        <Check className="h-3.5 w-3.5 text-success-fg" />
                                        Tersalin
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3.5 w-3.5" />
                                        Salin Link
                                      </>
                                    )}
                                  </Button>
                                  {isUsable ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => setShowDetailReviewQr((prev) => !prev)}
                                      title="Tampilkan atau sembunyikan QR Code ulasan"
                                    >
                                      <QrCode className="h-3.5 w-3.5" />
                                      QR
                                    </Button>
                                  ) : null}
                                  {isUsable && sale.customerPhoneSnapshot ? (
                                    <a
                                      href={buildReviewWaUrl(
                                        sale.customerPhoneSnapshot,
                                        sale.customerNameSnapshot,
                                        sale.invoiceNumber,
                                        reviewUrl,
                                        rt.expiresAt,
                                      )}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5" />
                                      Kirim via WA
                                    </a>
                                  ) : null}
                                  <a
                                    href={`/ulasan/${rt.token}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex h-8 items-center gap-1 rounded-md border border-input bg-background px-2 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                    title="Buka halaman ulasan"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                </div>
                              </div>

                              {isUsable && showDetailReviewQr ? (
                                <ReviewQrCard
                                  reviewUrl={reviewUrl}
                                  invoiceNumber={sale.invoiceNumber}
                                  expiresAt={rt.expiresAt}
                                  size={96}
                                  compact
                                />
                              ) : null}

                              {canExtend ? (
                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
                                  <span className="text-[10.5px] text-muted-foreground">
                                    Perpanjang masa berlaku atau terbitkan ulang tautan:
                                  </span>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      disabled={extendReviewTokenMutation.isPending}
                                      onClick={() => {
                                        setDetailReviewAlert(null);
                                        extendReviewTokenMutation.mutate({
                                          saleId: sale.id,
                                          extraDays: 14,
                                        });
                                      }}
                                    >
                                      <CalendarPlus className="h-3.5 w-3.5" />
                                      +14 Hari
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      disabled={extendReviewTokenMutation.isPending}
                                      onClick={() => {
                                        setDetailReviewAlert(null);
                                        extendReviewTokenMutation.mutate({
                                          saleId: sale.id,
                                          extraDays: 30,
                                        });
                                      }}
                                    >
                                      <CalendarPlus className="h-3.5 w-3.5" />
                                      +30 Hari
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      disabled={extendReviewTokenMutation.isPending}
                                      onClick={() => {
                                        setDetailReviewAlert(null);
                                        extendReviewTokenMutation.mutate({
                                          saleId: sale.id,
                                          extraDays: 30,
                                          regenerateToken: true,
                                        });
                                      }}
                                      title="Buat token URL baru (link lama otomatis tidak berlaku)"
                                    >
                                      <RefreshCw className="h-3.5 w-3.5" />
                                      Buat Link Baru
                                    </Button>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          ) : hasReviewableProducts ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
                              <span className="text-muted-foreground">
                                Nota ini belum memiliki tautan ulasan terverifikasi.
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={extendReviewTokenMutation.isPending}
                                onClick={() => {
                                  setDetailReviewAlert(null);
                                  extendReviewTokenMutation.mutate({
                                    saleId: sale.id,
                                    extraDays: 30,
                                  });
                                }}
                              >
                                <CalendarPlus className="h-3.5 w-3.5" />
                                Buat Tautan (30 Hari)
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      );
                    })()
                  : null}

                {/* Benefit Pendampingan Terkait */}
                {detail.mentoringRecords.length > 0 ? (
                  <div className="space-y-1.5 border-t border-border pt-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Pendampingan Terkait
                    </p>
                    <div className="divide-y divide-border rounded-lg border border-border">
                      {detail.mentoringRecords.map((m) => (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-mono text-[11px] font-semibold text-foreground">
                              {m.mentoringNumber}
                            </span>
                            <span className="text-muted-foreground">
                              {' '}
                              · {m.productNameSnapshot} ({m.startDate} s.d. {m.endDate})
                            </span>
                          </div>
                          <span
                            className={`text-[11px] font-medium ${
                              m.status === 'ACTIVE' ? 'text-success-fg' : 'text-destructive-fg'
                            }`}
                          >
                            {m.status === 'ACTIVE' ? 'Berjalan' : 'Dibatalkan'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Riwayat Void pada Nota */}
                {detail.voidItems.length > 0 ? (
                  <div className="space-y-1.5 border-t border-border pt-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold uppercase tracking-wider text-muted-foreground">
                        Riwayat Item Void
                      </span>
                      {sale.voidedByName ? (
                        <span className="text-muted-foreground">Oleh: {sale.voidedByName}</span>
                      ) : null}
                    </div>
                    <div className="dms-table-wrapper rounded-lg border border-border">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="border-b border-border bg-muted/70 text-[11px] font-medium text-muted-foreground">
                          <tr>
                            <th className="whitespace-nowrap px-3 py-2">No. Void</th>
                            <th className="whitespace-nowrap px-3 py-2">Produk</th>
                            <th className="whitespace-nowrap px-3 py-2 text-right">Qty</th>
                            <th className="whitespace-nowrap px-3 py-2">Kondisi</th>
                            {canViewCost ? (
                              <th className="whitespace-nowrap px-3 py-2 text-right">Kerugian</th>
                            ) : null}
                            <th className="whitespace-nowrap px-3 py-2">Alasan</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {detail.voidItems.map((v) => (
                            <tr key={v.id}>
                              <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px]">
                                <div>{v.voidNumber}</div>
                                <div className="text-[10px] text-muted-foreground">
                                  {v.voidDate}
                                </div>
                              </td>
                              <td className="px-3 py-2 font-medium">{v.productNameSnapshot}</td>
                              <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                                {formatQty(v.qtyVoided)} {v.unitSnapshot}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2">
                                {v.restoredToStock ? (
                                  <span className="font-medium text-success-fg">
                                    Layak Jual (Kembali ke Stok)
                                  </span>
                                ) : (
                                  <span className="font-medium text-destructive-fg">
                                    Rusak (Tidak Kembali)
                                  </span>
                                )}
                              </td>
                              {canViewCost ? (
                                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                                  {v.restoredToStock ? (
                                    <span className="text-muted-foreground">Rp 0</span>
                                  ) : (
                                    <span className="font-semibold text-destructive-fg">
                                      {v.lossAmount !== null ? formatRupiah(v.lossAmount) : '—'}
                                    </span>
                                  )}
                                </td>
                              ) : null}
                              <td className="px-3 py-2 text-[11px] text-muted-foreground">
                                {v.reason}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <div>
                    {canVoid && sale.status !== SALE_STATUS.Void ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-destructive-fg"
                        onClick={() => {
                          setDetailSaleId(null);
                          openVoidModal(sale);
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Void Item
                      </Button>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setDetailSaleId(null);
                      setShowDetailReviewQr(false);
                      setDetailReviewAlert(null);
                    }}
                  >
                    Tutup
                  </Button>
                </div>
              </div>
            );
          })()
        ) : null}
      </FormDialog>

      {/* Modal Rekap Untung per Produk */}
      <FormDialog
        open={profitModalOpen}
        onOpenChange={setProfitModalOpen}
        title="Rekap Keuntungan per Produk"
        description={
          report ? `Periode ${report.startDate} s.d. ${report.endDate}` : 'Ringkasan keuntungan'
        }
        widthClassName="max-w-3xl"
      >
        {report ? (
          <div className="dms-table-wrapper rounded-lg border border-border">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-border bg-muted/80 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Produk</th>
                  <th className="px-3 py-2 text-right">Qty Terjual</th>
                  <th className="px-3 py-2 text-right">Total Jual</th>
                  <th className="px-3 py-2 text-right">Total Modal Beli</th>
                  <th className="px-3 py-2 text-right">Keuntungan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.products.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                      Belum ada transaksi selesai pada periode ini.
                    </td>
                  </tr>
                ) : (
                  report.products.map((p) => (
                    <tr key={p.productId}>
                      <td className="px-3 py-2 font-medium text-foreground">{p.productName}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatQty(p.qtySold)} {p.unit}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatRupiah(p.totalRevenue)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                        {formatRupiah(p.totalCost)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-success-fg">
                        +{formatRupiah(p.totalProfit)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : null}
      </FormDialog>

      {/* Modal Void Item Transaksi */}
      <FormDialog
        open={Boolean(voidTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setVoidTarget(null);
            setVoidReason('');
            setVoidDrafts({});
          }
        }}
        title={`Void Item Nota ${voidTarget?.invoiceNumber ?? ''}`}
        description="Tentukan jumlah item yang di-void dan kondisi barangnya (maksimal sesuai total item terjual)."
        widthClassName="max-w-2xl"
      >
        {voidDetailQuery.isLoading ? (
          <p className="text-xs text-muted-foreground">Memuat daftar item transaksi...</p>
        ) : (
          <form onSubmit={handleSubmitVoid} className="space-y-4">
            <div className="space-y-2.5">
              {voidTargetItems.map((item) => {
                const maxQty = Number(item.remainingQty);
                const draft = voidDrafts[item.id] ?? {
                  qty: 0,
                  condition: VOID_ITEM_CONDITION.Good,
                };
                const isBibit = item.productTypeSnapshot === 'BIBIT_SAWIT';
                const qtyInvalid =
                  draft.qty > maxQty + 1e-9 ||
                  (isBibit && draft.qty > 0 && !Number.isInteger(draft.qty));

                return (
                  <div
                    key={item.id}
                    className="space-y-2.5 rounded-lg border border-border bg-muted/25 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-foreground">
                          {item.productNameSnapshot}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Terjual: {formatQty(item.qty)} {item.unitSnapshot}
                          {Number(item.voidedQty) > 0
                            ? ` • Sudah void: ${formatQty(item.voidedQty)}`
                            : ''}{' '}
                          • Maksimal void:{' '}
                          <span className="font-semibold text-foreground">
                            {formatQty(item.remainingQty)} {item.unitSnapshot}
                          </span>
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setVoidDrafts((prev) => ({
                            ...prev,
                            [item.id]: {
                              qty: draft.qty === maxQty ? 0 : maxQty,
                              condition: draft.condition,
                            },
                          }))
                        }
                      >
                        {draft.qty === maxQty ? 'Reset 0' : 'Void Semua Sisa'}
                      </Button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor={`void-qty-${item.id}`}>
                          Jumlah Di-Void ({item.unitSnapshot})
                        </Label>
                        <Input
                          id={`void-qty-${item.id}`}
                          type="number"
                          min={0}
                          max={maxQty}
                          step={isBibit ? 1 : 'any'}
                          value={draft.qty}
                          onChange={(e) => {
                            const nextVal = Number(e.target.value);
                            setVoidDrafts((prev) => ({
                              ...prev,
                              [item.id]: {
                                qty: Number.isFinite(nextVal) ? Math.max(0, nextVal) : 0,
                                condition: draft.condition,
                              },
                            }));
                          }}
                        />
                        {qtyInvalid ? (
                          <p className="text-[10.5px] text-destructive-fg">
                            {draft.qty > maxQty + 1e-9
                              ? `Maksimal ${formatQty(maxQty)} ${item.unitSnapshot}`
                              : 'Bibit Sawit harus bilangan bulat'}
                          </p>
                        ) : null}
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor={`void-cond-${item.id}`}>Kondisi Barang</Label>
                        <Select
                          id={`void-cond-${item.id}`}
                          disabled={draft.qty <= 0}
                          value={draft.condition}
                          onChange={(e) =>
                            setVoidDrafts((prev) => ({
                              ...prev,
                              [item.id]: {
                                qty: draft.qty,
                                condition: e.target.value as VoidItemCondition,
                              },
                            }))
                          }
                        >
                          <option value={VOID_ITEM_CONDITION.Good}>
                            Masih Bisa Dijual (Kembalikan ke Stok)
                          </option>
                          <option value={VOID_ITEM_CONDITION.Damaged}>
                            Rusak (Jangan Kembalikan ke Stok)
                          </option>
                        </Select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="void-reason">Alasan Void / Pembatalan</Label>
              <Input
                id="void-reason"
                required
                minLength={3}
                placeholder="Contoh: Bibit patah saat muat / salah input pesanan..."
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
              />
            </div>

            {selectedVoidLines.length > 0 ? (
              <div className="space-y-1 rounded-lg border border-border bg-muted/40 p-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Item kembali ke stok</span>
                  <span className="font-semibold text-success-fg">
                    {String(totalSelectedRestored)} jenis item
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Item rusak (tidak kembali ke stok)</span>
                  <span className="font-semibold text-destructive-fg">
                    {String(totalSelectedDamaged)} jenis item
                  </span>
                </div>
                {canViewCost && totalEstimatedLoss > 0 ? (
                  <div className="flex justify-between border-t border-border pt-1.5">
                    <span className="font-medium text-foreground">
                      Estimasi Kerugian Modal (Rusak)
                    </span>
                    <Badge tone="danger">Rugi {formatRupiah(totalEstimatedLoss)}</Badge>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button type="button" variant="outline" size="sm" onClick={() => setVoidTarget(null)}>
                Batal
              </Button>
              <Button
                type="submit"
                variant="danger"
                size="sm"
                disabled={
                  selectedVoidLines.length === 0 ||
                  hasInvalidVoidQty ||
                  voidReason.trim().length < 3 ||
                  voidMutation.isPending
                }
              >
                {voidMutation.isPending ? 'Memproses Void...' : 'Simpan & Proses Void'}
              </Button>
            </div>
          </form>
        )}
      </FormDialog>
    </div>
  );
}
