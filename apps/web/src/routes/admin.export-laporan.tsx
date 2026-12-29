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
  Calendar,
  Check,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { AlertBanner, Badge, Button, Card, DatePicker, Label } from '@/components/ui';
import { ApiClientError, apiFetch, resolveApiUrl } from '@/lib/api-client';
import { todayIsoDate } from '@/lib/format';
import { cn } from '@/lib/utils';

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

const MASTER_EXPORT_MODULES = EXPORT_MODULE_CATALOG.filter((m) => !m.supportsDateRange);
const PERIOD_EXPORT_MODULES = EXPORT_MODULE_CATALOG.filter((m) => m.supportsDateRange);

function shiftIsoDays(baseIso: string, deltaDays: number): string {
  const dt = new Date(`${baseIso}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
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
  const hasPeriodModuleSelected = PERIOD_EXPORT_MODULES.some((m) =>
    selectedModules.includes(m.key),
  );

  const today = todayIsoDate();
  const quickPresets = [
    { id: 'all', label: 'Semua', from: '', to: '' },
    { id: '7d', label: '7 Hari', from: shiftIsoDays(today, -6), to: today },
    { id: '30d', label: '30 Hari', from: shiftIsoDays(today, -29), to: today },
    { id: 'month', label: 'Bulan Ini', from: `${today.slice(0, 7)}-01`, to: today },
  ] as const;

  const activePresetId =
    quickPresets.find((p) => p.from === dateFrom && p.to === dateTo)?.id ?? null;

  const toggleGroup = (keys: readonly ExportModule[]) => {
    const allInGroup = keys.every((k) => selectedModules.includes(k));
    if (allInGroup) {
      setSelectedModules((prev) => prev.filter((k) => !keys.includes(k)));
    } else {
      setSelectedModules((prev) => Array.from(new Set([...prev, ...keys])));
    }
  };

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

      <Card className="overflow-hidden p-0">
        <form onSubmit={handleSubmit} className="grid lg:grid-cols-12">
          {/* Kiri: Daftar Modul Data yang Dikelompokkan Secara Alami */}
          <div className="space-y-5 p-5 lg:col-span-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Pilih Data Laporan</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Sheet Ringkasan Eksekutif selalu disertakan otomatis pada setiap file Excel.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="tabular-nums text-muted-foreground">
                  {selectedModules.length} dari {ALL_EXPORT_MODULES.length} dipilih
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedModules(allSelected ? [] : [...ALL_EXPORT_MODULES])}
                  className="font-medium text-primary transition-colors hover:text-primary-hover hover:underline"
                >
                  {allSelected ? 'Kosongkan' : 'Pilih semua'}
                </button>
              </div>
            </div>

            {(
              [
                {
                  id: 'master',
                  title: 'Data Master',
                  hint: 'Seluruh data aktif',
                  items: MASTER_EXPORT_MODULES,
                },
                {
                  id: 'period',
                  title: 'Transaksi & Aktivitas',
                  hint: 'Mengikuti filter periode tanggal',
                  items: PERIOD_EXPORT_MODULES,
                },
              ] as const
            ).map((group) => {
              const groupKeys = group.items.map((m) => m.key);
              const groupAllSelected = groupKeys.every((k) => selectedModules.includes(k));
              return (
                <div key={group.id} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {group.title}
                      </h3>
                      <span className="text-[11px] text-muted-foreground/75">· {group.hint}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleGroup(groupKeys)}
                      className="text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {groupAllSelected ? 'Lepas grup' : 'Pilih grup'}
                    </button>
                  </div>

                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {group.items.map((mod) => {
                      const checked = selectedModules.includes(mod.key);
                      return (
                        <button
                          key={mod.key}
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          onClick={() => toggleModule(mod.key)}
                          className={cn(
                            'group flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors',
                            checked
                              ? 'bg-muted/65 text-foreground hover:bg-muted/85'
                              : 'bg-transparent text-muted-foreground hover:bg-muted/40 hover:text-foreground',
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors',
                              checked
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-input bg-background group-hover:border-muted-foreground/60',
                            )}
                          >
                            {checked ? <Check className="h-3 w-3 stroke-[2.5]" /> : null}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-medium leading-snug text-foreground">
                              {mod.label}
                            </span>
                            <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                              {mod.description}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Kanan: Panel Periode & Tombol Eksekusi */}
          <div className="flex flex-col justify-between gap-5 border-t border-border bg-muted/20 p-5 lg:col-span-4 lg:border-l lg:border-t-0">
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>Periode Tanggal</span>
                  <span className="font-normal text-muted-foreground">(Opsional)</span>
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {hasPeriodModuleSelected
                    ? 'Berlaku untuk modul Transaksi & Aktivitas. Kosongkan untuk mengekspor semua periode.'
                    : 'Hanya modul Data Master yang dipilih, sehingga seluruh data aktif akan diekspor.'}
                </p>
              </div>

              {/* Preset Cepat */}
              <div className="flex flex-wrap gap-1.5">
                {quickPresets.map((preset) => {
                  const isActive = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={!hasPeriodModuleSelected}
                      onClick={() => {
                        setDateFrom(preset.from);
                        setDateTo(preset.to);
                      }}
                      className={cn(
                        'rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-45',
                        isActive
                          ? 'border-foreground/20 bg-foreground text-background'
                          : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground',
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-1 xl:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="exp-from">Dari</Label>
                  <DatePicker
                    id="exp-from"
                    disabled={!hasPeriodModuleSelected}
                    value={dateFrom}
                    max={dateTo || undefined}
                    onChange={setDateFrom}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="exp-to">Sampai</Label>
                  <DatePicker
                    id="exp-to"
                    align="right"
                    disabled={!hasPeriodModuleSelected}
                    value={dateTo}
                    min={dateFrom || undefined}
                    onChange={setDateTo}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3 border-t border-border/80 pt-4">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Format berkas</span>
                <span className="font-medium text-foreground">
                  Excel (.xlsx) · {selectedModules.length + 1} sheet
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Cakupan periode</span>
                <span className="font-medium text-foreground">
                  {dateFrom && dateTo
                    ? `${dateFrom} s.d. ${dateTo}`
                    : dateFrom
                      ? `Mulai ${dateFrom}`
                      : dateTo
                        ? `Hingga ${dateTo}`
                        : 'Semua periode'}
                </span>
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={enqueueMutation.isPending || selectedModules.length === 0}
              >
                {enqueueMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4" />
                )}
                {enqueueMutation.isPending ? 'Menyiapkan Antrean...' : 'Export ke Excel'}
              </Button>
            </div>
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
