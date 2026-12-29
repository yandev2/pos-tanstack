import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Clock,
  Database,
  Download,
  HardDrive,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  PERMISSION,
  USER_ROLE,
  type AuthUser,
  type BackupArchiveItem,
  type BackupScheduleConfig,
} from '@repo/contracts';
import { AutoAlert } from '@/components/shared/auto-alert';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { JobProgressCard } from '@/components/shared/job-progress-card';
import { PageHeader } from '@/components/shared/page-header';
import { ServerDataTable, type PosTableFeatures } from '@/components/shared/server-data-table';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { TableRowActions } from '@/components/shared/table-row-actions';
import { Switch } from '@/components/ui';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { TimePicker } from '@/components/ui/time-picker';
import {
  getBackupDownloadUrl,
  useBackupsQuery,
  useCreateBackupMutation,
  useDeleteBackupMutation,
  useRestoreBackupMutation,
  useUpdateBackupScheduleMutation,
} from '@/features/backup/api';
import { BackupUploadCard } from '@/features/backup/components/backup-upload-card';
import { apiFetch } from '@/lib/api-client';

export const Route = createFileRoute('/admin/backup')({
  component: AdminBackupPage,
});

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

interface RestoreDialogProps {
  fileName: string | null;
  isLoading: boolean;
  onClose: () => void;
  onConfirm: (fileName: string, currentPassword: string) => Promise<void>;
}

function AtomicRestoreDialog({ fileName, isLoading, onClose, onConfirm }: RestoreDialogProps) {
  const [password, setPassword] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (fileName) {
      setPassword('');
      setErrMsg(null);
    }
  }, [fileName]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!fileName) return;
    if (!password) {
      setErrMsg('Kata sandi akun Super Admin wajib diisi.');
      return;
    }
    setErrMsg(null);
    try {
      await onConfirm(fileName, password);
      onClose();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Restore gagal dijalankan.');
    }
  };

  return (
    <FormDialog
      open={Boolean(fileName)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Konfirmasi Restore Atomik"
      description={fileName ? `Arsip target: ${fileName}` : undefined}
      widthClassName="max-w-md"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Operasi ini menjalankan transaksi pemulihan atomik (otomatis rollback bila terjadi
            galat) serta memvalidasi seluruh entri ZIP anti Zip-Slip. Masukkan kata sandi Super
            Admin Anda untuk melanjutkan.
          </span>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="restore-password">Kata Sandi Super Admin Saat Ini</Label>
          <Input
            id="restore-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Masukkan kata sandi verifikasi..."
            autoComplete="current-password"
            required
          />
        </div>

        {errMsg ? <p className="text-xs text-destructive">{errMsg}</p> : null}

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
            Batal
          </Button>
          <Button type="submit" variant="destructive" disabled={isLoading}>
            {isLoading ? 'Menjalankan Restore...' : 'Jalankan Restore Atomik'}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}

function AdminBackupPage() {
  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ user: AuthUser }>('/api/auth/me'),
    retry: false,
  });

  const user = meQuery.data?.user;
  const userPermissions = new Set(user?.permissions ?? []);
  const isSuperadmin = user?.role === USER_ROLE.Superadmin;
  const canManageBackup = isSuperadmin || userPermissions.has(PERMISSION.BackupManage);
  const canRestoreBackup = isSuperadmin || userPermissions.has(PERMISSION.BackupRestore);
  const canViewBackup = canManageBackup || canRestoreBackup;

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<string | null>(null);
  const [dismissedJobErrorAt, setDismissedJobErrorAt] = useState<string | null>(null);

  const backupsQuery = useBackupsQuery();
  const createBackupMutation = useCreateBackupMutation();
  const updateScheduleMutation = useUpdateBackupScheduleMutation();
  const deleteBackupMutation = useDeleteBackupMutation();
  const restoreBackupMutation = useRestoreBackupMutation();

  const [scheduleDraft, setScheduleDraft] = useState<BackupScheduleConfig | null>(null);
  const effectiveSchedule: BackupScheduleConfig = scheduleDraft ??
    backupsQuery.data?.schedule ?? {
      enabled: false,
      frequency: 'daily',
      timeWib: '02:30',
      mode: 'db_only',
      retentionDays: 14,
    };

  const jobStatus = backupsQuery.data?.jobStatus;
  const isJobProcessing = jobStatus?.status === 'processing';
  const isBackupProcessing = isJobProcessing && jobStatus?.type === 'backup';
  const isRestoreProcessing = isJobProcessing && jobStatus?.type === 'restore';

  // Deteksi transisi background job (processing -> completed/failed) untuk menampilkan notifikasi akurat
  const prevJobStatusRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    const prev = prevJobStatusRef.current;
    const curr = jobStatus?.status;
    if (prev === 'processing' && curr === 'completed') {
      setFeedback({
        type: 'success',
        text:
          jobStatus?.type === 'restore'
            ? `Restore atomik dari arsip ${jobStatus.fileName ?? ''} berhasil diselesaikan.`
            : `Arsip backup ${jobStatus?.fileName ?? ''} selesai dibuat dan siap digunakan.`,
      });
    } else if (prev === 'processing' && curr === 'failed') {
      setFeedback({
        type: 'error',
        text: jobStatus?.error ?? 'Proses background backup/restore mengalami kegagalan.',
      });
    }
    prevJobStatusRef.current = curr;
  }, [jobStatus?.status, jobStatus?.type, jobStatus?.fileName, jobStatus?.error]);

  const handleCreateBackup = async (mode: 'db_only' | 'full') => {
    setFeedback(null);
    try {
      await createBackupMutation.mutateAsync({ mode });
      void backupsQuery.refetch();
      setFeedback({
        type: 'success',
        text: `Backup (${mode === 'full' ? 'Full Backup' : 'DB Only'}) dijadwalkan di background queue.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuat backup.',
      });
    }
  };

  const handleSaveSchedule = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const saved = await updateScheduleMutation.mutateAsync(effectiveSchedule);
      setScheduleDraft(saved);
      setFeedback({
        type: 'success',
        text: 'Jadwal backup otomatis berhasil disimpan.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan jadwal backup.',
      });
    }
  };

  const archives = useMemo(() => backupsQuery.data?.archives ?? [], [backupsQuery.data?.archives]);

  const [backupSearch, setBackupSearch] = useState('');
  const [backupModeFilter, setBackupModeFilter] = useState<'' | 'db_only' | 'full'>('');
  const [backupPage, setBackupPage] = useState(1);
  const backupPageSize = 10;

  const filteredArchives = useMemo(() => {
    const term = backupSearch.trim().toLowerCase();
    return archives.filter((arc) => {
      if (backupModeFilter && arc.mode !== backupModeFilter) return false;
      if (term && !arc.fileName.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [archives, backupSearch, backupModeFilter]);

  const totalBackupPages = Math.max(1, Math.ceil(filteredArchives.length / backupPageSize));
  const safeBackupPage = Math.min(backupPage, totalBackupPages);

  const pagedArchives = useMemo(() => {
    const start = (safeBackupPage - 1) * backupPageSize;
    return filteredArchives.slice(start, start + backupPageSize);
  }, [filteredArchives, safeBackupPage]);

  const backupColumns = useMemo<ColumnDef<PosTableFeatures, BackupArchiveItem, unknown>[]>(
    () => [
      {
        accessorKey: 'fileName',
        header: 'Nama Berkas Arsip',
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="truncate font-mono text-xs font-semibold text-foreground">
              {row.original.fileName}
            </div>
            <div className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
              {new Date(row.original.createdAt).toLocaleString('id-ID', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'mode',
        header: 'Mode',
        cell: ({ row }) => {
          const isFull = row.original.mode === 'full';
          return (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-foreground">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${isFull ? 'bg-info' : 'bg-primary'}`}
              />
              {isFull ? 'Full Backup' : 'DB Only'}
            </span>
          );
        },
      },
      {
        accessorKey: 'sizeBytes',
        header: 'Ukuran',
        cell: ({ row }) => (
          <span className="text-xs font-medium tabular-nums text-muted-foreground">
            {formatBytes(row.original.sizeBytes)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="block text-right">Aksi</span>,
        cell: ({ row }) => (
          <TableRowActions
            className="w-full"
            actions={[
              {
                key: 'download',
                label: 'Unduh arsip backup',
                icon: Download,
                tone: 'primary',
                hidden: !canManageBackup,
                href: getBackupDownloadUrl(row.original.fileName),
              },
              {
                key: 'restore',
                label: 'Restore Atomik',
                icon: RotateCcw,
                tone: 'warning',
                hidden: !canRestoreBackup,
                disabled: isJobProcessing,
                onClick: () => setRestoreTarget(row.original.fileName),
              },
              {
                key: 'delete',
                label: `Hapus ${row.original.fileName}`,
                icon: Trash2,
                tone: 'danger',
                hidden: !canManageBackup,
                disabled: isJobProcessing,
                onClick: () => setDeleteTarget(row.original.fileName),
              },
            ]}
          />
        ),
      },
    ],
    [canManageBackup, canRestoreBackup, isJobProcessing],
  );

  if (!canViewBackup && !meQuery.isPending) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Backup & Restore Atomik"
          description="Pencadangan database PostgreSQL, penyimpanan lokal, jadwal otomatis WIB, serta pemulihan atomik."
        />
        <AutoAlert
          type="error"
          message="Anda tidak memiliki izin untuk mengakses modul Backup & Restore."
          durationMs={0}
        />
      </div>
    );
  }

  return (
    <div className="dms-page-enter space-y-5">
      <PageHeader
        title="Backup & Restore Atomik"
        description="Pencadangan database PostgreSQL & berkas storage, jadwal otomatis WIB, serta pemulihan atomik terproteksi."
        actions={
          canManageBackup ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={createBackupMutation.isPending || isJobProcessing}
                onClick={() => void handleCreateBackup('full')}
              >
                <HardDrive className="h-3.5 w-3.5" />
                {createBackupMutation.isPending || isBackupProcessing
                  ? 'Memproses...'
                  : 'Full Backup'}
              </Button>
              <Button
                size="sm"
                disabled={createBackupMutation.isPending || isJobProcessing}
                onClick={() => void handleCreateBackup('db_only')}
              >
                <Database className="h-3.5 w-3.5" />
                {createBackupMutation.isPending || isBackupProcessing
                  ? 'Memproses...'
                  : 'Backup Database'}
              </Button>
            </div>
          ) : undefined
        }
      />

      {feedback ? (
        <AutoAlert type={feedback.type} message={feedback.text} onClose={() => setFeedback(null)} />
      ) : null}

      {isJobProcessing && jobStatus ? (
        <JobProgressCard
          title={
            isRestoreProcessing
              ? `Sedang Memproses Restore (${jobStatus.fileName ?? ''})`
              : 'Sedang Memproses Backup Sistem'
          }
          stage={jobStatus.stage || 'Memproses di background queue...'}
          progress={jobStatus.progress || 15}
        />
      ) : null}

      {!isJobProcessing &&
      jobStatus?.status === 'failed' &&
      jobStatus.error &&
      dismissedJobErrorAt !== jobStatus.updatedAt ? (
        <AutoAlert
          type="error"
          title={
            jobStatus.type === 'restore'
              ? `Restore Atomik Gagal (${jobStatus.fileName ?? 'arsip'})`
              : 'Pembuatan Backup Gagal'
          }
          message={jobStatus.error}
          durationMs={0}
          onClose={() => setDismissedJobErrorAt(jobStatus.updatedAt)}
        />
      ) : null}

      {/* Bagian Utama (Full Width): Daftar Arsip Backup */}
      <div className="space-y-3">
        <TableFilterBar
          searchValue={backupSearch}
          onSearchChange={(val) => {
            setBackupSearch(val);
            setBackupPage(1);
          }}
          searchPlaceholder="Cari nama berkas arsip backup..."
          activeFilterCount={(backupSearch.trim() ? 1 : 0) + (backupModeFilter ? 1 : 0)}
          onReset={() => {
            setBackupSearch('');
            setBackupModeFilter('');
            setBackupPage(1);
          }}
          resultSummary={`${String(filteredArchives.length)} dari ${String(archives.length)} arsip`}
          filterModalTitle="Filter Arsip Backup"
          filterModalDescription="Saring daftar arsip cadangan berdasarkan mode pencadangan."
          filterModalCount={backupModeFilter ? 1 : 0}
          filterModalWidthClassName="max-w-md"
          onResetModalFilters={() => {
            setBackupModeFilter('');
            setBackupPage(1);
          }}
          filterModalContent={
            <div className="space-y-1.5">
              <Label htmlFor="filter-backup-mode">Mode Backup</Label>
              <Select
                id="filter-backup-mode"
                value={backupModeFilter}
                onChange={(e) => {
                  setBackupModeFilter(e.target.value as '' | 'db_only' | 'full');
                  setBackupPage(1);
                }}
              >
                <option value="">Semua Mode</option>
                <option value="db_only">Database Only</option>
                <option value="full">Full Backup</option>
              </Select>
            </div>
          }
        />

        {backupsQuery.isError ? (
          <AutoAlert type="error" message={backupsQuery.error.message} />
        ) : null}

        <ServerDataTable
          caption="Daftar Arsip Backup Tersedia"
          columns={backupColumns}
          data={pagedArchives}
          isLoading={backupsQuery.isPending}
          emptyMessage={
            archives.length === 0
              ? 'Belum ada arsip backup tersimpan.'
              : 'Tidak ada arsip backup yang sesuai filter.'
          }
          page={safeBackupPage}
          limit={backupPageSize}
          total={filteredArchives.length}
          onPageChange={setBackupPage}
        />
      </div>

      {/* Bagian Bawah (Seimbang 2 Kolom): Jadwal Otomatis & Unggah Arsip Eksternal */}
      {canManageBackup ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="flex flex-col justify-between overflow-hidden p-0">
            <form onSubmit={(e) => void handleSaveSchedule(e)} className="flex h-full flex-col">
              <div className="flex-1 space-y-4 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-primary" />
                      <h2 className="text-sm font-semibold text-foreground">
                        Jadwal Backup Otomatis
                      </h2>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Worker memeriksa jadwal otomatis setiap 5 menit (WIB) untuk membuat cadangan
                      rutin tanpa intervensi manual.
                    </p>
                  </div>
                  <Switch
                    checked={effectiveSchedule.enabled}
                    onCheckedChange={(next) =>
                      setScheduleDraft({ ...effectiveSchedule, enabled: next })
                    }
                    aria-label="Aktifkan backup terjadwal otomatis"
                  />
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="bk-freq">Frekuensi</Label>
                    <Select
                      id="bk-freq"
                      value={effectiveSchedule.frequency}
                      onChange={(e) =>
                        setScheduleDraft({
                          ...effectiveSchedule,
                          frequency: e.target.value as 'daily' | 'weekly',
                        })
                      }
                    >
                      <option value="daily">Harian</option>
                      <option value="weekly">Mingguan (Minggu)</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="bk-time">Jam (WIB)</Label>
                    <TimePicker
                      id="bk-time"
                      aria-label="Jam backup otomatis (WIB)"
                      value={effectiveSchedule.timeWib}
                      onChange={(nextTime) =>
                        setScheduleDraft({ ...effectiveSchedule, timeWib: nextTime })
                      }
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="bk-mode">Mode Arsip</Label>
                    <Select
                      id="bk-mode"
                      value={effectiveSchedule.mode}
                      onChange={(e) =>
                        setScheduleDraft({
                          ...effectiveSchedule,
                          mode: e.target.value as 'db_only' | 'full',
                        })
                      }
                    >
                      <option value="db_only">Database Only</option>
                      <option value="full">Full (DB + Berkas)</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="bk-ret">Retensi (Hari)</Label>
                    <Input
                      id="bk-ret"
                      type="number"
                      min={1}
                      max={365}
                      value={effectiveSchedule.retentionDays}
                      onChange={(e) =>
                        setScheduleDraft({
                          ...effectiveSchedule,
                          retentionDays: Number(e.target.value) || 14,
                        })
                      }
                    />
                  </div>
                </div>

                {effectiveSchedule.enabled ? (
                  <div className="rounded-lg bg-muted/40 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                    <div>
                      Aktif:{' '}
                      <span className="font-medium text-foreground">
                        {effectiveSchedule.frequency === 'weekly'
                          ? 'Setiap Minggu'
                          : 'Setiap Hari'}{' '}
                        pukul {effectiveSchedule.timeWib} WIB
                      </span>{' '}
                      · {effectiveSchedule.mode === 'full' ? 'Full Backup' : 'DB Only'} · retensi{' '}
                      {effectiveSchedule.retentionDays} hari.
                    </div>
                    {backupsQuery.data?.lastScheduledRun ? (
                      <div className="mt-1 truncate">
                        Terakhir jalan:{' '}
                        <span className="font-medium text-foreground">
                          {new Date(backupsQuery.data.lastScheduledRun.executedAt).toLocaleString(
                            'id-ID',
                            { timeZone: 'Asia/Jakarta' },
                          )}{' '}
                          WIB
                        </span>{' '}
                        ({backupsQuery.data.lastScheduledRun.fileName})
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/20 px-5 py-3">
                <span className="text-[11px] text-muted-foreground">
                  Status:{' '}
                  <strong className="font-medium text-foreground">
                    {effectiveSchedule.enabled ? 'Aktif' : 'Nonaktif'}
                  </strong>
                </span>
                <Button
                  type="submit"
                  size="sm"
                  className="gap-1.5"
                  disabled={updateScheduleMutation.isPending}
                >
                  <Save className="h-3.5 w-3.5" />
                  Simpan Jadwal
                </Button>
              </div>
            </form>
          </Card>

          <BackupUploadCard
            disabled={isJobProcessing}
            onUploaded={(res) => {
              void backupsQuery.refetch();
              setFeedback({
                type: 'success',
                text: `Arsip eksternal ${res.fileName} (${res.mode === 'full' ? 'Full Backup' : 'DB Only'}, ${formatBytes(res.sizeBytes)}) berhasil diunggah & terverifikasi. Siap di-restore dari daftar arsip.`,
              });
            }}
            onError={(msg) => setFeedback({ type: 'error', text: msg })}
            onRefreshArchives={() => {
              void backupsQuery.refetch();
            }}
          />
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Hapus Arsip Backup?"
        description={`Berkas backup "${deleteTarget ?? ''}" akan dihapus permanen dari penyimpanan server.`}
        confirmLabel="Hapus Permanen"
        destructive
        isLoading={deleteBackupMutation.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteBackupMutation.mutateAsync(deleteTarget);
            setFeedback({ type: 'success', text: `Arsip ${deleteTarget} berhasil dihapus.` });
          } catch (err) {
            setFeedback({
              type: 'error',
              text: err instanceof Error ? err.message : 'Gagal menghapus arsip.',
            });
          } finally {
            setDeleteTarget(null);
          }
        }}
      />

      <AtomicRestoreDialog
        fileName={restoreTarget}
        isLoading={restoreBackupMutation.isPending}
        onClose={() => setRestoreTarget(null)}
        onConfirm={async (fileName, currentPassword) => {
          const res = await restoreBackupMutation.mutateAsync({ fileName, currentPassword });
          void backupsQuery.refetch();
          setFeedback({ type: 'success', text: res.message });
        }}
      />
    </div>
  );
}
