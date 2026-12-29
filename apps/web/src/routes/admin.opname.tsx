import { PERMISSION, STOCK_OPNAME_REASON, type AuthUser } from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Eye, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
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
import { formatQty, formatRupiah, todayIsoDate } from '@/lib/format';

interface OpnameRow {
  readonly id: string;
  readonly opnameNumber: string;
  readonly opnameDate: string;
  readonly productId: string;
  readonly productName: string;
  readonly sku: string;
  readonly unit: string;
  readonly batchCode: string | null;
  readonly reason: string;
  readonly systemQty: string;
  readonly physicalQty: string;
  readonly qtyDelta: string;
  readonly unitCost: string | null;
  readonly totalValue: string | null;
  readonly notes: string | null;
  readonly createdByName: string | null;
  readonly createdAt: string;
}

interface ProductOpt {
  readonly id: string;
  readonly name: string;
  readonly productType: string;
  readonly baseUnit: string;
  readonly stockQty: string;
  readonly lastPurchasePrice: string | null;
}

interface BatchOpt {
  readonly id: string;
  readonly batchCode: string;
  readonly supplierName: string | null;
  readonly remainingQty: string;
  readonly unitCost: string | null;
}

const REASON_LABELS: Record<string, string> = {
  [STOCK_OPNAME_REASON.PhysicalCount]: 'Opname Rutin / Hitung Fisik',
  [STOCK_OPNAME_REASON.SeedlingDead]: 'Bibit Sawit Mati',
  [STOCK_OPNAME_REASON.OverAgeCull]: 'Afkir Bibit Over-Age',
  [STOCK_OPNAME_REASON.FertilizerDamaged]: 'Pupuk Rusak / Sobek / Susut',
  [STOCK_OPNAME_REASON.InternalUse]: 'Pemakaian Internal',
};

export const Route = createFileRoute('/admin/opname')({
  component: AdminOpnamePage,
});

function AdminOpnamePage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [reasonFilter, setReasonFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<OpnameRow | null>(null);

  const [opnameDate, setOpnameDate] = useState(todayIsoDate());
  const [productId, setProductId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [physicalStock, setPhysicalStock] = useState(0);
  const [reason, setReason] = useState<string>(STOCK_OPNAME_REASON.PhysicalCount);
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),
  });
  const user = meQuery.data?.user;
  const perms = new Set(user?.permissions ?? []);
  const canCreate = user?.role === 'superadmin' || perms.has(PERMISSION.OpnameCreate);
  const canViewCost = user?.role === 'superadmin' || perms.has(PERMISSION.ProductsViewCost);

  const opnamesQuery = useQuery({
    queryKey: ['admin-opnames', reasonFilter, productFilter, startDate, endDate],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (reasonFilter) qs.set('reason', reasonFilter);
      if (productFilter) qs.set('productId', productFilter);
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      const queryStr = qs.toString();
      return apiFetch<{ items: OpnameRow[] }>(
        `/api/inventory/opname${queryStr ? `?${queryStr}` : ''}`,
      );
    },
  });

  const productsQuery = useQuery({
    queryKey: ['admin-products-opts'],
    queryFn: () => apiFetch<{ items: ProductOpt[] }>('/api/products?activeOnly=true'),
  });

  const filterProductsQuery = useQuery({
    queryKey: ['admin-products-filter-opts'],
    queryFn: () => apiFetch<{ items: ProductOpt[] }>('/api/products'),
  });

  const filterProductsList = filterProductsQuery.data?.items ?? productsQuery.data?.items ?? [];

  const productDetailQuery = useQuery({
    queryKey: ['opname-product-batches', productId],
    enabled: Boolean(productId),
    queryFn: () =>
      apiFetch<{ item: ProductOpt & { readonly batches: readonly BatchOpt[] } }>(
        `/api/products/${productId}`,
      ),
  });

  const activeBatches = productDetailQuery.data?.item.batches ?? [];
  const selectedProd = productsQuery.data?.items.find((p) => p.id === productId);

  useEffect(() => {
    if (activeBatches.length === 1 && activeBatches[0]) {
      setBatchId(activeBatches[0].id);
      setPhysicalStock(Number(activeBatches[0].remainingQty));
    } else if (activeBatches.length === 0 && selectedProd) {
      setBatchId('');
      setPhysicalStock(Number(selectedProd.stockQty));
    } else {
      setBatchId('');
    }
  }, [productDetailQuery.data, activeBatches.length, selectedProd?.id]);

  const selectedBatch = activeBatches.find((b) => b.id === batchId);
  const systemQtyNumber = selectedBatch
    ? Number(selectedBatch.remainingQty)
    : selectedProd
      ? Number(selectedProd.stockQty)
      : 0;
  const diffQty = physicalStock - systemQtyNumber;
  const effectiveUnitCost =
    selectedBatch?.unitCost != null
      ? Number(selectedBatch.unitCost)
      : Number(selectedProd?.lastPurchasePrice ?? 0);
  const estimatedLoss = diffQty < 0 ? Math.abs(diffQty) * effectiveUnitCost : 0;

  const opnameMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ item: { opnameNumber: string } }>('/api/inventory/opname', {
        method: 'POST',
        body: JSON.stringify({
          opnameDate,
          productId,
          batchId: batchId || null,
          physicalStock,
          reason,
          notes: notes.trim() || null,
        }),
      }),
    onSuccess: async (res) => {
      setFeedback({
        tone: 'success',
        msg: `Opname stok ${res.item.opnameNumber} berhasil disimpan dan stok diperbarui.`,
      });
      setCreateOpen(false);
      setNotes('');
      await queryClient.invalidateQueries({ queryKey: ['admin-opnames'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan opname stok.',
      });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    opnameMutation.mutate();
  };

  const rows = (opnamesQuery.data?.items ?? []).filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.opnameNumber.toLowerCase().includes(q) ||
      r.productName.toLowerCase().includes(q) ||
      (r.batchCode ?? '').toLowerCase().includes(q)
    );
  });

  const totalDamagedQty = rows.reduce((sum, r) => {
    const delta = Number(r.qtyDelta);
    return delta < 0 ? sum + Math.abs(delta) : sum;
  }, 0);

  const totalLossRupiah = rows.reduce((sum, r) => {
    const delta = Number(r.qtyDelta);
    if (delta >= 0 || r.totalValue === null) return sum;
    return sum + Number(r.totalValue);
  }, 0);

  const modalFilterCount = [reasonFilter, productFilter, startDate, endDate].filter(Boolean).length;
  const activeFilterCount = modalFilterCount + (search.trim() ? 1 : 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Opname Stok"
        description="Sesuaikan jumlah stok tercatat di sistem dengan stok fisik nyata serta pantau total kerugian barang rusak/hilang."
        actions={
          canCreate ? (
            <Button
              size="sm"
              onClick={() => {
                setOpnameDate(todayIsoDate());
                setProductId('');
                setBatchId('');
                setPhysicalStock(0);
                setReason(STOCK_OPNAME_REASON.PhysicalCount);
                setNotes('');
                setCreateOpen(true);
              }}
            >
              <Plus />
              Buat Opname Stok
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

      <div className={`grid gap-3 ${canViewCost ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        <StatCard
          label="Total Catatan Opname"
          value={`${String(rows.length)} catatan`}
          hint="Sesuai filter tampilan saat ini"
          accent="sky"
        />
        <StatCard
          label="Total Barang Rusak / Hilang"
          value={`${formatQty(totalDamagedQty)} unit`}
          hint="Akumulasi selisih minus (fisik < sistem)"
          accent="amber"
        />
        {canViewCost ? (
          <StatCard
            label="Total Kerugian Opname"
            value={formatRupiah(totalLossRupiah)}
            hint="Rumus: Harga Beli × Total Barang Rusak/Hilang"
            accent="rose"
          />
        ) : null}
      </div>

      <TableFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari no. opname, nama produk, atau kode batch..."
        activeFilterCount={activeFilterCount}
        filterModalCount={modalFilterCount}
        filterModalTitle="Filter Opname Stok"
        filterModalDescription="Saring riwayat opname berdasarkan alasan, produk, dan rentang tanggal."
        resultSummary={`${String(rows.length)} opname`}
        onReset={() => {
          setSearch('');
          setReasonFilter('');
          setProductFilter('');
          setStartDate('');
          setEndDate('');
        }}
        onResetModalFilters={() => {
          setReasonFilter('');
          setProductFilter('');
          setStartDate('');
          setEndDate('');
        }}
        filterModalContent={
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="opn-filter-reason">Alasan Opname</Label>
              <Select
                id="opn-filter-reason"
                value={reasonFilter}
                onChange={(e) => setReasonFilter(e.target.value)}
              >
                <option value="">Semua Alasan</option>
                {Object.entries(REASON_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="opn-filter-product">Produk</Label>
              <Select
                id="opn-filter-product"
                value={productFilter}
                onChange={(e) => setProductFilter(e.target.value)}
              >
                <option value="">Semua Produk</option>
                {filterProductsList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.baseUnit})
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="opn-filter-start">Dari Tanggal</Label>
                <DatePicker
                  id="opn-filter-start"
                  value={startDate}
                  max={endDate || undefined}
                  onChange={setStartDate}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="opn-filter-end">Sampai Tanggal</Label>
                <DatePicker
                  id="opn-filter-end"
                  align="right"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={setEndDate}
                />
              </div>
            </div>
          </div>
        }
      />

      <div className="dms-table-wrapper rounded-lg border border-border bg-card shadow-xs">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="whitespace-nowrap px-3.5 py-2.5">No. Opname</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Tanggal</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Produk</th>
              <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Selisih</th>
              {canViewCost ? (
                <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Total Kerugian</th>
              ) : null}
              <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {opnamesQuery.isLoading ? (
              <tr>
                <td
                  colSpan={canViewCost ? 6 : 5}
                  className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                >
                  Memuat riwayat opname stok...
                </td>
              </tr>
            ) : opnamesQuery.isError ? (
              <tr>
                <td
                  colSpan={canViewCost ? 6 : 5}
                  className="px-3.5 py-8 text-center text-xs text-destructive"
                >
                  {opnamesQuery.error instanceof Error
                    ? opnamesQuery.error.message
                    : 'Gagal memuat riwayat opname stok.'}
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={canViewCost ? 6 : 5}
                  className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                >
                  Belum ada catatan opname stok.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const deltaNum = Number(r.qtyDelta);
                const isLoss = deltaNum < 0;
                const valueNum = r.totalValue !== null ? Number(r.totalValue) : null;
                return (
                  <tr key={r.id} className="transition-colors hover:bg-muted/40">
                    <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] font-semibold text-foreground">
                      {r.opnameNumber}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-muted-foreground">
                      {r.opnameDate}
                    </td>
                    <td className="max-w-[260px] truncate whitespace-nowrap px-3.5 py-2.5 font-medium text-foreground">
                      {r.productName}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums">
                      <Badge tone={deltaNum >= 0 ? 'success' : 'danger'}>
                        {deltaNum >= 0 ? '+' : ''}
                        {formatQty(deltaNum)} {r.unit}
                      </Badge>
                    </td>
                    {canViewCost ? (
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums">
                        {valueNum === null ? (
                          '—'
                        ) : isLoss ? (
                          <Badge tone="danger">Rugi {formatRupiah(valueNum)}</Badge>
                        ) : (
                          <Badge tone="success">Surplus +{formatRupiah(valueNum)}</Badge>
                        )}
                      </td>
                    ) : null}
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setDetailTarget(r)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Detail
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Buat Opname Stok"
        description="Pilih produk dan masukkan jumlah stok fisik nyata di lapangan."
        widthClassName="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="opn-date">Tanggal Opname</Label>
              <DatePicker id="opn-date" required value={opnameDate} onChange={setOpnameDate} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="opn-reason">Alasan Opname</Label>
              <Select id="opn-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
                {Object.entries(REASON_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="opn-product">Produk</Label>
            <Select
              id="opn-product"
              required
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
            >
              <option value="">-- Pilih Produk --</option>
              {(productsQuery.data?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Total Stok: {formatQty(p.stockQty)} {p.baseUnit})
                </option>
              ))}
            </Select>
          </div>

          {activeBatches.length > 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="opn-batch">Pilih Batch Stok</Label>
              <Select
                id="opn-batch"
                required
                value={batchId}
                onChange={(e) => {
                  const id = e.target.value;
                  setBatchId(id);
                  const b = activeBatches.find((row) => row.id === id);
                  if (b) setPhysicalStock(Number(b.remainingQty));
                }}
              >
                <option value="">-- Pilih Batch --</option>
                {activeBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batchCode} ({b.supplierName ?? 'Batch'}) — Sisa: {formatQty(b.remainingQty)}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Stok Tercatat di Sistem</Label>
              <Input readOnly value={selectedProd ? formatQty(systemQtyNumber) : '-'} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="opn-physical">Stok Fisik Aktual</Label>
              <Input
                id="opn-physical"
                type="number"
                min={0}
                step={selectedProd?.productType === 'BIBIT_SAWIT' ? 1 : 'any'}
                required
                value={physicalStock}
                onChange={(e) => setPhysicalStock(Number(e.target.value))}
              />
            </div>
          </div>

          {selectedProd ? (
            <div className="space-y-1.5 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Selisih Stok (Fisik - Sistem)</span>
                <Badge tone={diffQty === 0 ? 'neutral' : diffQty > 0 ? 'success' : 'danger'}>
                  {diffQty > 0 ? '+' : ''}
                  {formatQty(diffQty)} {selectedProd.baseUnit}
                </Badge>
              </div>
              {canViewCost && diffQty < 0 ? (
                <div className="flex items-center justify-between border-t border-border/70 pt-1.5">
                  <span className="text-muted-foreground">
                    Total Kerugian ({formatQty(Math.abs(diffQty))} ×{' '}
                    {formatRupiah(effectiveUnitCost)})
                  </span>
                  <Badge tone="danger">Rugi {formatRupiah(estimatedLoss)}</Badge>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="opn-notes">Catatan (Opsional)</Label>
            <Input
              id="opn-notes"
              placeholder="Mis. hasil hitung ulang gudang belakang"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={opnameMutation.isPending || !productId || diffQty === 0}
            >
              {opnameMutation.isPending ? 'Menyimpan...' : 'Simpan Opname'}
            </Button>
          </div>
        </form>
      </FormDialog>

      <FormDialog
        open={detailTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDetailTarget(null);
        }}
        title={detailTarget ? `Opname ${detailTarget.opnameNumber}` : 'Detail Opname Stok'}
        description={
          detailTarget
            ? `${new Date(`${detailTarget.opnameDate}T00:00:00`).toLocaleDateString('id-ID', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })} · ${detailTarget.createdByName ?? 'Sistem'}`
            : undefined
        }
        widthClassName="max-w-md"
      >
        {detailTarget
          ? (() => {
              const deltaNum = Number(detailTarget.qtyDelta);
              const isLoss = deltaNum < 0;
              const formattedDelta = `${deltaNum > 0 ? '+' : deltaNum < 0 ? '−' : ''}${formatQty(Math.abs(deltaNum))} ${detailTarget.unit}`;
              return (
                <div className="space-y-4 text-xs">
                  {/* Ringkasan Produk & Dampak Utama */}
                  <div className="flex items-start justify-between gap-4 pt-0.5">
                    <div className="min-w-0 space-y-1">
                      <p className="text-[14px] font-semibold leading-snug text-foreground">
                        {detailTarget.productName}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        SKU{' '}
                        <span className="font-medium text-foreground/75">{detailTarget.sku}</span>
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p
                        className={`text-[15px] font-bold tracking-tight tabular-nums leading-snug ${
                          isLoss ? 'text-destructive-fg' : 'text-success-fg'
                        }`}
                      >
                        {formattedDelta}
                      </p>
                      {canViewCost && detailTarget.totalValue !== null ? (
                        <p
                          className={`mt-0.5 text-[11px] font-medium tabular-nums ${
                            isLoss ? 'text-destructive-fg/85' : 'text-success-fg/85'
                          }`}
                        >
                          {isLoss
                            ? `Rugi ${formatRupiah(detailTarget.totalValue)}`
                            : `Surplus +${formatRupiah(detailTarget.totalValue)}`}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Daftar Rincian Bersih */}
                  <dl className="divide-y divide-border/60 border-y border-border/60">
                    <div className="flex items-center justify-between gap-4 py-2.5">
                      <dt className="text-muted-foreground">Perubahan Stok</dt>
                      <dd className="inline-flex items-center gap-1.5 font-medium tabular-nums text-foreground">
                        <span>
                          {formatQty(detailTarget.systemQty)} {detailTarget.unit}
                        </span>
                        <span aria-hidden="true" className="text-muted-foreground">
                          →
                        </span>
                        <span>
                          {formatQty(detailTarget.physicalQty)} {detailTarget.unit}
                        </span>
                      </dd>
                    </div>

                    {canViewCost ? (
                      <div className="flex items-center justify-between gap-4 py-2.5">
                        <dt className="text-muted-foreground">Harga Beli / Unit</dt>
                        <dd className="font-medium tabular-nums text-foreground">
                          {detailTarget.unitCost !== null
                            ? formatRupiah(detailTarget.unitCost)
                            : '—'}
                        </dd>
                      </div>
                    ) : null}

                    <div className="flex items-center justify-between gap-4 py-2.5">
                      <dt className="text-muted-foreground">Alasan</dt>
                      <dd className="font-medium text-foreground">
                        {REASON_LABELS[detailTarget.reason] ?? detailTarget.reason}
                      </dd>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-2.5">
                      <dt className="text-muted-foreground">Batch</dt>
                      <dd className="font-medium tracking-wide text-foreground">
                        {detailTarget.batchCode ?? '—'}
                      </dd>
                    </div>
                  </dl>

                  {/* Catatan */}
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium text-muted-foreground">Catatan</div>
                    <p className="border-l-2 border-border pl-2.5 leading-relaxed text-foreground/90">
                      {detailTarget.notes ? (
                        detailTarget.notes
                      ) : (
                        <span className="italic text-muted-foreground">
                          Tidak ada catatan tambahan.
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex justify-end border-t border-border/60 pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDetailTarget(null)}
                    >
                      Tutup
                    </Button>
                  </div>
                </div>
              );
            })()
          : null}
      </FormDialog>
    </div>
  );
}
