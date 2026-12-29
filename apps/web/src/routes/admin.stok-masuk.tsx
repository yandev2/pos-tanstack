import { PERMISSION, SUPPLIER_TYPE, type AuthUser } from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import {
  AlertBanner,
  Badge,
  Button,
  CurrencyInput,
  DatePicker,
  Input,
  Label,
  Select,
} from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { formatQty, formatRupiah, todayIsoDate } from '@/lib/format';

interface InboundRow {
  readonly id: string;
  readonly inboundNumber: string;
  readonly supplierType: 'INTERNAL' | 'EXTERNAL';
  readonly supplierName: string;
  readonly inboundDate: string;
  readonly totalAmount: string | null;
  readonly itemSummary: string;
  readonly totalQty: string;
  readonly notes: string | null;
}

interface ProductOpt {
  readonly id: string;
  readonly name: string;
  readonly productType: string;
  readonly baseUnit: string;
  readonly lastPurchasePrice: string | null;
  readonly sellingPrice: string;
}

interface InboundDraftItem {
  productId: string;
  qty: number;
  unitCost: number;
  sellingPrice: number;
  ageMonthsAtReceipt: number;
  batchCode: string;
}

export const Route = createFileRoute('/admin/stok-masuk')({
  component: AdminInboundPage,
});

function AdminInboundPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const [supplierType, setSupplierType] = useState<'EXTERNAL' | 'INTERNAL'>('EXTERNAL');
  const [supplierName, setSupplierName] = useState('');
  const [inboundDate, setInboundDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<InboundDraftItem[]>([
    {
      productId: '',
      qty: 10,
      unitCost: 10000,
      sellingPrice: 15000,
      ageMonthsAtReceipt: 12,
      batchCode: '',
    },
  ]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );
  const [formError, setFormError] = useState<string | null>(null);

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),
  });
  const user = meQuery.data?.user;
  const perms = new Set(user?.permissions ?? []);
  const canCreate = user?.role === 'superadmin' || perms.has(PERMISSION.InboundCreate);
  const canViewCost = user?.role === 'superadmin' || perms.has(PERMISSION.ProductsViewCost);

  const inboundListQuery = useQuery({
    queryKey: ['admin-inbound-list', typeFilter, productFilter, startDate, endDate],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (typeFilter) qs.set('supplierType', typeFilter);
      if (productFilter) qs.set('productId', productFilter);
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      const queryStr = qs.toString();
      return apiFetch<{ items: InboundRow[] }>(
        `/api/inventory/inbound${queryStr ? `?${queryStr}` : ''}`,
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

  const productsList = productsQuery.data?.items ?? [];
  const filterProductsList = filterProductsQuery.data?.items ?? productsList;

  const resetModal = () => {
    setFormError(null);
    setSupplierType('EXTERNAL');
    setSupplierName('');
    setInboundDate(todayIsoDate());
    setNotes('');
    setItems([
      {
        productId: '',
        qty: 10,
        unitCost: 10000,
        sellingPrice: 15000,
        ageMonthsAtReceipt: 12,
        batchCode: '',
      },
    ]);
  };

  const inboundMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ item: { inbound: { inboundNumber: string }; batchCount: number } }>(
        '/api/inventory/inbound',
        {
          method: 'POST',
          body: JSON.stringify({
            supplierType,
            supplierName: supplierName.trim(),
            inboundDate,
            notes: notes.trim() || null,
            items: items.map((item) => {
              const prod = productsList.find((p) => p.id === item.productId);
              return {
                productId: item.productId,
                qty: item.qty,
                unitCost: item.unitCost,
                sellingPrice: item.sellingPrice,
                ...(item.batchCode.trim() ? { batchCode: item.batchCode.trim() } : {}),
                ...(prod?.productType === 'BIBIT_SAWIT'
                  ? { ageMonthsAtReceipt: item.ageMonthsAtReceipt }
                  : {}),
              };
            }),
          }),
        },
      ),
    onSuccess: async (res) => {
      setFeedback({
        tone: 'success',
        msg: `Barang masuk ${res.item.inbound.inboundNumber} (${String(res.item.batchCount)} batch) berhasil dicatat.`,
      });
      setCreateOpen(false);
      resetModal();
      await queryClient.invalidateQueries({ queryKey: ['admin-inbound-list'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      await queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: (err) => {
      setFormError(err instanceof ApiClientError ? err.message : 'Gagal menyimpan barang masuk.');
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    inboundMutation.mutate();
  };

  const updateRow = (index: number, patch: Partial<InboundDraftItem>) => {
    setItems((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  };

  const rows = (inboundListQuery.data?.items ?? []).filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.inboundNumber.toLowerCase().includes(q) ||
      r.supplierName.toLowerCase().includes(q) ||
      r.itemSummary.toLowerCase().includes(q)
    );
  });

  const totalDraftCost = items.reduce((sum, i) => sum + i.qty * i.unitCost, 0);
  const totalDraftSell = items.reduce((sum, i) => sum + i.qty * i.sellingPrice, 0);
  const modalFilterCount = [typeFilter, productFilter, startDate, endDate].filter(Boolean).length;
  const activeFilterCount = modalFilterCount + (search.trim() ? 1 : 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Barang Masuk"
        description="Catat barang masuk dari pemasok External maupun Internal dengan mengisi nama pemasok secara langsung."
        actions={
          canCreate ? (
            <Button
              size="sm"
              onClick={() => {
                resetModal();
                setCreateOpen(true);
              }}
            >
              <Plus />
              Catat Barang Masuk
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

      <TableFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari no. dokumen, nama pemasok, atau produk..."
        activeFilterCount={activeFilterCount}
        filterModalCount={modalFilterCount}
        filterModalTitle="Filter Barang Masuk"
        filterModalDescription="Saring riwayat barang masuk berdasarkan tipe pemasok, produk, dan rentang tanggal."
        resultSummary={`${String(rows.length)} transaksi`}
        onReset={() => {
          setSearch('');
          setTypeFilter('');
          setProductFilter('');
          setStartDate('');
          setEndDate('');
        }}
        onResetModalFilters={() => {
          setTypeFilter('');
          setProductFilter('');
          setStartDate('');
          setEndDate('');
        }}
        filterModalContent={
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="inb-filter-type">Tipe Pemasok</Label>
              <Select
                id="inb-filter-type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="">Semua Tipe Pemasok</option>
                <option value={SUPPLIER_TYPE.External}>External (Pemasok Luar)</option>
                <option value={SUPPLIER_TYPE.Internal}>Internal (Unit / Kebun Sendiri)</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inb-filter-product">Produk</Label>
              <Select
                id="inb-filter-product"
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
                <Label htmlFor="inb-filter-start">Dari Tanggal</Label>
                <DatePicker
                  id="inb-filter-start"
                  value={startDate}
                  max={endDate || undefined}
                  onChange={setStartDate}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inb-filter-end">Sampai Tanggal</Label>
                <DatePicker
                  id="inb-filter-end"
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
              <th className="whitespace-nowrap px-3.5 py-2.5">No. Dokumen</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Tanggal</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Tipe</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Nama Pemasok / Sumber</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Produk Masuk</th>
              <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Total Qty</th>
              {canViewCost ? (
                <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Total Harga Beli</th>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {inboundListQuery.isLoading ? (
              <tr>
                <td
                  colSpan={canViewCost ? 7 : 6}
                  className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                >
                  Memuat riwayat barang masuk...
                </td>
              </tr>
            ) : inboundListQuery.isError ? (
              <tr>
                <td
                  colSpan={canViewCost ? 7 : 6}
                  className="px-3.5 py-8 text-center text-xs text-destructive"
                >
                  {inboundListQuery.error instanceof Error
                    ? inboundListQuery.error.message
                    : 'Gagal memuat riwayat barang masuk.'}
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={canViewCost ? 7 : 6}
                  className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                >
                  Belum ada catatan barang masuk.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-muted/40">
                  <td className="px-3.5 py-2.5 font-mono text-[11px] font-semibold text-foreground">
                    {row.inboundNumber}
                  </td>
                  <td className="px-3.5 py-2.5 text-muted-foreground">{row.inboundDate}</td>
                  <td className="px-3.5 py-2.5">
                    <Badge tone={row.supplierType === 'INTERNAL' ? 'success' : 'info'}>
                      {row.supplierType === 'INTERNAL' ? 'Internal' : 'External'}
                    </Badge>
                  </td>
                  <td className="px-3.5 py-2.5 font-medium text-foreground">{row.supplierName}</td>
                  <td className="px-3.5 py-2.5 text-xs text-muted-foreground">{row.itemSummary}</td>
                  <td className="px-3.5 py-2.5 text-right font-medium tabular-nums">
                    {formatQty(row.totalQty)}
                  </td>
                  {canViewCost ? (
                    <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums">
                      {row.totalAmount !== null ? formatRupiah(row.totalAmount) : '—'}
                    </td>
                  ) : null}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <FormDialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setFormError(null);
        }}
        title="Catat Barang Masuk"
        description="Pilih tipe pemasok (External / Internal) dan tulis langsung nama pemasoknya."
        widthClassName="max-w-3xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? (
            <AlertBanner tone="danger" message={formError} onClose={() => setFormError(null)} />
          ) : null}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="inb-sup-type">Tipe Pemasok</Label>
              <Select
                id="inb-sup-type"
                value={supplierType}
                onChange={(e) => setSupplierType(e.target.value as 'EXTERNAL' | 'INTERNAL')}
              >
                <option value={SUPPLIER_TYPE.External}>External (Pemasok Luar)</option>
                <option value={SUPPLIER_TYPE.Internal}>Internal (Kebun / Sendiri)</option>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="inb-sup-name">Nama Pemasok / Sumber</Label>
              <Input
                id="inb-sup-name"
                required
                placeholder={
                  supplierType === 'EXTERNAL'
                    ? 'Tulis nama pemasok, mis. CV Tani Makmur'
                    : 'Tulis sumber internal, mis. Pembibitan Blok A'
                }
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="inb-date">Tanggal Masuk</Label>
              <DatePicker id="inb-date" required value={inboundDate} onChange={setInboundDate} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inb-notes">Catatan (Opsional)</Label>
              <Input
                id="inb-notes"
                placeholder="Mis. kiriman tahap 2..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Daftar Barang Masuk</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    {
                      productId: '',
                      qty: 10,
                      unitCost: 10000,
                      sellingPrice: 15000,
                      ageMonthsAtReceipt: 12,
                      batchCode: '',
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Item
              </Button>
            </div>

            <div className="space-y-2.5">
              {items.map((item, idx) => {
                const selectedProd = productsList.find((p) => p.id === item.productId);
                const rowMargin = item.sellingPrice - item.unitCost;
                return (
                  <div
                    key={idx}
                    className="space-y-2.5 rounded-lg border border-border bg-muted/25 p-3"
                  >
                    <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1.5fr)_96px_minmax(0,1fr)_minmax(0,1fr)_36px]">
                      <div className="space-y-1">
                        <Label>Produk</Label>
                        <Select
                          required
                          value={item.productId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            const prod = productsList.find((p) => p.id === nextId);
                            const nextQty =
                              prod?.productType === 'BIBIT_SAWIT'
                                ? Math.max(1, Math.round(item.qty || 1))
                                : item.qty;
                            updateRow(idx, {
                              productId: nextId,
                              qty: nextQty,
                              unitCost:
                                prod?.lastPurchasePrice != null &&
                                Number(prod.lastPurchasePrice) > 0
                                  ? Number(prod.lastPurchasePrice)
                                  : item.unitCost,
                              sellingPrice:
                                prod?.sellingPrice != null && Number(prod.sellingPrice) > 0
                                  ? Number(prod.sellingPrice)
                                  : item.sellingPrice,
                            });
                          }}
                        >
                          <option value="">-- Pilih Produk --</option>
                          {productsList.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.baseUnit})
                            </option>
                          ))}
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label>Qty</Label>
                        <Input
                          type="number"
                          min={selectedProd?.productType === 'BIBIT_SAWIT' ? 1 : 0.001}
                          step={selectedProd?.productType === 'BIBIT_SAWIT' ? 1 : 'any'}
                          required
                          value={item.qty === 0 ? '' : item.qty}
                          onChange={(e) => {
                            const raw = e.target.value;
                            updateRow(idx, { qty: raw === '' ? 0 : Number(raw) });
                          }}
                          className="text-right tabular-nums"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label>Harga Beli</Label>
                        <CurrencyInput
                          required
                          allowZeroDisplay={false}
                          value={item.unitCost}
                          onValueChange={(val) => updateRow(idx, { unitCost: val })}
                        />
                      </div>

                      <div className="space-y-1">
                        <Label>Harga Jual</Label>
                        <CurrencyInput
                          required
                          allowZeroDisplay={false}
                          value={item.sellingPrice}
                          onValueChange={(val) => updateRow(idx, { sellingPrice: val })}
                        />
                      </div>

                      <div className="flex items-end justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={items.length === 1}
                          onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-destructive-fg"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-3">
                      {selectedProd?.productType === 'BIBIT_SAWIT' ? (
                        <div className="space-y-1">
                          <Label>Umur Bibit Saat Masuk (Bln)</Label>
                          <Input
                            type="number"
                            min={0}
                            max={60}
                            value={item.ageMonthsAtReceipt}
                            onChange={(e) =>
                              updateRow(idx, { ageMonthsAtReceipt: Number(e.target.value) })
                            }
                          />
                        </div>
                      ) : null}

                      <div
                        className={`space-y-1 ${
                          selectedProd?.productType === 'BIBIT_SAWIT' ? '' : 'sm:col-span-2'
                        }`}
                      >
                        <Label>Kode Batch (Opsional)</Label>
                        <Input
                          placeholder="Auto jika kosong"
                          maxLength={64}
                          value={item.batchCode}
                          onChange={(e) => updateRow(idx, { batchCode: e.target.value })}
                        />
                      </div>

                      <div className="flex items-end">
                        <div className="flex h-9 w-full items-center justify-between rounded-md border border-border bg-background/60 px-2.5 text-[11px]">
                          <span className="text-muted-foreground">Untung / Unit</span>
                          <Badge tone={rowMargin >= 0 ? 'success' : 'danger'}>
                            {rowMargin >= 0 ? '+' : ''}
                            {formatRupiah(rowMargin)}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Total Harga Beli Masuk</span>
              <span className="font-bold text-foreground">{formatRupiah(totalDraftCost)}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Estimasi Total Jual</span>
              <span className="font-bold text-primary">{formatRupiah(totalDraftSell)}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={inboundMutation.isPending}>
              {inboundMutation.isPending ? 'Menyimpan...' : 'Simpan Barang Masuk'}
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}
