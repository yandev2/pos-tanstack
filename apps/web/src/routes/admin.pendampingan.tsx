import { MENTORING_STATUS, PERMISSION, type AuthUser, type MentoringBucket } from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { CheckCircle2, Clock3, MessageCircle, Pencil, XCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs, type SegmentedTabItem } from '@/components/shared/segmented-tabs';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { AlertBanner, Badge, Button, Input, Label, Select, StatCard } from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { formatQty } from '@/lib/format';

interface MentoringRow {
  readonly id: string;
  readonly mentoringNumber: string;
  readonly saleId: string;
  readonly invoiceNumber: string;
  readonly productId: string;
  readonly productNameSnapshot: string;
  readonly unitSnapshot: string;
  readonly qtyPurchased: string;
  readonly minQtySnapshot: string;
  readonly durationMonthsSnapshot: number;
  readonly customerName: string;
  readonly customerPhone: string | null;
  readonly customerAddress: string | null;
  readonly startDate: string;
  readonly endDate: string;
  readonly storedStatus: string;
  readonly effectiveStatus: 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
  readonly isRunning: boolean;
  readonly remainingDays: number | null;
  readonly notes: string | null;
}

interface MentoringListResponse {
  readonly items: readonly MentoringRow[];
  readonly summary: {
    readonly activeCount: number;
    readonly inactiveCount: number;
    readonly expiringSoonCount: number;
    readonly expiredCount: number;
    readonly cancelledCount: number;
    readonly totalCount: number;
  };
}

interface ProductOpt {
  readonly id: string;
  readonly name: string;
  readonly hasMentoringBenefit: boolean;
}

function buildWaLink(phone: string, customerName: string, productName: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const normalized = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
      ? digits
      : `62${digits}`;
  const text = encodeURIComponent(
    `Halo ${customerName}, kami dari tim Pendampingan Ahli ingin menindaklanjuti perkembangan penggunaan ${productName}.`,
  );
  return `https://wa.me/${normalized}?text=${text}`;
}

export const Route = createFileRoute('/admin/pendampingan')({
  component: AdminPendampinganPage,
});

function AdminPendampinganPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<MentoringBucket>('active');
  const [search, setSearch] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [inactiveReasonFilter, setInactiveReasonFilter] = useState<'' | 'EXPIRED' | 'CANCELLED'>(
    '',
  );

  const [editingRow, setEditingRow] = useState<MentoringRow | null>(null);
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [cancelTarget, setCancelTarget] = useState<MentoringRow | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),
  });
  const user = meQuery.data?.user;
  const perms = new Set(user?.permissions ?? []);
  const canManage = user?.role === 'superadmin' || perms.has(PERMISSION.MentoringManage);

  const productsQuery = useQuery({
    queryKey: ['admin-products-mentoring-opts'],
    queryFn: () => apiFetch<{ items: ProductOpt[] }>('/api/products'),
  });

  const mentoringQuery = useQuery({
    queryKey: ['admin-mentoring', activeTab, search, productFilter, inactiveReasonFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set('bucket', activeTab);
      if (search.trim()) qs.set('search', search.trim());
      if (productFilter) qs.set('productId', productFilter);
      if (activeTab === 'inactive' && inactiveReasonFilter) {
        qs.set('inactiveReason', inactiveReasonFilter);
      }
      return apiFetch<MentoringListResponse>(`/api/mentoring?${qs.toString()}`);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      customerPhone?: string | null;
      customerAddress?: string | null;
      notes?: string | null;
      status?: 'ACTIVE' | 'CANCELLED';
    }) =>
      apiFetch(`/api/mentoring/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          customerPhone: payload.customerPhone,
          customerAddress: payload.customerAddress,
          notes: payload.notes,
          status: payload.status,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ tone: 'success', msg: 'Data pendampingan berhasil diperbarui.' });
      setEditingRow(null);
      setCancelTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-mentoring'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal memperbarui data pendampingan.',
      });
    },
  });

  const openEditModal = (row: MentoringRow) => {
    setEditingRow(row);
    setCustomerPhone(row.customerPhone ?? '');
    setCustomerAddress(row.customerAddress ?? '');
    setNotes(row.notes ?? '');
  };

  const handleSaveEdit = (e: FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    updateMutation.mutate({
      id: editingRow.id,
      customerPhone: customerPhone.trim() || null,
      customerAddress: customerAddress.trim() || null,
      notes: notes.trim() || null,
    });
  };

  const rows = mentoringQuery.data?.items ?? [];
  const summary = mentoringQuery.data?.summary ?? {
    activeCount: 0,
    inactiveCount: 0,
    expiringSoonCount: 0,
    expiredCount: 0,
    cancelledCount: 0,
    totalCount: 0,
  };

  const tabItems: readonly SegmentedTabItem<MentoringBucket>[] = [
    {
      id: 'active',
      label: 'Berjalan',
      icon: CheckCircle2,
      badge: summary.activeCount,
    },
    {
      id: 'inactive',
      label: 'Sudah Tidak Berjalan',
      icon: XCircle,
      badge: summary.inactiveCount,
    },
  ];

  const modalFilterCount =
    (productFilter ? 1 : 0) + (activeTab === 'inactive' && inactiveReasonFilter ? 1 : 0);
  const activeFilterCount = modalFilterCount + (search.trim() ? 1 : 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Data Pendampingan"
        description="Pantau benefit pendampingan pelanggan yang sedang berjalan maupun yang sudah berakhir."
      />

      {feedback ? (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.msg}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Pendampingan Berjalan"
          value={`${String(summary.activeCount)} Pelanggan`}
          hint="Masa pendampingan masih aktif hari ini"
          accent="emerald"
        />
        <StatCard
          label="Segera Berakhir (≤ 30 Hr)"
          value={`${String(summary.expiringSoonCount)} Pelanggan`}
          hint="Prioritas follow-up sebelum masa habis"
          accent="amber"
        />
        <StatCard
          label="Sudah Tidak Berjalan"
          value={`${String(summary.inactiveCount)} Pelanggan`}
          hint={`${String(summary.expiredCount)} habis masa • ${String(summary.cancelledCount)} dibatalkan`}
          accent="slate"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          items={tabItems}
          value={activeTab}
          onChange={(tab) => {
            setActiveTab(tab);
            if (tab !== 'inactive') {
              setInactiveReasonFilter('');
            }
          }}
          ariaLabel="Status pendampingan"
        />
      </div>

      <TableFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari no. pendampingan, nota, pembeli, WA, atau produk..."
        activeFilterCount={activeFilterCount}
        filterModalCount={modalFilterCount}
        filterModalTitle="Filter Data Pendampingan"
        filterModalDescription="Saring daftar berdasarkan produk atau alasan tidak berjalan."
        resultSummary={`${String(rows.length)} data`}
        onReset={() => {
          setSearch('');
          setProductFilter('');
          setInactiveReasonFilter('');
        }}
        onResetModalFilters={() => {
          setProductFilter('');
          setInactiveReasonFilter('');
        }}
        filterModalContent={
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Produk</Label>
              <Select value={productFilter} onChange={(e) => setProductFilter(e.target.value)}>
                <option value="">Semua Produk</option>
                {(productsQuery.data?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            {activeTab === 'inactive' ? (
              <div className="space-y-1.5">
                <Label>Status Berakhir</Label>
                <Select
                  value={inactiveReasonFilter}
                  onChange={(e) =>
                    setInactiveReasonFilter(e.target.value as '' | 'EXPIRED' | 'CANCELLED')
                  }
                >
                  <option value="">Semua (Berakhir &amp; Dibatalkan)</option>
                  <option value="EXPIRED">Masa Pendampingan Habis</option>
                  <option value="CANCELLED">Dibatalkan / Nota Void</option>
                </Select>
              </div>
            ) : null}
          </div>
        }
      />

      <div className="dms-table-wrapper rounded-lg border border-border bg-card shadow-xs">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="whitespace-nowrap px-3.5 py-2.5">No. Pendampingan</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Pembeli &amp; Kontak</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Produk &amp; Qty Beli</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Periode</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Status</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Catatan</th>
              <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {mentoringQuery.isLoading ? (
              <tr>
                <td colSpan={7} className="px-3.5 py-8 text-center text-xs text-muted-foreground">
                  Memuat data pendampingan...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3.5 py-8 text-center text-xs text-muted-foreground">
                  {activeTab === 'active'
                    ? 'Belum ada pendampingan yang sedang berjalan.'
                    : 'Belum ada data pendampingan yang sudah tidak berjalan.'}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-muted/40">
                  <td className="px-3.5 py-2.5">
                    <div className="font-mono text-[11px] font-semibold text-foreground">
                      {row.mentoringNumber}
                    </div>
                    <div className="font-mono text-[10.5px] text-muted-foreground">
                      Nota: {row.invoiceNumber}
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="font-medium text-foreground">{row.customerName}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {row.customerPhone ? `WA: ${row.customerPhone}` : 'WA belum diisi'}
                    </div>
                    {row.customerAddress ? (
                      <div className="max-w-[200px] truncate text-[10.5px] text-muted-foreground">
                        {row.customerAddress}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="font-medium text-foreground">{row.productNameSnapshot}</div>
                    <div className="text-[11px] text-muted-foreground">
                      Beli {formatQty(row.qtyPurchased)} {row.unitSnapshot} (min{' '}
                      {formatQty(row.minQtySnapshot)})
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 whitespace-nowrap">
                    <div className="font-medium text-foreground">
                      {row.startDate} s.d. {row.endDate}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Durasi {String(row.durationMonthsSnapshot)} bulan
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 whitespace-nowrap">
                    {row.effectiveStatus === MENTORING_STATUS.Active ? (
                      <div className="space-y-1">
                        <Badge tone="success">Berjalan</Badge>
                        <div className="flex items-center gap-1 text-[10.5px] font-medium text-muted-foreground">
                          <Clock3 className="h-3 w-3" />
                          Sisa {String(row.remainingDays ?? 0)} hari
                        </div>
                      </div>
                    ) : row.effectiveStatus === MENTORING_STATUS.Cancelled ? (
                      <Badge tone="danger">Dibatalkan</Badge>
                    ) : (
                      <Badge tone="neutral">Masa Berakhir</Badge>
                    )}
                  </td>
                  <td className="max-w-[220px] px-3.5 py-2.5 text-[11px] text-muted-foreground">
                    <p className="line-clamp-2">{row.notes ?? '—'}</p>
                  </td>
                  <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {row.customerPhone ? (
                        <a
                          href={buildWaLink(
                            row.customerPhone,
                            row.customerName,
                            row.productNameSnapshot,
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 text-[11px] font-medium text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WA
                        </a>
                      ) : null}
                      {canManage ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEditModal(row)}
                          title="Kelola Kontak & Catatan"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Kelola
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Kelola Catatan & Kontak Pendampingan */}
      <FormDialog
        open={Boolean(editingRow)}
        onOpenChange={(open) => {
          if (!open) setEditingRow(null);
        }}
        title={
          editingRow ? `Kelola Pendampingan ${editingRow.mentoringNumber}` : 'Kelola Pendampingan'
        }
        description={
          editingRow
            ? `${editingRow.customerName} • ${editingRow.productNameSnapshot} (${editingRow.startDate} s.d. ${editingRow.endDate})`
            : undefined
        }
        widthClassName="max-w-lg"
      >
        {editingRow ? (
          <form onSubmit={handleSaveEdit} className="space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="mentoring-wa">No. WhatsApp Pembeli</Label>
                <Input
                  id="mentoring-wa"
                  placeholder="0812xxxxxxxx"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mentoring-addr">Alamat / Lokasi Kebun</Label>
                <Input
                  id="mentoring-addr"
                  placeholder="Desa / Kecamatan"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mentoring-notes">Catatan Pendampingan / Kunjungan</Label>
              <textarea
                id="mentoring-notes"
                rows={3}
                placeholder="Catat hasil survei kebun, jadwal pupuk berikutnya, atau kendala..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground shadow-2xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <div>
                {editingRow.isRunning ? (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => setCancelTarget(editingRow)}
                  >
                    Hentikan Pendampingan
                  </Button>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingRow(null)}
                >
                  Tutup
                </Button>
                <Button type="submit" size="sm" disabled={updateMutation.isPending}>
                  {updateMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
                </Button>
              </div>
            </div>
          </form>
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open) setCancelTarget(null);
        }}
        title="Hentikan Pendampingan?"
        description={
          cancelTarget
            ? `Pendampingan ${cancelTarget.mentoringNumber} untuk ${cancelTarget.customerName} akan dipindahkan ke tab Sudah Tidak Berjalan (Dibatalkan).`
            : ''
        }
        confirmLabel="Ya, Hentikan"
        destructive
        isLoading={updateMutation.isPending}
        onConfirm={() => {
          if (!cancelTarget) return;
          updateMutation.mutate({
            id: cancelTarget.id,
            status: MENTORING_STATUS.Cancelled,
            notes: notes.trim() || cancelTarget.notes || 'Dihentikan manual oleh petugas',
          });
        }}
      />
    </div>
  );
}
