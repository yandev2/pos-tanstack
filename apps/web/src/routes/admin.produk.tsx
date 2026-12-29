import { PERMISSION, type AuthUser } from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Eye, FileText, Image as ImageIcon, Package, Pencil, Plus } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import {
  AlertBanner,
  Badge,
  Button,
  ImageUploader,
  Input,
  Label,
  RichTextEditor,
  Select,
  Switch,
  cleanupTempMediaUrl,
} from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { formatQty, formatRupiah } from '@/lib/format';

interface ProductRow {
  readonly id: string;
  readonly sku: string;
  readonly slug: string;
  readonly name: string;
  readonly productType: 'BIBIT_SAWIT' | 'PUPUK';
  readonly baseUnit: string;
  readonly maxAgeMonths: number | null;
  readonly stockQty: string;
  readonly minStock: string;
  readonly lastPurchasePrice: string | null;
  readonly sellingPrice: string;
  readonly unitProfit: string | null;
  readonly activeBatchCount: number;
  readonly minPurchasePrice: string | null;
  readonly maxPurchasePrice: string | null;
  readonly minSellingPrice: string;
  readonly maxSellingPrice: string;
  readonly badgeLabel: string | null;
  readonly shortDescription: string | null;
  readonly descriptionHtml: string | null;
  readonly specificationsHtml: string | null;
  readonly careInstructionsHtml: string | null;
  readonly highlights: readonly string[];
  readonly videoUrl: string | null;
  readonly imageUrl: string | null;
  readonly secondaryImageUrl: string | null;
  readonly showOnWeb: boolean;
  readonly isFeatured: boolean;
  readonly hasMentoringBenefit: boolean;
  readonly mentoringDurationMonths: number;
  readonly mentoringMinQty: string;
  readonly isActive: boolean;
}

type ProductFormTab = 'basic' | 'content' | 'media';

interface ProductDetailResponse {
  readonly item: ProductRow & {
    readonly shortDescription: string | null;
    readonly batches: readonly {
      readonly id: string;
      readonly batchCode: string;
      readonly sourceType: string;
      readonly supplierName: string | null;
      readonly receivedAt: string;
      readonly plantedAt: string | null;
      readonly initialQty: string;
      readonly remainingQty: string;
      readonly unitCost: string | null;
      readonly sellingPrice: string;
      readonly unitProfit: string | null;
      readonly currentAgeMonths: number | null;
      readonly ageStatus: string;
    }[];
  };
}

interface MovementRow {
  readonly id: string;
  readonly movementType: string;
  readonly qtyDelta: string;
  readonly balanceAfter: string;
  readonly notes: string | null;
  readonly createdAt: string;
}

interface ProductVoidItemRow {
  readonly id: string;
  readonly voidNumber: string;
  readonly voidDate: string;
  readonly reason: string;
  readonly invoiceNumber: string;
  readonly saleDate: string;
  readonly customerNameSnapshot: string;
  readonly unitSnapshot: string;
  readonly qtyVoided: string;
  readonly condition: string;
  readonly restoredToStock: boolean;
  readonly voidAmount: string;
  readonly lossAmount: string | null;
}

interface ProductVoidListResponse {
  readonly items: readonly ProductVoidItemRow[];
  readonly summary: {
    readonly totalVoidItems: number;
    readonly totalQtyVoided: string;
    readonly totalDamagedQty: string;
    readonly totalLossAmount: string | null;
  };
}

export const Route = createFileRoute('/admin/produk')({
  component: AdminProductsPage,
});

function AdminProductsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [formTab, setFormTab] = useState<ProductFormTab>('basic');
  const [modalError, setModalError] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<ProductRow | null>(null);
  const [detailProductId, setDetailProductId] = useState<string | null>(null);

  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [productType, setProductType] = useState<'BIBIT_SAWIT' | 'PUPUK'>('PUPUK');
  const [baseUnit, setBaseUnit] = useState('Sak');
  const [maxAgeMonths, setMaxAgeMonths] = useState(18);
  const [minStock, setMinStock] = useState(10);
  const [showOnWeb, setShowOnWeb] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [badgeLabel, setBadgeLabel] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [descriptionHtml, setDescriptionHtml] = useState('');
  const [specificationsHtml, setSpecificationsHtml] = useState('');
  const [careInstructionsHtml, setCareInstructionsHtml] = useState('');
  const [highlights, setHighlights] = useState<string[]>(['', '', '']);
  const [videoUrl, setVideoUrl] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [secondaryImageUrl, setSecondaryImageUrl] = useState<string | null>(null);
  const [hasMentoringBenefit, setHasMentoringBenefit] = useState(false);
  const [mentoringDurationMonths, setMentoringDurationMonths] = useState(12);
  const [mentoringMinQty, setMentoringMinQty] = useState(100);
  const tempMediaUrlsRef = useRef<Set<string>>(new Set());
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  const discardUncommittedMedia = () => {
    for (const url of tempMediaUrlsRef.current) {
      void cleanupTempMediaUrl('/api/products/media', url);
    }
    tempMediaUrlsRef.current.clear();
  };

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),
  });

  const user = meQuery.data?.user;
  const perms = new Set(user?.permissions ?? []);
  const canViewCost = user?.role === 'superadmin' || perms.has(PERMISSION.ProductsViewCost);
  const canManage = user?.role === 'superadmin' || perms.has(PERMISSION.ProductsManage);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-products', search, typeFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (typeFilter) qs.set('productType', typeFilter);
      return apiFetch<{ items: ProductRow[] }>(`/api/products?${qs.toString()}`);
    },
  });

  const detailQuery = useQuery({
    queryKey: ['admin-product-detail', detailProductId],
    enabled: Boolean(detailProductId),
    queryFn: () => apiFetch<ProductDetailResponse>(`/api/products/${detailProductId ?? ''}`),
  });

  const movementsQuery = useQuery({
    queryKey: ['admin-product-movements', detailProductId],
    enabled: Boolean(detailProductId),
    queryFn: () =>
      apiFetch<{ items: MovementRow[] }>(
        `/api/products/${detailProductId ?? ''}/movements?limit=30`,
      ),
  });

  const productVoidsQuery = useQuery({
    queryKey: ['admin-product-voids', detailProductId],
    enabled: Boolean(detailProductId),
    queryFn: () =>
      apiFetch<ProductVoidListResponse>(`/api/products/${detailProductId ?? ''}/voids?limit=30`),
  });

  const openCreateModal = () => {
    tempMediaUrlsRef.current.clear();
    setModalError(null);
    setFormTab('basic');
    setEditingProduct(null);
    setSku('');
    setName('');
    setProductType('PUPUK');
    setBaseUnit('Sak');
    setMaxAgeMonths(18);
    setMinStock(10);
    setShowOnWeb(true);
    setIsFeatured(true);
    setBadgeLabel('');
    setShortDescription('');
    setDescriptionHtml('');
    setSpecificationsHtml('');
    setCareInstructionsHtml('');
    setHighlights(['', '', '']);
    setVideoUrl('');
    setImageUrl(null);
    setSecondaryImageUrl(null);
    setHasMentoringBenefit(false);
    setMentoringDurationMonths(12);
    setMentoringMinQty(100);
    setFormOpen(true);
  };

  const openEditModal = (prod: ProductRow) => {
    tempMediaUrlsRef.current.clear();
    setModalError(null);
    setFormTab('basic');
    setEditingProduct(prod);
    setSku(prod.sku);
    setName(prod.name);
    setProductType(prod.productType);
    setBaseUnit(prod.baseUnit);
    setMaxAgeMonths(prod.maxAgeMonths ?? 18);
    setMinStock(Number(prod.minStock));
    setShowOnWeb(prod.showOnWeb);
    setIsFeatured(prod.isFeatured);
    setBadgeLabel(prod.badgeLabel ?? '');
    setShortDescription(prod.shortDescription ?? '');
    setDescriptionHtml(prod.descriptionHtml ?? '');
    setSpecificationsHtml(prod.specificationsHtml ?? '');
    setCareInstructionsHtml(prod.careInstructionsHtml ?? '');
    setHighlights([prod.highlights[0] ?? '', prod.highlights[1] ?? '', prod.highlights[2] ?? '']);
    setVideoUrl(prod.videoUrl ?? '');
    setImageUrl(prod.imageUrl ?? null);
    setSecondaryImageUrl(prod.secondaryImageUrl ?? null);
    setHasMentoringBenefit(prod.hasMentoringBenefit);
    setMentoringDurationMonths(
      prod.mentoringDurationMonths > 0 ? prod.mentoringDurationMonths : 12,
    );
    setMentoringMinQty(Number(prod.mentoringMinQty) > 0 ? Number(prod.mentoringMinQty) : 100);
    setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const cleanedHighlights = highlights.map((h) => h.trim()).filter((h) => h.length > 0);
      const richPayload = {
        badgeLabel: badgeLabel.trim() || null,
        shortDescription: shortDescription.trim() || null,
        descriptionHtml: descriptionHtml.trim() || null,
        specificationsHtml: specificationsHtml.trim() || null,
        careInstructionsHtml: careInstructionsHtml.trim() || null,
        highlights: cleanedHighlights,
        videoUrl: videoUrl.trim() || null,
        imageUrl,
        secondaryImageUrl,
        showOnWeb,
        isFeatured,
        hasMentoringBenefit,
        mentoringDurationMonths: hasMentoringBenefit ? mentoringDurationMonths : 0,
        mentoringMinQty: hasMentoringBenefit ? mentoringMinQty : 1,
      };

      if (editingProduct) {
        return apiFetch(`/api/products/${editingProduct.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: name.trim(),
            baseUnit: baseUnit.trim(),
            maxAgeMonths: productType === 'BIBIT_SAWIT' ? maxAgeMonths : null,
            minStock,
            ...richPayload,
          }),
        });
      }

      const slugBase = name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const slug = `${slugBase || 'produk'}-${sku
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')}`;

      return apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          sku: sku.trim().toUpperCase(),
          slug,
          name: name.trim(),
          productType,
          baseUnit: baseUnit.trim(),
          maxAgeMonths: productType === 'BIBIT_SAWIT' ? maxAgeMonths : null,
          initialStock: 0,
          minStock,
          purchasePrice: 0,
          sellingPrice: 0,
          ...richPayload,
        }),
      });
    },
    onSuccess: async () => {
      tempMediaUrlsRef.current.clear();
      setModalError(null);
      setFeedback({
        tone: 'success',
        msg: editingProduct ? 'Produk berhasil diperbarui.' : 'Produk baru berhasil ditambahkan.',
      });
      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-product-detail'] });
      await queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      await queryClient.invalidateQueries({ queryKey: ['public-products'] });
      await queryClient.invalidateQueries({ queryKey: ['public-home'] });
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Gagal menyimpan produk.';
      setModalError(msg);
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!sku.trim() || !name.trim() || !baseUnit.trim()) {
      setFormTab('basic');
      setModalError('SKU, Nama Produk, dan Satuan wajib diisi pada tab Informasi Utama.');
      return;
    }
    saveMutation.mutate();
  };

  const modalFilterCount = typeFilter ? 1 : 0;
  const activeFilterCount = modalFilterCount + (search.trim() ? 1 : 0);
  const rows = data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Produk, Harga & Batch"
        description="Kelola katalog produk. Harga beli & harga jual dicatat per batch melalui menu Barang Masuk."
        actions={
          canManage ? (
            <Button size="sm" onClick={openCreateModal}>
              <Plus />
              Tambah Produk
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
        searchPlaceholder="Cari nama atau SKU produk..."
        activeFilterCount={activeFilterCount}
        filterModalCount={modalFilterCount}
        filterModalTitle="Filter Produk"
        filterModalDescription="Saring daftar produk berdasarkan kategori."
        resultSummary={`${String(rows.length)} produk`}
        onReset={() => {
          setSearch('');
          setTypeFilter('');
        }}
        onResetModalFilters={() => setTypeFilter('')}
        filterModalContent={
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Tipe Produk</Label>
              <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                <option value="">Semua Tipe Produk</option>
                <option value="BIBIT_SAWIT">Bibit Sawit</option>
                <option value="PUPUK">Pupuk</option>
              </Select>
            </div>
          </div>
        }
      />

      <div className="dms-table-wrapper rounded-lg border border-border bg-card shadow-xs">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="whitespace-nowrap px-3.5 py-2.5">SKU</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Nama Produk</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Tipe</th>
              <th className="whitespace-nowrap px-3.5 py-2.5">Pendampingan</th>
              <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Stok</th>
              {canViewCost ? (
                <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Harga Beli</th>
              ) : null}
              <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Harga Jual</th>
              {canViewCost ? (
                <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Untung / Unit</th>
              ) : null}
              <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <tr>
                <td
                  colSpan={canViewCost ? 9 : 7}
                  className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                >
                  Memuat daftar produk...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={canViewCost ? 9 : 7}
                  className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                >
                  Belum ada produk yang cocok.
                </td>
              </tr>
            ) : (
              rows.map((p) => {
                const isLow = Number(p.stockQty) <= Number(p.minStock);
                const profitNum = p.unitProfit !== null ? Number(p.unitProfit) : null;
                return (
                  <tr key={p.id} className="transition-colors hover:bg-muted/40">
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-muted-foreground">
                      {p.sku}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium text-foreground">{p.name}</div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <Badge tone={p.productType === 'BIBIT_SAWIT' ? 'success' : 'info'}>
                        {p.productType === 'BIBIT_SAWIT' ? 'Bibit Sawit' : 'Pupuk'}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5">
                      {p.hasMentoringBenefit ? (
                        <div>
                          <div className="font-medium text-foreground">
                            {String(p.mentoringDurationMonths)} bulan
                          </div>
                          <div className="text-[10.5px] text-muted-foreground">
                            Min. {formatQty(p.mentoringMinQty)} {p.baseUnit}
                          </div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums">
                      <span className={isLow ? 'text-warning-fg' : 'text-foreground'}>
                        {formatQty(p.stockQty)} {p.baseUnit}
                      </span>
                    </td>
                    {canViewCost ? (
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-muted-foreground">
                        {p.activeBatchCount === 0 && Number(p.lastPurchasePrice ?? 0) === 0 ? (
                          <span className="text-[11px]">Belum ada batch</span>
                        ) : p.lastPurchasePrice !== null ? (
                          formatRupiah(p.lastPurchasePrice)
                        ) : (
                          '—'
                        )}
                      </td>
                    ) : null}
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-semibold tabular-nums text-primary">
                      {p.activeBatchCount === 0 && Number(p.sellingPrice) === 0 ? (
                        <span className="text-[11px] font-normal text-muted-foreground">
                          Belum ada batch
                        </span>
                      ) : (
                        formatRupiah(p.sellingPrice)
                      )}
                    </td>
                    {canViewCost ? (
                      <td className="px-3.5 py-2.5 text-right tabular-nums">
                        {profitNum !== null &&
                        (p.activeBatchCount > 0 || Number(p.sellingPrice) > 0) ? (
                          <Badge tone={profitNum >= 0 ? 'success' : 'danger'}>
                            {profitNum >= 0 ? '+' : ''}
                            {formatRupiah(profitNum)}
                          </Badge>
                        ) : (
                          '—'
                        )}
                      </td>
                    ) : null}
                    <td className="px-3.5 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDetailProductId(p.id)}
                          title="Lihat Batch & Kartu Stok"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Batch
                        </Button>
                        {canManage ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEditModal(p)}
                            title="Edit Produk & Harga"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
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

      {/* Modal Tambah / Edit Produk */}
      <FormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) {
            setModalError(null);
            discardUncommittedMedia();
          }
        }}
        title={editingProduct ? 'Edit Master Produk' : 'Tambah Produk Baru'}
        description="Atur identitas produk, deskripsi lengkap, spesifikasi teknis, panduan perawatan, dan foto galeri etalase."
        widthClassName="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {modalError ? (
            <AlertBanner tone="danger" message={modalError} onClose={() => setModalError(null)} />
          ) : null}

          <SegmentedTabs
            value={formTab}
            onChange={setFormTab}
            ariaLabel="Bagian formulir produk"
            items={[
              { id: 'basic', label: 'Informasi Utama', icon: Package },
              { id: 'content', label: 'Deskripsi & Spesifikasi', icon: FileText },
              { id: 'media', label: 'Foto & Etalase', icon: ImageIcon },
            ]}
          />

          {formTab === 'basic' ? (
            <div className="space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="prod-sku">Kode / SKU</Label>
                  <Input
                    id="prod-sku"
                    required
                    disabled={Boolean(editingProduct)}
                    placeholder="PUPUK-01"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prod-type">Tipe Produk</Label>
                  <Select
                    id="prod-type"
                    disabled={Boolean(editingProduct)}
                    value={productType}
                    onChange={(e) => {
                      const next = e.target.value as 'BIBIT_SAWIT' | 'PUPUK';
                      setProductType(next);
                      setBaseUnit(next === 'BIBIT_SAWIT' ? 'Pokok' : 'Sak');
                    }}
                  >
                    <option value="BIBIT_SAWIT">Bibit Sawit</option>
                    <option value="PUPUK">Pupuk</option>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="prod-name">Nama Produk</Label>
                <Input
                  id="prod-name"
                  required
                  placeholder="Contoh: Pupuk NPK 15-15-15"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-[11px] text-muted-foreground">
                Stok awal, <span className="font-medium text-foreground">Harga Beli</span>, dan{' '}
                <span className="font-medium text-foreground">Harga Jual</span> dicatat per batch
                melalui menu <span className="font-medium text-primary">Barang Masuk</span>.
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="prod-unit">Satuan</Label>
                  <Input
                    id="prod-unit"
                    required
                    value={baseUnit}
                    onChange={(e) => setBaseUnit(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prod-min-stock">Stok Minimum</Label>
                  <Input
                    id="prod-min-stock"
                    type="number"
                    min={0}
                    step={productType === 'BIBIT_SAWIT' ? 1 : 'any'}
                    value={minStock}
                    onChange={(e) => setMinStock(Number(e.target.value))}
                  />
                </div>
                {productType === 'BIBIT_SAWIT' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-max-age">Maks Umur (Bln)</Label>
                    <Input
                      id="prod-max-age"
                      type="number"
                      min={1}
                      value={maxAgeMonths}
                      onChange={(e) => setMaxAgeMonths(Number(e.target.value))}
                    />
                  </div>
                ) : null}
              </div>

              <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <Label htmlFor="prod-mentoring-switch" className="cursor-pointer font-semibold">
                      Benefit Pendampingan Ahli
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Pembeli otomatis mendapat pendampingan jika membeli minimal qty tertentu.
                    </p>
                  </div>
                  <Switch
                    id="prod-mentoring-switch"
                    checked={hasMentoringBenefit}
                    onCheckedChange={(checked) => {
                      setHasMentoringBenefit(checked);
                      if (checked) {
                        if (mentoringDurationMonths <= 0) setMentoringDurationMonths(12);
                        if (mentoringMinQty <= 0) setMentoringMinQty(100);
                      }
                    }}
                  />
                </div>

                {hasMentoringBenefit ? (
                  <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="prod-mentoring-months">Lama Pendampingan (Bulan)</Label>
                      <Input
                        id="prod-mentoring-months"
                        type="number"
                        min={1}
                        max={120}
                        required
                        value={mentoringDurationMonths}
                        onChange={(e) =>
                          setMentoringDurationMonths(Math.max(1, Number(e.target.value)))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="prod-mentoring-minqty">
                        Minimal Pembelian ({baseUnit || 'Unit'})
                      </Label>
                      <Input
                        id="prod-mentoring-minqty"
                        type="number"
                        min={1}
                        step={productType === 'BIBIT_SAWIT' ? 1 : 'any'}
                        required
                        value={mentoringMinQty}
                        onChange={(e) => setMentoringMinQty(Math.max(1, Number(e.target.value)))}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {formTab === 'content' ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="prod-short-desc">
                  Ringkasan Singkat (Katalog &amp; Atas Detail)
                </Label>
                <textarea
                  id="prod-short-desc"
                  rows={2}
                  maxLength={320}
                  placeholder="Ringkasan singkat 1–2 kalimat yang tampil di kartu produk dan atas halaman detail."
                  value={shortDescription}
                  onChange={(e) => setShortDescription(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <div className="space-y-1.5">
                <Label>3 Poin Keunggulan Produk (Highlights)</Label>
                <div className="grid gap-2">
                  {[0, 1, 2].map((idx) => (
                    <Input
                      key={idx}
                      maxLength={140}
                      placeholder={
                        idx === 0
                          ? 'Contoh: Bibit bersertifikat resmi dengan seleksi ketat'
                          : idx === 1
                            ? 'Contoh: Potensi panen TBS tinggi & adaptif lahan gambut'
                            : 'Contoh: Gratis konsultasi budidaya dari tim agronomi'
                      }
                      value={highlights[idx] ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setHighlights((prev) => {
                          const next = [...prev];
                          next[idx] = val;
                          return next;
                        });
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Deskripsi Lengkap Produk</Label>
                <RichTextEditor
                  key={`desc-${editingProduct?.id ?? 'new'}-${String(formOpen)}`}
                  value={descriptionHtml}
                  onChange={setDescriptionHtml}
                  placeholder="Jelaskan profil produk, asal varietas/formula, keunggulan utama, dan manfaat bagi kebun..."
                  ariaLabel="Deskripsi Lengkap Produk"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Spesifikasi Teknis / Kemasan</Label>
                <RichTextEditor
                  key={`spec-${editingProduct?.id ?? 'new'}-${String(formOpen)}`}
                  value={specificationsHtml}
                  onChange={setSpecificationsHtml}
                  placeholder="Tulis spesifikasi teknis: kandungan hara / varietas, ukuran polybag/kemasan, berat bersih, sertifikasi..."
                  ariaLabel="Spesifikasi Teknis Produk"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Panduan Dosis / Cara Perawatan</Label>
                <RichTextEditor
                  key={`care-${editingProduct?.id ?? 'new'}-${String(formOpen)}`}
                  value={careInstructionsHtml}
                  onChange={setCareInstructionsHtml}
                  placeholder="Tulis anjuran penanaman, dosis pemupukan, jadwal penyiraman, atau panduan penyimpanan..."
                  ariaLabel="Panduan Perawatan Produk"
                />
              </div>
            </div>
          ) : null}

          {formTab === 'media' ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <ImageUploader
                  key={`img1-${editingProduct?.id ?? 'new'}-${String(formOpen)}`}
                  label="Foto Utama Produk"
                  helperText="Tampil di kartu katalog dan foto utama halaman detail."
                  uploadEndpoint="/api/products/upload"
                  deleteEndpoint="/api/products/media"
                  uploadButtonLabel="Ganti Foto"
                  emptyStateLabel="Unggah Foto Produk"
                  value={imageUrl}
                  onChange={setImageUrl}
                  onTrackTempUrl={(url) => tempMediaUrlsRef.current.add(url)}
                  onUploadError={(msg) => setModalError(msg)}
                />
                <ImageUploader
                  key={`img2-${editingProduct?.id ?? 'new'}-${String(formOpen)}`}
                  label="Foto Galeri Kedua (Opsional)"
                  helperText="Tampil sebagai thumbnail tambahan di galeri halaman detail."
                  uploadEndpoint="/api/products/upload"
                  deleteEndpoint="/api/products/media"
                  uploadButtonLabel="Ganti Foto"
                  emptyStateLabel="Unggah Foto Produk"
                  value={secondaryImageUrl}
                  onChange={setSecondaryImageUrl}
                  onTrackTempUrl={(url) => tempMediaUrlsRef.current.add(url)}
                  onUploadError={(msg) => setModalError(msg)}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="prod-badge">Label Badge Kartu (Opsional)</Label>
                  <Input
                    id="prod-badge"
                    maxLength={40}
                    placeholder="Contoh: Bibit Unggul / Best Seller"
                    value={badgeLabel}
                    onChange={(e) => setBadgeLabel(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prod-video">URL Video Produk (Opsional)</Label>
                  <Input
                    id="prod-video"
                    type="url"
                    placeholder="https://www.youtube.com/watch?v=..."
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2.5 rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <Label htmlFor="prod-web-switch" className="cursor-pointer font-semibold">
                      Tampilkan di Etalase Web Publik
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Aktifkan agar produk dapat dilihat di katalog publik (/produk).
                    </p>
                  </div>
                  <Switch id="prod-web-switch" checked={showOnWeb} onCheckedChange={setShowOnWeb} />
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border pt-2.5">
                  <div>
                    <Label htmlFor="prod-featured-switch" className="cursor-pointer font-semibold">
                      Produk Unggulan Beranda
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Tampilkan produk ini pada bagian Produk Unggulan di halaman utama.
                    </p>
                  </div>
                  <Switch
                    id="prod-featured-switch"
                    checked={isFeatured}
                    onCheckedChange={setIsFeatured}
                  />
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setFormOpen(false);
                setModalError(null);
                discardUncommittedMedia();
              }}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Menyimpan...' : 'Simpan Produk'}
            </Button>
          </div>
        </form>
      </FormDialog>

      {/* Modal Detail Batch & Kartu Stok */}
      <FormDialog
        open={Boolean(detailProductId)}
        onOpenChange={(open) => {
          if (!open) setDetailProductId(null);
        }}
        title={detailQuery.data?.item.name ?? 'Detail Batch & Kartu Stok'}
        description="Daftar batch stok aktif (FIFO / Umur Bibit) dan riwayat keluar masuk stok."
        widthClassName="max-w-3xl"
      >
        {detailQuery.isLoading ? (
          <p className="text-xs text-muted-foreground">Memuat rincian batch...</p>
        ) : detailQuery.data ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-foreground">Daftar Batch Stok</h3>
              <div className="dms-table-wrapper rounded-lg border border-border">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-border bg-muted/80 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Kode Batch</th>
                      <th className="px-3 py-2">Pemasok</th>
                      <th className="px-3 py-2">Tgl Masuk</th>
                      <th className="px-3 py-2">Umur</th>
                      <th className="px-3 py-2 text-right">Sisa</th>
                      {canViewCost ? <th className="px-3 py-2 text-right">Harga Beli</th> : null}
                      <th className="px-3 py-2 text-right">Harga Jual</th>
                      {canViewCost ? <th className="px-3 py-2 text-right">Untung</th> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {detailQuery.data.item.batches.length === 0 ? (
                      <tr>
                        <td
                          colSpan={canViewCost ? 8 : 6}
                          className="px-3 py-4 text-center text-muted-foreground"
                        >
                          Belum ada batch tercatat.
                        </td>
                      </tr>
                    ) : (
                      detailQuery.data.item.batches.map((b) => {
                        const batchProfit = b.unitProfit !== null ? Number(b.unitProfit) : null;
                        return (
                          <tr key={b.id}>
                            <td className="px-3 py-2 font-mono text-[11px]">{b.batchCode}</td>
                            <td className="px-3 py-2">
                              <Badge tone={b.sourceType === 'INTERNAL' ? 'success' : 'info'}>
                                {b.sourceType}
                              </Badge>{' '}
                              <span className="text-muted-foreground">{b.supplierName ?? '-'}</span>
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">{b.receivedAt}</td>
                            <td className="px-3 py-2">
                              {b.currentAgeMonths !== null
                                ? `${String(b.currentAgeMonths)} bln`
                                : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums">
                              {formatQty(b.remainingQty)}
                            </td>
                            {canViewCost ? (
                              <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                                {b.unitCost !== null ? formatRupiah(b.unitCost) : '—'}
                              </td>
                            ) : null}
                            <td className="px-3 py-2 text-right font-semibold tabular-nums text-primary">
                              {formatRupiah(b.sellingPrice)}
                            </td>
                            {canViewCost ? (
                              <td className="px-3 py-2 text-right tabular-nums">
                                {batchProfit !== null ? (
                                  <Badge tone={batchProfit >= 0 ? 'success' : 'danger'}>
                                    {batchProfit >= 0 ? '+' : ''}
                                    {formatRupiah(batchProfit)}
                                  </Badge>
                                ) : (
                                  '—'
                                )}
                              </td>
                            ) : null}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-foreground">Kartu Stok Terbaru</h3>
              <div className="max-h-52 overflow-y-auto rounded-lg border border-border">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-border bg-muted/80 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Tipe</th>
                      <th className="px-3 py-2 text-right">Perubahan</th>
                      <th className="px-3 py-2 text-right">Saldo Akhir</th>
                      <th className="px-3 py-2">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(movementsQuery.data?.items ?? []).map((m) => (
                      <tr key={m.id}>
                        <td className="px-3 py-1.5 font-mono text-[11px]">{m.movementType}</td>
                        <td
                          className={`px-3 py-1.5 text-right font-semibold tabular-nums ${
                            Number(m.qtyDelta) >= 0 ? 'text-success-fg' : 'text-destructive-fg'
                          }`}
                        >
                          {Number(m.qtyDelta) >= 0 ? '+' : ''}
                          {formatQty(m.qtyDelta)}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {formatQty(m.balanceAfter)}
                        </td>
                        <td className="px-3 py-1.5 text-[11px] text-muted-foreground">
                          {m.notes ?? '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-foreground">
                  Riwayat Void Penjualan Produk Ini
                </h3>
                {canViewCost &&
                productVoidsQuery.data &&
                Number(productVoidsQuery.data.summary.totalLossAmount ?? 0) > 0 ? (
                  <Badge tone="danger">
                    Total Kerugian Void:{' '}
                    {formatRupiah(productVoidsQuery.data.summary.totalLossAmount ?? 0)}
                  </Badge>
                ) : null}
              </div>
              <div className="max-h-52 overflow-y-auto rounded-lg border border-border">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-border bg-muted/80 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">No. Void / Nota</th>
                      <th className="px-3 py-2">Pembeli</th>
                      <th className="px-3 py-2 text-right">Qty Void</th>
                      <th className="px-3 py-2">Kondisi</th>
                      {canViewCost ? <th className="px-3 py-2 text-right">Kerugian</th> : null}
                      <th className="px-3 py-2">Alasan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(productVoidsQuery.data?.items ?? []).length === 0 ? (
                      <tr>
                        <td
                          colSpan={canViewCost ? 6 : 5}
                          className="px-3 py-4 text-center text-muted-foreground"
                        >
                          Belum ada item void untuk produk ini.
                        </td>
                      </tr>
                    ) : (
                      (productVoidsQuery.data?.items ?? []).map((v) => (
                        <tr key={v.id}>
                          <td className="px-3 py-1.5 font-mono text-[10.5px]">
                            <div>{v.voidNumber}</div>
                            <div className="text-muted-foreground">
                              {v.invoiceNumber} • {v.voidDate}
                            </div>
                          </td>
                          <td className="px-3 py-1.5">{v.customerNameSnapshot}</td>
                          <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                            {formatQty(v.qtyVoided)} {v.unitSnapshot}
                          </td>
                          <td className="px-3 py-1.5">
                            {v.restoredToStock ? (
                              <Badge tone="success">Kembali ke Stok</Badge>
                            ) : (
                              <Badge tone="danger">Rusak (Tidak Kembali)</Badge>
                            )}
                          </td>
                          {canViewCost ? (
                            <td className="px-3 py-1.5 text-right tabular-nums">
                              {v.restoredToStock ? (
                                <span className="text-muted-foreground">Rp 0</span>
                              ) : (
                                <span className="font-semibold text-destructive-fg">
                                  {v.lossAmount !== null ? formatRupiah(v.lossAmount) : '—'}
                                </span>
                              )}
                            </td>
                          ) : null}
                          <td className="px-3 py-1.5 text-[11px] text-muted-foreground">
                            {v.reason}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : null}
      </FormDialog>
    </div>
  );
}
