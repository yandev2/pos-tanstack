import {
  ALL_EXPORT_MODULES,
  EXPORT_JOB_STATUS,
  EXPORT_MODULE_CATALOG,
  EXPORT_RETENTION_DAYS,
  type ExportModule,
} from '@repo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
  CheckSquare,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Square,
  Trash2,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { AlertBanner, Badge, Button, Card, DatePicker, Label } from '@/components/ui';
import { ApiClientError, apiFetch, resolveApiUrl } from '@/lib/api-client';

interface ExportJobRow {
  readonly id: string;
  readonly jobNumber: string;
  readonly modules: readonly ExportModule[];
  readonly includeAllModules: boolean;
  readonly dateFrom: string | null;
  readonly dateTo: string | null;
  readonly status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'EXPIRED';
  readonly totalRows: number;
  readonly fileName: string;
  readonly fileSizeBytes: number | null;
  readonly errorMessage: string | null;
  readonly createdByName: string | null;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly expiresAt: string | null;
  readonly expiredAt: string | null;
  readonly createdAt: string;
}

const MODULE_LABEL_MAP: Record<string, string> = Object.fromEntries(
  EXPORT_MODULE_CATALOG.map((m) => [m.key, m.sheetName]),
);

function formatFileSize(bytes: number | null): string {
  if (bytes === null || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRetentionRemaining(expiresAtIso: string | null, status: string): string {
  if (status === EXPORT_JOB_STATUS.Expired) return 'Sudah dihapus (>7 hari)';
  if (!expiresAtIso) return `Maks. ${EXPORT_RETENTION_DAYS} hari`;
  const diffMs = new Date(expiresAtIso).getTime() - Date.now();
  if (diffMs <= 0) return 'Kedaluwarsa';
  const totalHours = Math.floor(diffMs / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days >= 1) return `Sisa ${days} hari ${hours} jam`;
  return `Sisa ${Math.max(1, totalHours)} jam`;
}

export const Route = createFileRoute('/admin/export-laporan')({
  component: AdminExportReportsPage,
});

function AdminExportReportsPage() {
  const queryClient = useQueryClient();
  const [selectedModules, setSelectedModules] = useState<ExportModule[]>([...ALL_EXPORT_MODULES]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [detailTarget, setDetailTarget] = useState<ExportJobRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExportJobRow | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  const exportsQuery = useQuery({
    queryKey: ['report-exports'],
    queryFn: () => apiFetch<{ items: ExportJobRow[] }>('/api/reports/exports'),
    refetchInterval: (query) => {
      const items = query.state.data?.items ?? [];
      const hasPending = items.some(
        (j) => j.status === EXPORT_JOB_STATUS.Queued || j.status === EXPORT_JOB_STATUS.Processing,
      );
      return hasPending ? 2500 : false;
    },
  });

  const enqueueMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ item: ExportJobRow }>('/api/reports/exports', {
        method: 'POST',
        body: JSON.stringify({
          modules: selectedModules,
          dateFrom: dateFrom.trim() || null,
          dateTo: dateTo.trim() || null,
        }),
      }),
    onSuccess: async (res) => {
      setFeedback({
        tone: 'success',
        msg: `Export ${res.item.jobNumber} masuk antrean latar belakang. File akan muncul di riwayat setelah selesai.`,
      });
      await queryClient.invalidateQueries({ queryKey: ['report-exports'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal membuat antrean export laporan.',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/reports/exports/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteTarget(null);
      setFeedback({ tone: 'success', msg: 'Riwayat dan file export telah dihapus.' });
      await queryClient.invalidateQueries({ queryKey: ['report-exports'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menghapus riwayat export.',
      });
    },
  });

  const toggleModule = (mod: ExportModule) => {
    setSelectedModules((prev) =>
      prev.includes(mod) ? prev.filter((item) => item !== mod) : [...prev, mod],
    );
  };

  const allSelected = selectedModules.length === ALL_EXPORT_MODULES.length;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (selectedModules.length === 0) {
      setFeedback({ tone: 'danger', msg: 'Pilih minimal 1 modul data untuk di-export.' });
      return;
    }
    enqueueMutation.mutate();
  };

  const handleDownload = async (job: ExportJobRow) => {
    setDownloadingId(job.id);
    try {
      const res = await fetch(resolveApiUrl(`/api/reports/exports/${job.id}/download`), {
        credentials: 'include',
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new ApiClientError(
          res.status,
          'DOWNLOAD_FAILED',
          body?.message ?? 'Gagal mengunduh file export.',
        );
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = job.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal mengunduh file export.',
      });
      await queryClient.invalidateQueries({ queryKey: ['report-exports'] });
    } finally {
      setDownloadingId(null);
    }
  };

  const jobs = exportsQuery.data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Export Laporan Multi-Sheet"
        description={`Buat rekap data operasional lengkap ke Excel (.xlsx) di latar belakang. File hasil export disimpan selama ${EXPORT_RETENTION_DAYS} hari sebelum dihapus otomatis.`}
      />

      {feedback ? (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.msg}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      <Card className="p-4">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Pilih Modul Data Export ({selectedModules.length} / {ALL_EXPORT_MODULES.length}{' '}
                Sheet)
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Setiap file Excel otomatis menyertakan sheet Ringkasan Eksekutif (KPI Omzet,
                Keuntungan, Valuasi Stok, Kerugian &amp; Top 5 Produk) plus 1 sheet terformat siap
                cetak + Grand Total untuk tiap modul terpilih.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedModules(allSelected ? [] : [...ALL_EXPORT_MODULES])}
              >
                {allSelected ? (
                  <>
                    <Square className="h-3.5 w-3.5" />
                    Kosongkan Pilihan
                  </>
                ) : (
                  <>
                    <CheckSquare className="h-3.5 w-3.5" />
                    Pilih Semua Modul
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {EXPORT_MODULE_CATALOG.map((mod) => {
              const checked = selectedModules.includes(mod.key);
              return (
                <button
                  key={mod.key}
                  type="button"
                  onClick={() => toggleModule(mod.key)}
                  className={`flex flex-col items-start rounded-lg border p-3 text-left transition-all ${
                    checked
                      ? 'border-primary bg-primary/8 shadow-2xs'
                      : 'border-border bg-card hover:bg-muted/40'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">{mod.label}</span>
                    {checked ? (
                      <CheckSquare className="h-4 w-4 shrink-0 text-primary" />
                    ) : (
                      <Square className="h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {mod.description}
                  </p>
                  <span className="mt-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    {mod.supportsDateRange ? 'Mengikuti Filter Tanggal' : 'Seluruh Data Master'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-44 space-y-1">
                <Label htmlFor="exp-from">Dari Tanggal (Opsional)</Label>
                <DatePicker id="exp-from" value={dateFrom} onChange={setDateFrom} />
              </div>
              <div className="w-44 space-y-1">
                <Label htmlFor="exp-to">Sampai Tanggal (Opsional)</Label>
                <DatePicker id="exp-to" value={dateTo} onChange={setDateTo} />
              </div>
              {dateFrom || dateTo ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                >
                  Reset Tanggal
                </Button>
              ) : null}
            </div>

            <Button
              type="submit"
              size="sm"
              disabled={enqueueMutation.isPending || selectedModules.length === 0}
            >
              {enqueueMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5" />
              )}
              {enqueueMutation.isPending ? 'Mengirim Antrean...' : 'Mulai Export (Latar Belakang)'}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Riwayat Export Laporan</h2>
            <p className="text-[11px] text-muted-foreground">
              Menampilkan daftar proses export terbaru beserta tautan unduhan (retensi otomatis{' '}
              {EXPORT_RETENTION_DAYS} hari).
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void exportsQuery.refetch()}
            disabled={exportsQuery.isFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${exportsQuery.isFetching ? 'animate-spin' : ''}`} />
            Muat Ulang
          </Button>
        </div>

        <div className="dms-table-wrapper rounded-lg border border-border">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="whitespace-nowrap px-3.5 py-2.5">Kode &amp; Tanggal</th>
                <th className="whitespace-nowrap px-3.5 py-2.5">Modul</th>
                <th className="whitespace-nowrap px-3.5 py-2.5">Pembuat</th>
                <th className="whitespace-nowrap px-3.5 py-2.5">Status</th>
                <th className="whitespace-nowrap px-3.5 py-2.5">Hasil &amp; Retensi</th>
                <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {exportsQuery.isLoading ? (
                <tr>
                  <td colSpan={6} className="px-3.5 py-8 text-center text-muted-foreground">
                    Memuat riwayat export laporan...
                  </td>
                </tr>
              ) : jobs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3.5 py-8 text-center text-muted-foreground">
                    Belum ada riwayat export laporan.
                  </td>
                </tr>
              ) : (
                jobs.map((job) => {
                  const isRunning =
                    job.status === EXPORT_JOB_STATUS.Queued ||
                    job.status === EXPORT_JOB_STATUS.Processing;
                  const isReady = job.status === EXPORT_JOB_STATUS.Completed;

                  return (
                    <tr key={job.id} className="transition-colors hover:bg-muted/40">
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <div className="font-mono text-[11px] font-semibold text-foreground">
                          {job.jobNumber}
                        </div>
                        <div className="text-[10.5px] text-muted-foreground">
                          {formatDateTime(job.createdAt)}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        {job.includeAllModules ? (
                          <Badge tone="success">Semua Modul ({job.modules.length})</Badge>
                        ) : (
                          <Badge tone="neutral">{job.modules.length} Modul Terpilih</Badge>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-foreground">
                        {job.createdByName ?? 'Sistem'}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        {job.status === EXPORT_JOB_STATUS.Completed ? (
                          <Badge tone="success">Selesai</Badge>
                        ) : job.status === EXPORT_JOB_STATUS.Processing ? (
                          <Badge tone="warning">
                            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                            Memproses
                          </Badge>
                        ) : job.status === EXPORT_JOB_STATUS.Queued ? (
                          <Badge tone="neutral">
                            <Clock className="mr-1 h-3 w-3" />
                            Antrean
                          </Badge>
                        ) : job.status === EXPORT_JOB_STATUS.Expired ? (
                          <Badge tone="neutral">Kedaluwarsa</Badge>
                        ) : (
                          <Badge tone="danger">Gagal</Badge>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-[11px] text-muted-foreground">
                        {isReady ? (
                          <span>
                            {job.totalRows.toLocaleString('id-ID')} baris ·{' '}
                            {formatFileSize(job.fileSizeBytes)} ·{' '}
                            <span className="text-foreground font-medium">
                              {formatRetentionRemaining(job.expiresAt, job.status)}
                            </span>
                          </span>
                        ) : job.status === EXPORT_JOB_STATUS.Expired ? (
                          <span>Dihapus otomatis (&gt;{EXPORT_RETENTION_DAYS} hari)</span>
                        ) : job.status === EXPORT_JOB_STATUS.Failed ? (
                          <span className="text-destructive">
                            Proses export gagal — klik Detail untuk info
                          </span>
                        ) : (
                          <span>Sedang disiapkan di latar belakang...</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isReady ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={downloadingId === job.id}
                              onClick={() => void handleDownload(job)}
                            >
                              {downloadingId === job.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                              Download
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setDetailTarget(job)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Detail
                          </Button>
                          {!isRunning ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => setDeleteTarget(job)}
                              aria-label="Hapus riwayat export"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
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
      </Card>

      <FormDialog
        open={detailTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDetailTarget(null);
        }}
        title={detailTarget ? `Detail Export ${detailTarget.jobNumber}` : 'Detail Export'}
        description="Informasi lengkap modul sheet, filter tanggal, ukuran file, dan masa retensi."
        widthClassName="max-w-lg"
      >
        {detailTarget ? (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/30 p-3">
              <div>
                <div className="text-[11px] text-muted-foreground">Nama File</div>
                <div className="mt-0.5 break-all font-mono font-medium text-foreground">
                  {detailTarget.fileName}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">Pembuat</div>
                <div className="mt-0.5 font-medium text-foreground">
                  {detailTarget.createdByName ?? 'Sistem'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">Rentang Tanggal Filter</div>
                <div className="mt-0.5 font-medium text-foreground">
                  {detailTarget.dateFrom && detailTarget.dateTo
                    ? `${detailTarget.dateFrom} s/d ${detailTarget.dateTo}`
                    : detailTarget.dateFrom
                      ? `Mulai ${detailTarget.dateFrom}`
                      : detailTarget.dateTo
                        ? `Sampai ${detailTarget.dateTo}`
                        : 'Semua Periode'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">Total Baris &amp; Ukuran</div>
                <div className="mt-0.5 font-medium text-foreground">
                  {detailTarget.totalRows.toLocaleString('id-ID')} baris ·{' '}
                  {formatFileSize(detailTarget.fileSizeBytes)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">Selesai Dibuat</div>
                <div className="mt-0.5 text-foreground">
                  {formatDateTime(detailTarget.completedAt)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">Batas Retensi (7 Hari)</div>
                <div className="mt-0.5 text-foreground">
                  {detailTarget.expiresAt ? formatDateTime(detailTarget.expiresAt) : '—'}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-muted-foreground">
                Sheet Modul yang Diekspor
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="success">Ringkasan Eksekutif</Badge>
                {detailTarget.modules.map((m) => (
                  <Badge key={m} tone="neutral">
                    {MODULE_LABEL_MAP[m] ?? m}
                  </Badge>
                ))}
              </div>
            </div>

            {detailTarget.errorMessage ? (
              <AlertBanner tone="danger" message={detailTarget.errorMessage} />
            ) : null}

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              {detailTarget.status === EXPORT_JOB_STATUS.Completed ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={downloadingId === detailTarget.id}
                  onClick={() => void handleDownload(detailTarget)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download (.xlsx)
                </Button>
              ) : null}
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
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Hapus Riwayat Export?"
        description={`Riwayat "${deleteTarget?.jobNumber ?? ''}" beserta file Excel-nya akan dihapus permanen.`}
        confirmLabel="Hapus"
        destructive
        isLoading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
