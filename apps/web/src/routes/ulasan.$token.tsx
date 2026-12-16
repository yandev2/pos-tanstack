import { REVIEW_DISPLAY_MODE } from '@repo/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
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

interface PublicReviewTokenResponse {
  readonly item: {
    readonly token: string;
    readonly status: 'ACTIVE' | 'USED' | 'EXPIRED' | 'CANCELLED';
    readonly isUsable: boolean;
    readonly expiresAt: string;
    readonly submittedAt: string | null;
    readonly invoiceNumber: string;
    readonly customerName: string;
    readonly saleStatus: string;
    readonly products: readonly {
      readonly productId: string;
      readonly name: string;
      readonly slug: string;
      readonly imageUrl: string | null;
      readonly unit: string;
      readonly qty: string;
    }[];
  };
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
  const [displayNameMode, setDisplayNameMode] = useState<'INITIAL' | 'FULL'>(
    REVIEW_DISPLAY_MODE.Initial,
  );
  const [drafts, setDrafts] = useState<Record<string, ReviewDraft>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedCount, setSubmittedCount] = useState<number | null>(null);

  const tokenQuery = useQuery({
    queryKey: ['public-review-token', token],
    queryFn: () => apiFetch<PublicReviewTokenResponse>(`/api/public/reviews/${token}`),
    retry: false,
  });

  const info = tokenQuery.data?.item;

  useEffect(() => {
    if (!info) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const p of info.products) {
        if (!next[p.productId]) {
          next[p.productId] = { rating: 5, comment: '' };
        }
      }
      return next;
    });
  }, [info]);

  const submitMutation = useMutation({
    mutationFn: (payload: {
      displayNameMode: 'INITIAL' | 'FULL';
      reviews: readonly { productId: string; rating: number; comment: string }[];
    }) =>
      apiFetch<{ submittedCount: number }>(`/api/public/reviews/${token}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setFormError(null);
      setSubmittedCount(res.submittedCount);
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

    const filled = info.products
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
      setFormError('Mohon tulis minimal satu komentar ulasan produk (minimal 3 karakter).');
      return;
    }

    const tooShort = filled.find((r) => r.comment.length < 3);
    if (tooShort) {
      setFormError('Setiap komentar ulasan yang diisi minimal 3 karakter.');
      return;
    }

    submitMutation.mutate({
      displayNameMode,
      reviews: filled,
    });
  };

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
            <Card className="border-emerald-800/60 bg-[#0e2718]/90 p-8 text-center text-white">
              <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
              <h1 className="mt-3 text-lg font-bold">Tautan Ulasan Tidak Ditemukan</h1>
              <p className="mt-1.5 text-xs text-emerald-100/75">
                Pastikan Anda membuka tautan ulasan yang benar dari nota pembelian resmi kami.
              </p>
              <Link
                to="/produk"
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-lime-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-lime-400"
              >
                Lihat Katalog Produk
              </Link>
            </Card>
          ) : submittedCount !== null ? (
            <Card className="border-lime-400/40 bg-[#0e2718]/90 p-8 text-center text-white">
              <CheckCircle2 className="mx-auto h-12 w-12 text-lime-400" />
              <h1 className="mt-3 text-xl font-extrabold text-white">
                Terima Kasih atas Ulasan Anda!
              </h1>
              <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-emerald-100/80">
                Sebanyak <strong className="text-lime-300">{String(submittedCount)} ulasan</strong>{' '}
                untuk Nota <strong className="font-mono text-white">{info.invoiceNumber}</strong>{' '}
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
                  ? 'Ulasan untuk Nota Ini Sudah Dikirim'
                  : info.status === 'CANCELLED'
                    ? 'Tautan Ulasan Dibatalkan'
                    : 'Masa Berlaku Tautan Ulasan Berakhir'}
              </h1>
              <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-emerald-100/75">
                {info.status === 'USED'
                  ? `Terima kasih! Ulasan untuk Nota ${info.invoiceNumber} sudah tercatat sebelumnya (tautan hanya berlaku 1 kali pengisian).`
                  : info.status === 'CANCELLED'
                    ? `Transaksi untuk Nota ${info.invoiceNumber} telah dibatalkan (Void), sehingga tautan ulasan tidak lagi aktif.`
                    : `Tautan ulasan untuk Nota ${info.invoiceNumber} telah melewati masa berlaku 7 hari.`}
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
                </div>
                <h1 className="text-xl font-extrabold text-white sm:text-2xl">
                  Bagikan Pengalaman Belanja Anda
                </h1>
                <p className="text-xs leading-relaxed text-emerald-100/80">
                  Halo <strong className="text-white">{info.customerName}</strong>, ulasan jujur
                  Anda membantu pekebun lain memilih bibit sawit dan pupuk terbaik. Tautan ini
                  berlaku 1 kali hingga{' '}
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
                {formError ? (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200"
                  >
                    {formError}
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
                        Tampilkan nama lengkap sesuai nota ({info.customerName})
                      </p>
                    </button>
                  </div>
                </div>

                {/* Product Review Cards */}
                <div className="space-y-4">
                  {info.products.map((prod) => {
                    const draft = drafts[prod.productId] ?? { rating: 5, comment: '' };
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
                          <label
                            htmlFor={`comment-${prod.productId}`}
                            className="block text-[11px] font-medium text-emerald-100/80"
                          >
                            Komentar Ulasan
                          </label>
                          <textarea
                            id={`comment-${prod.productId}`}
                            rows={3}
                            maxLength={1200}
                            placeholder="Ceritakan kondisi bibit/pupuk saat diterima, pelayanan, atau hasil di kebun Anda..."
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
                    Ulasan akan diverifikasi admin sebelum tampil di halaman produk.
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
