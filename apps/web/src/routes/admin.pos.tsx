import { DEFAULT_REVIEW_TOKEN_DAYS, PAYMENT_METHOD } from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
  Award,
  Check,
  Copy,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Printer,
  ShoppingCart,
  Sprout,
  Star,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { ReviewQrCard } from '@/components/shared/review-qr-card';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CurrencyInput,
  Input,
  Label,
  Select,
} from '@/components/ui';
import { ApiClientError, apiFetch, resolveApiUrl } from '@/lib/api-client';
import { copyTextToClipboard } from '@/lib/clipboard';
import { formatQty, formatRupiah, todayIsoDate } from '@/lib/format';

interface PosActiveBatch {
  readonly id: string;
  readonly batchCode: string;
  readonly receivedAt: string;
  readonly remainingQty: string;
  readonly sellingPrice: string;
  readonly currentAgeMonths: number | null;
  readonly ageStatus: string;
}

interface PosProduct {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly productType: string;
  readonly baseUnit: string;
  readonly imageUrl: string | null;
  readonly stockQty: string;
  readonly sellingPrice: string;
  readonly activeBatchCount: number;
  readonly minSellingPrice: string;
  readonly maxSellingPrice: string;
  readonly activeBatches: readonly PosActiveBatch[];
  readonly hasMentoringBenefit: boolean;
  readonly mentoringDurationMonths: number;
  readonly mentoringMinQty: string;
}

interface CartRow {
  readonly key: string;
  readonly product: PosProduct;
  readonly qty: number;
  readonly preferredBatchId: string | null;
}

interface CartPriceSlice {
  readonly qty: number;
  readonly unitPrice: number;
  readonly subtotal: number;
}

interface CartRowPricing {
  readonly subtotal: number;
  readonly maxAvailable: number;
  readonly exceedsStock: boolean;
  readonly validationMessage: string | null;
  readonly slices: readonly CartPriceSlice[];
}

function evaluateCartPricings(cart: readonly CartRow[]): Map<string, CartRowPricing> {
  const result = new Map<string, CartRowPricing>();
  const batchPoolByProduct = new Map<
    string,
    { id: string; batchCode: string; remainingQty: number; sellingPrice: number }[]
  >();
  const directStockByProduct = new Map<string, number>();

  for (const row of cart) {
    if (!batchPoolByProduct.has(row.product.id)) {
      batchPoolByProduct.set(
        row.product.id,
        row.product.activeBatches.map((b) => ({
          id: b.id,
          batchCode: b.batchCode,
          remainingQty: Number(b.remainingQty),
          sellingPrice:
            Number(b.sellingPrice) > 0 ? Number(b.sellingPrice) : Number(row.product.sellingPrice),
        })),
      );
      directStockByProduct.set(row.product.id, Number(row.product.stockQty));
    }
  }

  // Simulasikan baris yang mengunci batch tertentu dulu, baru baris FIFO Otomatis (konsisten dgn backend)
  const orderedRows = [
    ...cart.filter((r) => Boolean(r.preferredBatchId)),
    ...cart.filter((r) => !r.preferredBatchId),
  ];

  for (const row of orderedRows) {
    const qty = Number.isFinite(row.qty) ? row.qty : 0;
    const pool = batchPoolByProduct.get(row.product.id) ?? [];

    let qtyFormatError: string | null = null;
    if (qty <= 0) {
      qtyFormatError = 'Kuantitas harus lebih dari 0.';
    } else if (row.product.productType === 'BIBIT_SAWIT' && !Number.isInteger(qty)) {
      qtyFormatError = 'Kuantitas Bibit Sawit harus bilangan bulat.';
    }

    if (row.preferredBatchId) {
      const target = pool.find((b) => b.id === row.preferredBatchId);
      const maxAvailable = target ? Math.max(0, target.remainingQty) : 0;
      const unitPrice = target ? target.sellingPrice : Number(row.product.sellingPrice);
      const subtotal = Math.round(qty * unitPrice * 100) / 100;
      const exceedsStock = !target || qty > maxAvailable + 1e-9;

      if (target && qty > 0) {
        target.remainingQty = Math.max(0, target.remainingQty - Math.min(qty, maxAvailable));
      }

      const stockError = !target
        ? 'Batch yang dipilih sudah tidak aktif/tersedia. Ubah ke FIFO Otomatis.'
        : exceedsStock
          ? `Qty melebihi sisa batch ${target.batchCode} (${formatQty(maxAvailable)} ${row.product.baseUnit}). Pilih FIFO Otomatis atau kurangi qty.`
          : null;

      result.set(row.key, {
        subtotal,
        maxAvailable,
        exceedsStock,
        validationMessage: qtyFormatError ?? stockError,
        slices: [{ qty, unitPrice, subtotal }],
      });
      continue;
    }

    if (pool.length === 0) {
      const maxAvailable = Math.max(0, directStockByProduct.get(row.product.id) ?? 0);
      const unitPrice = Number(row.product.sellingPrice);
      const subtotal = Math.round(qty * unitPrice * 100) / 100;
      const exceedsStock = qty > maxAvailable + 1e-9;
      if (qty > 0) {
        directStockByProduct.set(
          row.product.id,
          Math.max(0, maxAvailable - Math.min(qty, maxAvailable)),
        );
      }
      result.set(row.key, {
        subtotal,
        maxAvailable,
        exceedsStock,
        validationMessage:
          qtyFormatError ??
          (exceedsStock
            ? `Qty melebihi stok tersedia (${formatQty(maxAvailable)} ${row.product.baseUnit}).`
            : null),
        slices: [{ qty, unitPrice, subtotal }],
      });
      continue;
    }

    const maxAvailable = pool.reduce((sum, b) => sum + Math.max(0, b.remainingQty), 0);
    let rem = qty;
    const tierMap = new Map<number, number>();

    for (const b of pool) {
      if (rem <= 1e-9) break;
      if (b.remainingQty <= 1e-9) continue;
      const take = Math.min(b.remainingQty, rem);
      tierMap.set(b.sellingPrice, (tierMap.get(b.sellingPrice) ?? 0) + take);
      b.remainingQty = Math.max(0, b.remainingQty - take);
      rem -= take;
    }

    const exceedsStock = rem > 1e-9;
    if (exceedsStock) {
      const fallbackPrice = pool[pool.length - 1]?.sellingPrice ?? Number(row.product.sellingPrice);
      tierMap.set(fallbackPrice, (tierMap.get(fallbackPrice) ?? 0) + rem);
    }

    const slices: CartPriceSlice[] = Array.from(tierMap.entries()).map(([unitPrice, sliceQty]) => ({
      qty: sliceQty,
      unitPrice,
      subtotal: Math.round(sliceQty * unitPrice * 100) / 100,
    }));
    const subtotal = slices.reduce((sum, s) => sum + s.subtotal, 0);

    result.set(row.key, {
      subtotal,
      maxAvailable,
      exceedsStock,
      validationMessage:
        qtyFormatError ??
        (exceedsStock
          ? `Qty melebihi total stok tersedia (${formatQty(maxAvailable)} ${row.product.baseUnit}).`
          : null),
      slices,
    });
  }

  return result;
}

interface ReceiptData {
  readonly invoiceNumber: string;
  readonly saleDate: string;
  readonly customerNameSnapshot: string;
  readonly customerPhoneSnapshot: string | null;
  readonly paymentMethod: string;
  readonly totalAmount: string;
  readonly paidAmount: string;
  readonly mentoringCreatedCount: number;
  readonly reviewToken: string | null;
  readonly reviewExpiresAt: string | null;
  readonly items: readonly { name: string; unit: string; qty: number; price: number }[];
}

export const Route = createFileRoute('/admin/pos')({
  component: AdminPosPage,
});

function AdminPosPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartRow[]>([]);
  const [customerName, setCustomerName] = useState('Pelanggan Umum');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK_TRANSFER'>(PAYMENT_METHOD.Cash);
  const [cashReceived, setCashReceived] = useState<number>(0);
  const [notes, setNotes] = useState('');
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [copiedReceiptReview, setCopiedReceiptReview] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  const productsQuery = useQuery({
    queryKey: ['pos-products', search],
    queryFn: () =>
      apiFetch<{ items: PosProduct[] }>(
        `/api/products?activeOnly=true&search=${encodeURIComponent(search)}`,
      ),
  });

  const addToCart = (product: PosProduct, preferredBatchId: string | null = null) => {
    const key = `${product.id}::${preferredBatchId ?? 'AUTO'}`;
    setCart((prev) => {
      const idx = prev.findIndex((r) => r.key === key);
      if (idx >= 0) {
        return prev.map((r, i) => (i === idx ? { ...r, qty: r.qty + 1 } : r));
      }
      return [...prev, { key, product, qty: 1, preferredBatchId }];
    });
  };

  const changeRowBatch = (rowKey: string, nextBatchId: string | null) => {
    setCart((prev) => {
      const target = prev.find((r) => r.key === rowKey);
      if (!target) return prev;
      const nextKey = `${target.product.id}::${nextBatchId ?? 'AUTO'}`;
      const existingSameTarget = prev.find((r) => r.key === nextKey && r.key !== rowKey);
      if (existingSameTarget) {
        return prev
          .filter((r) => r.key !== rowKey)
          .map((r) => (r.key === nextKey ? { ...r, qty: r.qty + target.qty } : r));
      }
      return prev.map((r) =>
        r.key === rowKey ? { ...r, key: nextKey, preferredBatchId: nextBatchId } : r,
      );
    });
  };

  const rowPricings = evaluateCartPricings(cart);
  const totalAmount = cart.reduce((sum, row) => sum + (rowPricings.get(row.key)?.subtotal ?? 0), 0);
  const effectivePaid = paymentMethod === 'CASH' && cashReceived > 0 ? cashReceived : totalAmount;
  const changeAmount = Math.max(0, effectivePaid - totalAmount);
  const firstCartIssue =
    cart.map((row) => rowPricings.get(row.key)?.validationMessage).find((m) => Boolean(m)) ?? null;
  const insufficientCash =
    paymentMethod === PAYMENT_METHOD.Cash && cashReceived > 0 && cashReceived + 1e-9 < totalAmount;
  const cartBlockingError =
    firstCartIssue ??
    (insufficientCash ? 'Nominal uang diterima kurang dari total belanja.' : null);

  const qtyByProduct = new Map<string, number>();
  for (const row of cart) {
    qtyByProduct.set(row.product.id, (qtyByProduct.get(row.product.id) ?? 0) + row.qty);
  }
  const qualifiedMentoringCount = Array.from(
    new Map(cart.map((r) => [r.product.id, r.product])).values(),
  ).filter(
    (prod) =>
      prod.hasMentoringBenefit &&
      prod.mentoringDurationMonths > 0 &&
      (qtyByProduct.get(prod.id) ?? 0) + 1e-9 >= Number(prod.mentoringMinQty),
  ).length;

  const checkoutMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        item: {
          sale: {
            invoiceNumber: string;
            saleDate: string;
            customerNameSnapshot: string;
            customerPhoneSnapshot: string | null;
            paymentMethod: string;
            totalAmount: string;
            paidAmount: string;
          };
          mentoringCreatedCount: number;
          reviewToken?: {
            token: string;
            expiresAt: string;
          } | null;
          items: readonly {
            id: string;
            productId: string;
            productName: string;
            baseUnit: string;
            qty: number;
            unitPrice: number;
            subtotal: number;
          }[];
        };
      }>('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          saleDate: todayIsoDate(),
          customerName: customerName.trim() || 'Pelanggan Umum',
          customerPhone: customerPhone.trim() || null,
          customerAddress: customerAddress.trim() || null,
          paymentMethod,
          paidAmount: effectivePaid,
          notes: notes.trim() || null,
          items: cart.map((r) => ({
            productId: r.product.id,
            qty: r.qty,
            ...(r.preferredBatchId ? { preferredBatchId: r.preferredBatchId } : {}),
          })),
        }),
      }),
    onSuccess: async (res) => {
      const s = res.item.sale;
      const mentoringCreated = res.item.mentoringCreatedCount ?? 0;
      const receiptItems =
        res.item.items?.map((it) => ({
          name: it.productName,
          unit: it.baseUnit,
          qty: it.qty,
          price: it.unitPrice,
        })) ??
        cart.map((c) => ({
          name: c.product.name,
          unit: c.product.baseUnit,
          qty: c.qty,
          price: Number(c.product.sellingPrice),
        }));

      setReceipt({
        invoiceNumber: s.invoiceNumber,
        saleDate: s.saleDate,
        customerNameSnapshot: s.customerNameSnapshot,
        customerPhoneSnapshot: s.customerPhoneSnapshot,
        paymentMethod: s.paymentMethod,
        totalAmount: s.totalAmount,
        paidAmount: s.paidAmount,
        mentoringCreatedCount: mentoringCreated,
        reviewToken: res.item.reviewToken?.token ?? null,
        reviewExpiresAt: res.item.reviewToken?.expiresAt ?? null,
        items: receiptItems,
      });
      setFeedback({
        tone: 'success',
        msg:
          mentoringCreated > 0
            ? `Transaksi ${s.invoiceNumber} berhasil disimpan & ${String(mentoringCreated)} benefit pendampingan otomatis aktif!`
            : `Transaksi ${s.invoiceNumber} berhasil disimpan & stok batch otomatis terpotong.`,
      });
      setCart([]);
      setCustomerPhone('');
      setCustomerAddress('');
      setCashReceived(0);
      setNotes('');
      await queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-sales'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-mentoring'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan transaksi POS.',
      });
      if (
        err instanceof ApiClientError &&
        (err.status === 422 || err.status === 404 || err.status === 409)
      ) {
        void queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      }
    },
  });

  const products = productsQuery.data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Kasir (POS) Ringkas"
        description="Transaksi penjualan cepat dengan pemotongan batch otomatis tanpa pajak, ongkir, maupun piutang."
      />

      {feedback ? (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.msg}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <Input
            placeholder="Cari nama atau SKU produk..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            {products.map((p) => {
              const outOfStock = Number(p.stockQty) <= 0;
              return (
                <Card
                  key={p.id}
                  className="flex flex-col justify-between gap-3 p-3.5 transition hover:border-primary/40"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40">
                      {p.imageUrl ? (
                        <img
                          src={resolveApiUrl(p.imageUrl)}
                          alt={p.name}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : p.productType === 'BIBIT_SAWIT' ? (
                        <Sprout className="h-6 w-6 text-primary/70" />
                      ) : (
                        <Package className="h-6 w-6 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="line-clamp-2 text-xs font-semibold leading-snug text-foreground">
                        {p.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
                        <span className="font-mono">{p.sku}</span>
                        <span aria-hidden="true">•</span>
                        <span
                          className={
                            outOfStock
                              ? 'font-medium text-destructive-fg'
                              : 'font-medium text-foreground/80'
                          }
                        >
                          Stok {formatQty(p.stockQty)} {p.baseUnit}
                        </span>
                      </div>
                      {p.hasMentoringBenefit ? (
                        <p className="flex items-center gap-1 text-[10.5px] font-medium text-primary">
                          <Award className="h-3 w-3 shrink-0" />
                          <span className="truncate">
                            Pendampingan {String(p.mentoringDurationMonths)} bln · Min.{' '}
                            {formatQty(p.mentoringMinQty)} {p.baseUnit}
                          </span>
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-bold tabular-nums text-primary">
                        {formatRupiah(p.sellingPrice)}
                        <span className="text-[10.5px] font-normal text-muted-foreground">
                          {' '}
                          / {p.baseUnit}
                        </span>
                      </p>
                      {p.activeBatchCount > 1 && p.minSellingPrice !== p.maxSellingPrice ? (
                        <p className="truncate text-[10px] text-muted-foreground">
                          {String(p.activeBatchCount)} batch: {formatRupiah(p.minSellingPrice)} –{' '}
                          {formatRupiah(p.maxSellingPrice)}
                        </p>
                      ) : null}
                    </div>
                    <Button
                      size="sm"
                      className="shrink-0"
                      disabled={outOfStock}
                      onClick={() => addToCart(p)}
                      aria-label={`Tambah ${p.name}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {outOfStock ? 'Habis' : 'Pilih'}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>

        <Card className="h-fit space-y-4 p-4 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-border pb-2.5">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-primary" />
              <h2 className="text-xs font-semibold text-foreground">Keranjang Belanja</h2>
            </div>
            <Badge tone="info">{String(cart.length)} Item</Badge>
          </div>

          {cart.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Pilih produk di sebelah kiri untuk memulai transaksi.
            </p>
          ) : (
            <div className="space-y-2.5">
              {cart.map((row) => {
                const pricing = rowPricings.get(row.key) ?? {
                  subtotal: 0,
                  maxAvailable: 0,
                  exceedsStock: false,
                  validationMessage: null,
                  slices: [],
                };
                const totalProdQty = qtyByProduct.get(row.product.id) ?? row.qty;
                const minMentoringQty = Number(row.product.mentoringMinQty);
                const hasMentoring =
                  row.product.hasMentoringBenefit && row.product.mentoringDurationMonths > 0;
                const mentoringQualified = hasMentoring && totalProdQty + 1e-9 >= minMentoringQty;
                const mentoringShortfall = Math.max(0, minMentoringQty - totalProdQty);
                const hasSplitPricing = pricing.slices.length > 1;
                const singleUnitPrice =
                  pricing.slices[0]?.unitPrice ?? Number(row.product.sellingPrice);

                return (
                  <div
                    key={row.key}
                    className={`space-y-2 rounded-lg border px-3 py-2.5 ${
                      pricing.validationMessage
                        ? 'border-destructive/50 bg-destructive/5'
                        : 'border-border bg-muted/25'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-foreground">
                          {row.product.name}
                        </p>
                        {hasSplitPricing ? (
                          <p className="mt-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                            FIFO pecah batch:{' '}
                            {pricing.slices
                              .map((s) => `${formatQty(s.qty)} × ${formatRupiah(s.unitPrice)}`)
                              .join(' + ')}
                          </p>
                        ) : (
                          <p className="mt-0.5 whitespace-nowrap text-[11px] text-muted-foreground">
                            {formatRupiah(singleUnitPrice)} / {row.product.baseUnit}
                          </p>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Hapus ${row.product.name}`}
                        onClick={() =>
                          setCart((prev) => prev.filter((item) => item.key !== row.key))
                        }
                        className="h-7 w-7 shrink-0 p-0 text-destructive-fg"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex h-8 items-center overflow-hidden rounded-md border border-input bg-background shadow-xs">
                        <button
                          type="button"
                          aria-label={`Kurangi qty ${row.product.name}`}
                          disabled={row.qty <= 1}
                          onClick={() => {
                            const next = Math.max(1, Number((row.qty - 1).toFixed(3)));
                            setCart((prev) =>
                              prev.map((item) =>
                                item.key === row.key ? { ...item, qty: next } : item,
                              ),
                            );
                          }}
                          className="flex h-full w-7 items-center justify-center border-r border-input text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          type="number"
                          aria-label={`Qty ${row.product.name}`}
                          min={row.product.productType === 'BIBIT_SAWIT' ? 1 : 0.1}
                          step={row.product.productType === 'BIBIT_SAWIT' ? 1 : 'any'}
                          value={row.qty === 0 ? '' : row.qty}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const val = raw === '' ? 0 : Number(raw);
                            setCart((prev) =>
                              prev.map((item) =>
                                item.key === row.key
                                  ? { ...item, qty: Number.isFinite(val) ? Math.max(0, val) : 0 }
                                  : item,
                              ),
                            );
                          }}
                          className="h-full w-14 bg-transparent px-1.5 text-center text-xs font-medium tabular-nums text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          aria-label={`Tambah qty ${row.product.name}`}
                          onClick={() => {
                            const next = Number((row.qty + 1).toFixed(3));
                            setCart((prev) =>
                              prev.map((item) =>
                                item.key === row.key ? { ...item, qty: next } : item,
                              ),
                            );
                          }}
                          className="flex h-full w-7 items-center justify-center border-l border-input text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <span className="whitespace-nowrap text-xs font-bold tabular-nums text-foreground">
                        {formatRupiah(pricing.subtotal)}
                      </span>
                    </div>

                    {row.product.activeBatches.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {row.product.activeBatches.length > 1 ? (
                          <Select
                            value={row.preferredBatchId ?? ''}
                            onChange={(e) =>
                              changeRowBatch(row.key, e.target.value ? e.target.value : null)
                            }
                            className="h-7 text-[11px]"
                            aria-label={`Pilih batch untuk ${row.product.name}`}
                          >
                            <option value="">FIFO Otomatis (Batch Terlama Dulu)</option>
                            {row.product.activeBatches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.batchCode} • Sisa {formatQty(b.remainingQty)} •{' '}
                                {formatRupiah(b.sellingPrice)}
                                {b.currentAgeMonths !== null
                                  ? ` • ${String(b.currentAgeMonths)} bln`
                                  : ''}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          <span className="text-[10.5px] text-muted-foreground">
                            Batch: {row.product.activeBatches[0]?.batchCode} (Sisa{' '}
                            {formatQty(row.product.activeBatches[0]?.remainingQty ?? 0)})
                          </span>
                        )}
                      </div>
                    ) : null}

                    {pricing.validationMessage ? (
                      <p className="text-[10.5px] font-medium text-destructive-fg">
                        {pricing.validationMessage}
                      </p>
                    ) : null}

                    {hasMentoring ? (
                      <div className="flex items-center gap-1.5 text-[10.5px]">
                        <Award
                          className={`h-3 w-3 shrink-0 ${
                            mentoringQualified ? 'text-success-fg' : 'text-warning-fg'
                          }`}
                        />
                        {mentoringQualified ? (
                          <span className="font-medium text-success-fg">
                            Dapat Benefit Pendampingan {String(row.product.mentoringDurationMonths)}{' '}
                            Bulan
                          </span>
                        ) : (
                          <span className="text-warning-fg">
                            Tambah {formatQty(mentoringShortfall)} {row.product.baseUnit} lagi untuk
                            dapat pendampingan {String(row.product.mentoringDurationMonths)} bulan
                          </span>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-3 border-t border-border pt-3">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="pos-cust">Nama Pembeli</Label>
                <Input
                  id="pos-cust"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pos-method">Metode Bayar</Label>
                <Select
                  id="pos-method"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as 'CASH' | 'BANK_TRANSFER')}
                >
                  <option value={PAYMENT_METHOD.Cash}>Tunai (Cash)</option>
                  <option value={PAYMENT_METHOD.BankTransfer}>Transfer Bank / QRIS</option>
                </Select>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="pos-cust-wa">
                  No. WhatsApp {qualifiedMentoringCount > 0 ? '(Disarankan)' : '(Opsional)'}
                </Label>
                <Input
                  id="pos-cust-wa"
                  placeholder="0812xxxxxxxx"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pos-cust-addr">Alamat / Kebun (Opsional)</Label>
                <Input
                  id="pos-cust-addr"
                  placeholder="Desa / Blok Kebun"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                />
              </div>
            </div>

            {paymentMethod === PAYMENT_METHOD.Cash ? (
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="pos-cash-in">Uang Diterima</Label>
                  <CurrencyInput
                    id="pos-cash-in"
                    allowZeroDisplay={false}
                    placeholder={new Intl.NumberFormat('id-ID', {
                      maximumFractionDigits: 0,
                    }).format(Math.trunc(totalAmount))}
                    value={cashReceived}
                    onValueChange={setCashReceived}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Kembalian</Label>
                  <div className="flex h-9 items-center justify-between rounded-md border border-border bg-muted/40 px-3">
                    <span className="text-[11px] text-muted-foreground">Sisa</span>
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        changeAmount > 0 ? 'text-success-fg' : 'text-foreground'
                      }`}
                    >
                      {formatRupiah(changeAmount)}
                    </span>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="space-y-1">
              <Label htmlFor="pos-notes">Catatan (Opsional)</Label>
              <Input
                id="pos-notes"
                placeholder="Catatan transaksi..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2.5">
              <span className="text-xs font-semibold text-foreground">Total Belanja</span>
              <span className="text-base font-bold tabular-nums text-primary">
                {formatRupiah(totalAmount)}
              </span>
            </div>

            {cartBlockingError ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] font-medium text-destructive-fg">
                {cartBlockingError}
              </div>
            ) : feedback?.tone === 'danger' ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] font-medium text-destructive-fg">
                {feedback.msg}
              </div>
            ) : null}

            <Button
              className="w-full"
              disabled={
                cart.length === 0 || checkoutMutation.isPending || Boolean(cartBlockingError)
              }
              onClick={() => checkoutMutation.mutate()}
            >
              {checkoutMutation.isPending ? 'Memproses...' : 'Simpan & Selesaikan Transaksi'}
            </Button>
          </div>
        </Card>
      </div>

      <FormDialog
        open={Boolean(receipt)}
        onOpenChange={(open) => {
          if (!open) setReceipt(null);
        }}
        title={`Struk Transaksi ${receipt?.invoiceNumber ?? ''}`}
        description="Ringkasan pembayaran telah tersimpan."
        widthClassName="max-w-md"
      >
        {receipt ? (
          <div className="pos-receipt-print-area space-y-3 text-xs">
            <div className="space-y-1 rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex justify-between">
                <span className="text-muted-foreground">No. Nota</span>
                <span className="font-mono font-semibold">{receipt.invoiceNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tanggal</span>
                <span>{receipt.saleDate}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Pembeli</span>
                <span>{receipt.customerNameSnapshot}</span>
              </div>
              {receipt.customerPhoneSnapshot ? (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">WhatsApp</span>
                  <span>{receipt.customerPhoneSnapshot}</span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span className="text-muted-foreground">Metode</span>
                <span>{receipt.paymentMethod === 'CASH' ? 'Tunai' : 'Transfer'}</span>
              </div>
            </div>

            {receipt.mentoringCreatedCount > 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <Award className="h-4 w-4 shrink-0" />
                <span>
                  {String(receipt.mentoringCreatedCount)} benefit pendampingan otomatis tercatat di
                  menu Pendampingan.
                </span>
              </div>
            ) : null}

            <div className="divide-y divide-border rounded-lg border border-border">
              {receipt.items.map((item, i) => (
                <div key={i} className="flex items-center justify-between px-3 py-2">
                  <div>
                    <p className="font-medium text-foreground">{item.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatQty(item.qty)} {item.unit} × {formatRupiah(item.price)}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">
                    {formatRupiah(item.qty * item.price)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1 rounded-lg bg-muted/50 p-3">
              <div className="flex justify-between font-bold">
                <span>Total Belanja</span>
                <span>{formatRupiah(receipt.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Dibayar</span>
                <span>{formatRupiah(receipt.paidAmount)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Kembalian</span>
                <span>
                  {formatRupiah(
                    Math.max(0, Number(receipt.paidAmount) - Number(receipt.totalAmount)),
                  )}
                </span>
              </div>
            </div>

            {receipt.reviewToken
              ? (() => {
                  const origin = typeof window !== 'undefined' ? window.location.origin : '';
                  const reviewUrl = `${origin}/ulasan/${receipt.reviewToken}`;
                  const expiryLabel = receipt.reviewExpiresAt
                    ? new Date(receipt.reviewExpiresAt).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'long',
                        year: 'numeric',
                      })
                    : `${String(DEFAULT_REVIEW_TOKEN_DAYS)} hari`;
                  const digits = (receipt.customerPhoneSnapshot ?? '').replace(/[^0-9]/g, '');
                  const waPhone = digits
                    ? digits.startsWith('0')
                      ? `62${digits.slice(1)}`
                      : digits.startsWith('62')
                        ? digits
                        : `62${digits}`
                    : '';
                  const waHref = waPhone
                    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(
                        `Halo ${receipt.customerNameSnapshot}, terima kasih telah berbelanja (Nota ${receipt.invoiceNumber}). Silakan beri ulasan untuk setiap produk yang dibeli melalui tautan terverifikasi berikut (berlaku hingga ${expiryLabel}):\n${reviewUrl}`,
                      )}`
                    : '';
                  return (
                    <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                      <div className="no-print flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                          <Star className="h-3.5 w-3.5 text-warning-fg" />
                          Tautan Ulasan Pembeli ({String(DEFAULT_REVIEW_TOKEN_DAYS)} Hari)
                        </span>
                        <Badge tone="success">Terverifikasi</Badge>
                      </div>
                      <ReviewQrCard
                        reviewUrl={reviewUrl}
                        invoiceNumber={receipt.invoiceNumber}
                        expiresAt={receipt.reviewExpiresAt}
                        size={112}
                      />
                      <p className="no-print truncate font-mono text-[10.5px] text-muted-foreground">
                        {reviewUrl}
                      </p>
                      <div className="no-print flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            void copyTextToClipboard(reviewUrl).then((ok) => {
                              if (ok) {
                                setCopiedReceiptReview(true);
                                window.setTimeout(() => setCopiedReceiptReview(false), 2000);
                              }
                            });
                          }}
                        >
                          {copiedReceiptReview ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-success-fg" />
                              Tersalin
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Salin Tautan
                            </>
                          )}
                        </Button>
                        {waHref ? (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Kirim Link via WA
                          </a>
                        ) : null}
                      </div>
                    </div>
                  );
                })()
              : null}

            <div className="no-print flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setReceipt(null)}>
                Tutup
              </Button>
              <Button size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Cetak Struk
              </Button>
            </div>
          </div>
        ) : null}
      </FormDialog>
    </div>
  );
}
