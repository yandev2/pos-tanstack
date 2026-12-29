import {
  REVIEW_COMMENT_MAX_LENGTH,
  REVIEW_COMMENT_MIN_LENGTH,
  REVIEW_DISPLAY_MODE,
  REVIEW_STATUS,
} from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Package,
  ShieldCheck,
  Sprout,
  Star,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { StorefrontLayout } from '../components/storefront-layout';
import { Badge, Button, Card } from '../components/ui';
import { ApiClientError, apiFetch, resolveApiUrl } from '../lib/api-client';
import { formatQty } from '../lib/format';
import { cn } from '../lib/utils';

interface ExistingProductReview {
  readonly id: string;
  readonly rating: number;
  readonly comment: string;
  readonly status: string;
  readonly createdAt: string;
}

interface PublicReviewTokenResponse {
  readonly item: {
    readonly token: string;
    readonly status: 'ACTIVE' | 'USED' | 'EXPIRED' | 'CANCELLED';
    readonly isUsable: boolean;
    readonly expiresAt: string;
    readonly submittedAt: string | null;
    readonly invoiceNumber: string;
    readonly customerName: string;
    readonly isGenericCustomer: boolean;
    readonly saleStatus: string;
    readonly totalProductsCount: number;
    readonly reviewedCount: number;
    readonly remainingProductsCount: number;
    readonly products: readonly {
      readonly productId: string;
      readonly name: string;
      readonly slug: string;
      readonly imageUrl: string | null;
      readonly unit: string;
      readonly qty: string;
      readonly existingReview: ExistingProductReview | null;
    }[];
  };
}

interface SubmitTokenReviewsResponse {
  readonly submittedCount: number;
  readonly reviewedCount: number;
  readonly totalProductsCount: number;
  readonly remainingProductsCount: number;
  readonly allCompleted: boolean;
}

interface ReviewDraft {
  readonly rating: number;
  readonly comment: string;
}

export const Route = createFileRoute('/ulasan/$token')({
  component: VerifiedCustomerReviewPage,
});

const RATING_LABELS: Record<number, string> = {
  1: 'Sangat Kurang',
  2: 'Kurang',
  3: 'Cukup Baik',
  4: 'Puas',
  5: 'Sangat Puas',
};

function VerifiedCustomerReviewPage() {
  const { token } = Route.useParams();
  const queryClient = useQueryClient();
  const [displayNameMode, setDisplayNameMode] = useState<'INITIAL' | 'FULL'>(
    REVIEW_DISPLAY_MODE.Initial,
  );
  const [customReviewerName, setCustomReviewerName] = useState('');
  const [drafts, setDrafts] = useState<Record<string, ReviewDraft>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [partialSuccessMessage, setPartialSuccessMessage] = useState<string | null>(null);
  const [completedResult, setCompletedResult] = useState<SubmitTokenReviewsResponse | null>(null);

  const tokenQuery = useQuery({
    queryKey: ['public-review-token', token],
    queryFn: () => apiFetch<PublicReviewTokenResponse>(`/api/public/reviews/${token}`),
    retry: false,
  });

  const info = tokenQuery.data?.item;

  useEffect(() => {
    setFormError(null);
    setPartialSuccessMessage(null);
    setCompletedResult(null);
    setCustomReviewerName('');
    setDrafts({});
  }, [token]);

  useEffect(() => {
    if (!info) return;
    setDrafts((prev) => {
      const next: Record<string, ReviewDraft> = {};
      for (const p of info.products) {
        if (!p.existingReview) {
          next[p.productId] = prev[p.productId] ?? { rating: 5, comment: '' };
        }
      }
      return next;
    });
  }, [info]);

  const submitMutation = useMutation({
    mutationFn: (payload: {
      displayNameMode: 'INITIAL' | 'FULL';
      customReviewerName?: string;
      reviews: readonly { productId: string; rating: number; comment: string }[];
    }) =>
      apiFetch<SubmitTokenReviewsResponse>(`/api/public/reviews/${token}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: async (res) => {
      setFormError(null);
      if (res.allCompleted) {
        setPartialSuccessMessage(null);
        setCompletedResult(res);
      } else {
        setPartialSuccessMessage(
          `Berhasil mengirim ${String(res.submittedCount)} ulasan (${String(res.reviewedCount)} dari ${String(res.totalProductsCount)} produk sudah diulas). Anda masih bisa langsung mengulas ${String(res.remainingProductsCount)} produk tersisa atau kembali lagi nanti selama tautan aktif.`,
        );
      }
      await queryClient.invalidateQueries({ queryKey: ['public-review-token', token] });
    },
    onError: (err) => {
      setFormError(
        err instanceof ApiClientError
          ? err.message
          : 'Gagal mengirim ulasan. Mohon periksa kembali isian Anda.',
      );
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!info) return;
    setFormError(null);
    setPartialSuccessMessage(null);

    const pendingProducts = info.products.filter((p) => !p.existingReview);
    const filled = pendingProducts
      .map((p) => {
        const d = drafts[p.productId] ?? { rating: 5, comment: '' };
        return {
          productId: p.productId,
          rating: d.rating,
          comment: d.comment.trim(),
        };
      })
      .filter((r) => r.comment.length > 0);

    if (filled.length === 0) {
      setFormError(
        `Mohon tulis minimal satu komentar ulasan produk (minimal ${String(REVIEW_COMMENT_MIN_LENGTH)} karakter).`,
      );
      return;
    }

    const tooShort = filled.find((r) => r.comment.length < REVIEW_COMMENT_MIN_LENGTH);
    if (tooShort) {
      setFormError(
        `Setiap komentar ulasan yang diisi minimal ${String(REVIEW_COMMENT_MIN_LENGTH)} karakter.`,
      );
      return;
    }

    const tooLong = filled.find((r) => r.comment.length > REVIEW_COMMENT_MAX_LENGTH);
    if (tooLong) {
      setFormError(
        `Komentar ulasan maksimal ${String(REVIEW_COMMENT_MAX_LENGTH)} karakter per produk.`,
      );
      return;
    }

    const trimmedCustomName = customReviewerName.trim();
    if (info.isGenericCustomer && trimmedCustomName.length > 0 && trimmedCustomName.length < 2) {
      setFormError('Nama tampilan minimal 2 karakter (atau kosongkan jika ingin default).');
      return;
    }

    submitMutation.mutate({
      displayNameMode,
      ...(info.isGenericCustomer && trimmedCustomName.length >= 2
        ? { customReviewerName: trimmedCustomName }
        : {}),
      reviews: filled,
    });
  };

  const effectiveDisplayPreviewName =
    info?.isGenericCustomer && customReviewerName.trim().length >= 2
      ? customReviewerName.trim()
      : (info?.customerName ?? '');

  return (
    <StorefrontLayout>
      <div className="bg-gradient-to-b from-[#0a1f13] via-[#0c2617] to-[#08190f] py-10 text-white">
        <div className="mx-auto max-w-3xl space-y-6 px-4 sm:px-6">
          <Link
            to="/produk"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-lime-400 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Katalog Produk
          </Link>

          {tokenQuery.isLoading ? (
            <Card className="border-emerald-800/60 bg-[#0e2718]/90 p-10 text-center text-xs text-emerald-100/75">
              Memverifikasi tautan ulasan nota Anda...
            </Card>
          ) : tokenQuery.isError || !info ? (
            (() => {
              const err = tokenQuery.error;
              const isNotFound = err instanceof ApiClientError && err.status === 404;
              const isRateLimited = err instanceof ApiClientError && err.status === 429;
              return (
                <Card className="border-emerald-800/60 bg-[#0e2718]/90 p-8 text-center text-white">
                  {isRateLimited ? (
                    <Clock className="mx-auto h-10 w-10 text-amber-400" />
                  ) : (
                    <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
                  )}
                  <h1 className="mt-3 text-lg font-bold">
                    {isNotFound
                      ? 'Tautan Ulasan Tidak Ditemukan'
                      : isRateLimited
                        ? 'Terlalu Banyak Permintaan'
                        : 'Gagal Memuat Halaman Ulasan'}
                  </h1>
                  <p className="mx-auto mt-1.5 max-w-md text-xs text-emerald-100/75">
                    {isNotFound
                      ? 'Pastikan Anda membuka tautan ulasan yang benar dari nota pembelian resmi kami.'
                      : err instanceof ApiClientError
                        ? err.message
                        : 'Terjadi gangguan jaringan atau server saat memverifikasi tautan ulasan Anda.'}
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                    {!isNotFound ? (
                      <Button
                        type="button"
                        onClick={() => void tokenQuery.refetch()}
                        className="bg-lime-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-lime-400"
                      >
                        Coba Lagi
                      </Button>
                    ) : null}
                    <Link
                      to="/produk"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-950/60 px-4 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-900/60"
                    >
                      Lihat Katalog Produk
                    </Link>
                  </div>
                </Card>
              );
            })()
          ) : completedResult !== null ? (
            <Card className="border-lime-400/40 bg-[#0e2718]/90 p-8 text-center text-white">
              <CheckCircle2 className="mx-auto h-12 w-12 text-lime-400" />
              <h1 className="mt-3 text-xl font-extrabold text-white">
                Terima Kasih atas Ulasan Anda!
              </h1>
              <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-emerald-100/80">
                Seluruh ulasan (
                <strong className="text-lime-300">
                  {String(completedResult.reviewedCount)} dari{' '}
                  {String(completedResult.totalProductsCount)} produk
                </strong>
                ) untuk Nota <strong className="font-mono text-white">{info.invoiceNumber}</strong>{' '}
                telah kami terima dan akan segera tampil di halaman produk setelah melalui moderasi
                singkat oleh admin.
              </p>
              <Link
                to="/produk"
                className="mt-6 inline-flex items-center gap-1.5 rounded-lg bg-lime-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-lime-400"
              >
                Kembali Jelajahi Produk
              </Link>
            </Card>
          ) : !info.isUsable ? (
            <Card className="border-emerald-800/60 bg-[#0e2718]/90 p-8 text-center text-white">
              {info.status === 'USED' ? (
                <CheckCircle2 className="mx-auto h-10 w-10 text-lime-400" />
              ) : info.status === 'EXPIRED' ? (
                <Clock className="mx-auto h-10 w-10 text-amber-400" />
              ) : (
                <AlertTriangle className="mx-auto h-10 w-10 text-rose-400" />
              )}
              <h1 className="mt-3 text-lg font-bold">
                {info.status === 'USED'
                  ? 'Seluruh Produk pada Nota Ini Sudah Diulas'
                  : info.status === 'CANCELLED'
                    ? 'Tautan Ulasan Dibatalkan'
                    : 'Masa Berlaku Tautan Ulasan Berakhir'}
              </h1>
              <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-emerald-100/75">
                {info.status === 'USED'
                  ? `Terima kasih! Seluruh ulasan produk (${String(info.reviewedCount)}/${String(info.totalProductsCount)}) untuk Nota ${info.invoiceNumber} sudah tercatat sebelumnya.`
                  : info.status === 'CANCELLED'
                    ? `Transaksi untuk Nota ${info.invoiceNumber} telah dibatalkan (Void), sehingga tautan ulasan tidak lagi aktif.`
                    : `Tautan ulasan untuk Nota ${info.invoiceNumber} telah melewati masa berlaku. Hubungi admin toko kami apabila Anda ingin memperpanjang tautan ulasan.`}
              </p>
              <Link
                to="/produk"
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-lime-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-lime-400"
              >
                Kembali ke Katalog Produk
              </Link>
            </Card>
          ) : (
            <Card className="border-emerald-800/60 bg-[#0e2718]/90 p-5 text-white shadow-xl sm:p-7">
              <div className="space-y-2 border-b border-emerald-800/70 pb-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone="success"
                    className="border border-lime-400/35 bg-lime-400/15 text-lime-200"
                  >
                    <ShieldCheck className="mr-1 h-3 w-3" />
                    Pembeli Terverifikasi
                  </Badge>
                  <span className="font-mono text-xs text-emerald-200/75">
                    Nota {info.invoiceNumber}
                  </span>
                  <Badge
                    tone="info"
                    className="border border-emerald-500/40 bg-emerald-950/80 text-emerald-200"
                  >
                    {String(info.reviewedCount)} / {String(info.totalProductsCount)} produk diulas
                  </Badge>
                </div>
                <h1 className="text-xl font-extrabold text-white sm:text-2xl">
                  Bagikan Pengalaman Belanja Anda
                </h1>
                <p className="text-xs leading-relaxed text-emerald-100/80">
                  Halo <strong className="text-white">{info.customerName}</strong>, Anda dapat
                  memberikan 1 ulasan untuk setiap produk yang dibeli pada nota ini — bisa langsung
                  sekaligus atau bertahap hingga{' '}
                  <strong className="text-lime-300">
                    {new Date(info.expiresAt).toLocaleDateString('id-ID', {
                      day: '2-digit',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </strong>
                  .
                </p>
              </div>

              <form onSubmit={handleSubmit} className="mt-5 space-y-5">
                {partialSuccessMessage ? (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-lg border border-lime-400/40 bg-lime-500/15 px-3.5 py-2.5 text-xs font-medium text-lime-200"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime-400" />
                    <span>{partialSuccessMessage}</span>
                  </div>
                ) : null}

                {formError ? (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200"
                  >
                    {formError}
                  </div>
                ) : null}

                {/* Optional custom reviewer name for Pelanggan Umum */}
                {info.isGenericCustomer ? (
                  <div className="space-y-1.5 rounded-xl border border-emerald-800/60 bg-[#091c11]/70 p-4">
                    <label
                      htmlFor="custom-reviewer-name"
                      className="block text-xs font-semibold text-white"
                    >
                      Nama Anda (Opsional)
                    </label>
                    <input
                      id="custom-reviewer-name"
                      type="text"
                      maxLength={120}
                      placeholder="Contoh: Budi Santoso (kosongkan jika tetap Pelanggan Umum)"
                      value={customReviewerName}
                      onChange={(e) => setCustomReviewerName(e.target.value)}
                      className="w-full rounded-lg border border-emerald-700/70 bg-[#081a0f] px-3 py-2 text-xs text-white placeholder:text-emerald-200/45 focus:border-lime-400 focus:outline-none"
                    />
                    <p className="text-[11px] text-emerald-200/65">
                      Nota ini tercatat atas nama &ldquo;Pelanggan Umum&rdquo;. Anda dapat mengisi
                      nama panggilan agar ulasan lebih kredibel bagi pekebun lain.
                    </p>
                  </div>
                ) : null}

                {/* Privacy Mode */}
                <div className="space-y-2 rounded-xl border border-emerald-800/60 bg-[#091c11]/70 p-4">
                  <p className="text-xs font-semibold text-white">
                    Pilihan Tampilan Nama di Website Publik
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setDisplayNameMode(REVIEW_DISPLAY_MODE.Initial)}
                      className={cn(
                        'rounded-lg border p-3 text-left text-xs transition-colors',
                        displayNameMode === REVIEW_DISPLAY_MODE.Initial
                          ? 'border-lime-400 bg-lime-400/15 text-white'
                          : 'border-emerald-800/70 bg-[#0e2718] text-emerald-100/75 hover:border-emerald-600',
                      )}
                    >
                      <p className="font-semibold">Inisial Privasi (Disarankan)</p>
                      <p className="mt-0.5 text-[11px] text-emerald-200/70">
                        Nama belakang disingkat (contoh: Budi S.)
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDisplayNameMode(REVIEW_DISPLAY_MODE.Full)}
                      className={cn(
                        'rounded-lg border p-3 text-left text-xs transition-colors',
                        displayNameMode === REVIEW_DISPLAY_MODE.Full
                          ? 'border-lime-400 bg-lime-400/15 text-white'
                          : 'border-emerald-800/70 bg-[#0e2718] text-emerald-100/75 hover:border-emerald-600',
                      )}
                    >
                      <p className="font-semibold">Nama Lengkap</p>
                      <p className="mt-0.5 text-[11px] text-emerald-200/70">
                        Tampilkan nama lengkap ({effectiveDisplayPreviewName})
                      </p>
                    </button>
                  </div>
                </div>

                {/* Product Review Cards (1 slot per product) */}
                <div className="space-y-4">
                  {info.products.map((prod) => {
                    if (prod.existingReview) {
                      const existing = prod.existingReview;
                      return (
                        <div
                          key={prod.productId}
                          className="space-y-2.5 rounded-xl border border-lime-500/30 bg-[#0a2113]/80 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-emerald-800/70 bg-emerald-950">
                                {prod.imageUrl ? (
                                  <img
                                    src={resolveApiUrl(prod.imageUrl)}
                                    alt={prod.name}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-lime-400/75">
                                    {prod.unit.toLowerCase().includes('pokok') ? (
                                      <Sprout className="h-5 w-5" />
                                    ) : (
                                      <Package className="h-5 w-5" />
                                    )}
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-white">{prod.name}</p>
                                <p className="text-[11px] text-emerald-200/70">
                                  Dibeli: {formatQty(prod.qty)} {prod.unit}
                                </p>
                              </div>
                            </div>
                            <Badge
                              tone="success"
                              className="border border-lime-400/35 bg-lime-400/15 text-lime-200"
                            >
                              <CheckCircle2 className="mr-1 h-3 w-3" />
                              Sudah Diulas
                            </Badge>
                          </div>

                          <div className="rounded-lg border border-emerald-800/60 bg-[#081a0f]/75 p-3">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-0.5 text-amber-400">
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <Star
                                    key={star}
                                    className={cn(
                                      'h-4 w-4',
                                      star <= existing.rating
                                        ? 'fill-amber-400 text-amber-400'
                                        : 'text-emerald-200/25',
                                    )}
                                  />
                                ))}
                              </div>
                              <span className="text-[10.5px] text-emerald-200/70">
                                {existing.status === REVIEW_STATUS.Approved
                                  ? 'Tayang di halaman produk'
                                  : existing.status === REVIEW_STATUS.Hidden
                                    ? 'Disembunyikan oleh admin'
                                    : 'Menunggu moderasi admin'}
                              </span>
                            </div>
                            <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-emerald-100/85">
                              {existing.comment}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    const draft = drafts[prod.productId] ?? { rating: 5, comment: '' };
                    const commentLen = draft.comment.length;
                    return (
                      <div
                        key={prod.productId}
                        className="space-y-3 rounded-xl border border-emerald-800/60 bg-[#091c11]/70 p-4"
                      >
                        <div className="flex items-center gap-3">
                          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-emerald-800/70 bg-emerald-950">
                            {prod.imageUrl ? (
                              <img
                                src={resolveApiUrl(prod.imageUrl)}
                                alt={prod.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-lime-400/75">
                                {prod.unit.toLowerCase().includes('pokok') ? (
                                  <Sprout className="h-6 w-6" />
                                ) : (
                                  <Package className="h-6 w-6" />
                                )}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-white">{prod.name}</p>
                            <p className="text-[11px] text-emerald-200/70">
                              Dibeli: {formatQty(prod.qty)} {prod.unit}
                            </p>
                          </div>
                        </div>

                        {/* Star Selector */}
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium text-emerald-100/80">
                            Penilaian Anda
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [prod.productId]: { ...draft, rating: star },
                                  }))
                                }
                                aria-label={`Beri ${String(star)} bintang untuk ${prod.name}`}
                                className="rounded-md p-1 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-400"
                              >
                                <Star
                                  className={cn(
                                    'h-6 w-6',
                                    star <= draft.rating
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-emerald-200/30',
                                  )}
                                />
                              </button>
                            ))}
                            <span className="ml-2 text-xs font-semibold text-lime-300">
                              {RATING_LABELS[draft.rating] ?? ''}
                            </span>
                          </div>
                        </div>

                        {/* Comment */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor={`comment-${prod.productId}`}
                              className="block text-[11px] font-medium text-emerald-100/80"
                            >
                              Komentar Ulasan
                            </label>
                            <span className="text-[10.5px] tabular-nums text-emerald-200/60">
                              {String(commentLen)} / {String(REVIEW_COMMENT_MAX_LENGTH)}
                            </span>
                          </div>
                          <textarea
                            id={`comment-${prod.productId}`}
                            rows={3}
                            maxLength={REVIEW_COMMENT_MAX_LENGTH}
                            placeholder="Ceritakan kondisi bibit/pupuk saat diterima, pelayanan, atau hasil di kebun Anda (kosongkan jika ingin diulas nanti)..."
                            value={draft.comment}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [prod.productId]: { ...draft, comment: e.target.value },
                              }))
                            }
                            className="w-full rounded-lg border border-emerald-700/70 bg-[#081a0f] px-3 py-2 text-xs text-white placeholder:text-emerald-200/45 focus:border-lime-400 focus:outline-none"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-emerald-800/70 pt-4">
                  <p className="text-[11px] text-emerald-200/70">
                    Produk yang dikosongkan tetap dapat diulas nanti menggunakan tautan ini selama
                    belum kedaluwarsa.
                  </p>
                  <Button
                    type="submit"
                    disabled={submitMutation.isPending}
                    className="bg-lime-500 px-5 font-bold text-slate-950 hover:bg-lime-400"
                  >
                    {submitMutation.isPending ? 'Mengirim Ulasan...' : 'Kirim Ulasan Terverifikasi'}
                  </Button>
                </div>
              </form>
            </Card>
          )}
        </div>
      </div>
    </StorefrontLayout>
  );
}
