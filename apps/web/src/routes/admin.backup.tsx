import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Download, RotateCcw, Save, ShieldAlert, Trash2 } from 'lucide-react';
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
import { StatusBadge } from '@/components/shared/status-badge';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { TableRowActions } from '@/components/shared/table-row-actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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

  const pagedArchives = useMemo(() => {
    const start = (backupPage - 1) * backupPageSize;
    return filteredArchives.slice(start, start + backupPageSize);
  }, [filteredArchives, backupPage]);

  const backupColumns = useMemo<ColumnDef<PosTableFeatures, BackupArchiveItem, unknown>[]>(
    () => [
      {
        accessorKey: 'fileName',
        header: 'Nama Berkas Arsip',
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="max-w-[260px] truncate font-mono text-xs font-semibold text-foreground sm:max-w-[320px]">
              {row.original.fileName}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {new Date(row.original.createdAt).toLocaleString('id-ID')}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'mode',
        header: 'Mode',
        cell: ({ row }) => (
          <StatusBadge
            label={row.original.mode === 'full' ? 'FULL BACKUP' : 'DB ONLY'}
            tone={row.original.mode === 'full' ? 'info' : 'neutral'}
          />
        ),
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
    <div className="dms-page-enter space-y-6">
      <PageHeader
        title="Backup & Restore Atomik"
        description="Pencadangan database PostgreSQL & berkas storage, unggah arsip eksternal bertahap, jadwal otomatis WIB, serta pemulihan atomik terproteksi."
      />

      {feedback ? (
        <AutoAlert type={feedback.type} message={feedback.text} onClose={() => setFeedback(null)} />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {canManageBackup ? (
          <div className="space-y-4 lg:col-span-5">
            <Card>
              <CardHeader>
                <CardTitle>Buat Backup Manual Sekarang</CardTitle>
                <CardDescription>
                  Menghasilkan arsip ZIP berisi dump SQL PostgreSQL + manifest SHA-256.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button
                  disabled={createBackupMutation.isPending || isJobProcessing}
                  onClick={() => void handleCreateBackup('db_only')}
                >
                  {createBackupMutation.isPending || isBackupProcessing
                    ? 'Memproses...'
                    : 'Backup Database (DB Only)'}
                </Button>
                <Button
                  variant="outline"
                  disabled={createBackupMutation.isPending || isJobProcessing}
                  onClick={() => void handleCreateBackup('full')}
                >
                  {createBackupMutation.isPending || isBackupProcessing
                    ? 'Memproses...'
                    : 'Full Backup (DB + Storage)'}
                </Button>
              </CardContent>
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

            <Card>
              <CardHeader>
                <CardTitle>Jadwal Backup Otomatis</CardTitle>
                <CardDescription>
                  Disimpan di tabel <code>system_kv_settings</code> dan dievaluasi setiap 5 menit
                  (WIB) oleh worker agar berjalan tepat pada hari &amp; jam yang dikonfigurasi.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleSaveSchedule(e)} className="space-y-3">
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={effectiveSchedule.enabled}
                      onChange={(e) =>
                        setScheduleDraft({ ...effectiveSchedule, enabled: e.target.checked })
                      }
                    />
                    Aktifkan Backup Terjadwal Otomatis
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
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
                    <div className="space-y-1">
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
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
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
                    <div className="space-y-1">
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
                    <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                      <div>
                        Jadwal aktif:{' '}
                        <span className="font-semibold text-foreground">
                          {effectiveSchedule.frequency === 'weekly'
                            ? 'Setiap Minggu'
                            : 'Setiap Hari'}{' '}
                          pukul {effectiveSchedule.timeWib} WIB
                        </span>{' '}
                        ({effectiveSchedule.mode === 'full' ? 'Full Backup' : 'Database Only'},
                        retensi {effectiveSchedule.retentionDays} hari).
                      </div>
                      {backupsQuery.data?.lastScheduledRun ? (
                        <div className="mt-1 truncate">
                          Terakhir jalan otomatis:{' '}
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

                  <Button
                    type="submit"
                    size="sm"
                    className="gap-1.5"
                    disabled={updateScheduleMutation.isPending}
                  >
                    <Save className="h-4 w-4" />
                    Simpan Jadwal
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        ) : null}

        <Card className={canManageBackup ? 'lg:col-span-7' : 'lg:col-span-12'}>
          <CardHeader>
            <CardTitle>Daftar Arsip Backup Tersedia</CardTitle>
            <CardDescription>
              Unduh salinan lokal, hapus arsip lama, atau lakukan Restore Atomik.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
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
              page={backupPage}
              limit={backupPageSize}
              total={filteredArchives.length}
              onPageChange={setBackupPage}
            />
          </CardContent>
        </Card>
      </div>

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
