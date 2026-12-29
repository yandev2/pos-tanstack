import { useEffect, useRef, useState } from 'react';
import { Check, Copy, FileArchive, RefreshCw, Server, UploadCloud, X } from 'lucide-react';
import { BACKUP_UPLOAD_DEFAULT_CHUNK_BYTES } from '@repo/contracts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  uploadBackupArchiveChunked,
  type BackupUploadProgress,
  type UploadedBackupResult,
} from '@/features/backup/api';
import { copyTextToClipboard } from '@/lib/clipboard';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

const RSYNC_EXAMPLE_CMD =
  'rsync -avP ./backup-pos-full.zip deploy@IP_VPS:/var/www/pos-sawit/shared/storage/backups/';

export interface BackupUploadCardProps {
  disabled?: boolean | undefined;
  onUploaded: (result: UploadedBackupResult) => void;
  onError: (message: string) => void;
  onRefreshArchives: () => void;
}

export function BackupUploadCard({
  disabled = false,
  onUploaded,
  onError,
  onRefreshArchives,
}: BackupUploadCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState<BackupUploadProgress | null>(null);
  const [copiedRsync, setCopiedRsync] = useState(false);

  // Peringatkan pengguna bila hendak menutup/refresh tab saat unggahan multi-GB masih berjalan
  useEffect(() => {
    if (!isUploading) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isUploading]);

  const pickFile = (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.zip')) {
      onError('Berkas backup eksternal wajib berformat .zip.');
      return;
    }
    setSelectedFile(file);
  };

  const handleStartUpload = async () => {
    if (!selectedFile || isUploading) return;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsUploading(true);
    setProgress({
      phase: 'init',
      uploadedBytes: 0,
      totalBytes: selectedFile.size,
      chunkIndex: 0,
      totalChunks: Math.ceil(selectedFile.size / BACKUP_UPLOAD_DEFAULT_CHUNK_BYTES),
      percent: 0,
      bytesPerSecond: 0,
    });

    try {
      const result = await uploadBackupArchiveChunked(selectedFile, {
        signal: controller.signal,
        onProgress: (next) => setProgress(next),
      });
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onUploaded(result);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onError('Unggahan arsip backup dibatalkan. Berkas sementara di server telah dibersihkan.');
      } else {
        onError(err instanceof Error ? err.message : 'Gagal mengunggah arsip backup.');
      }
    } finally {
      abortControllerRef.current = null;
      setIsUploading(false);
      setProgress(null);
    }
  };

  const handleCancelUpload = () => {
    abortControllerRef.current?.abort();
  };

  const handleCopyRsync = async () => {
    const ok = await copyTextToClipboard(RSYNC_EXAMPLE_CMD);
    if (ok) {
      setCopiedRsync(true);
      window.setTimeout(() => setCopiedRsync(false), 2000);
    }
  };

  const estimatedChunks = selectedFile
    ? Math.ceil(selectedFile.size / BACKUP_UPLOAD_DEFAULT_CHUNK_BYTES)
    : 0;

  return (
    <Card className="flex flex-col justify-between overflow-hidden p-0">
      <div className="flex-1 space-y-4 p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <UploadCloud className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">Unggah Arsip Backup Eksternal</h2>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Impor arsip <code>.zip</code> dari server lama (maks. 10 GB) secara bertahap 5 MB/bagian
            agar aman dan hemat memori.
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,application/zip,application/x-zip-compressed"
          className="hidden"
          disabled={disabled || isUploading}
          onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
        />

        {!isUploading ? (
          <div
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-label="Pilih atau seret berkas backup .zip"
            onClick={() => {
              if (!disabled) fileInputRef.current?.click();
            }}
            onKeyDown={(e) => {
              if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (disabled) return;
              pickFile(e.dataTransfer.files?.[0] ?? null);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-5 text-center transition-colors ${
              isDragging
                ? 'border-primary bg-primary/5'
                : 'border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/35'
            } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
          >
            <FileArchive className="h-6 w-6 text-primary/80" />
            {selectedFile ? (
              <div className="mt-2 max-w-full space-y-1">
                <p
                  className="truncate text-xs font-semibold text-foreground"
                  title={selectedFile.name}
                >
                  {selectedFile.name}
                </p>
                <p className="text-[11px] tabular-nums text-muted-foreground">
                  {formatBytes(selectedFile.size)} · {estimatedChunks} bagian (5 MB/bagian)
                </p>
              </div>
            ) : (
              <div className="mt-2 space-y-0.5">
                <p className="text-xs font-medium text-foreground">
                  Klik untuk memilih atau seret arsip <code>.zip</code> ke sini
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Otomatis divalidasi (signature ZIP, anti Zip-Slip, memuat{' '}
                  <code>database.sql</code>)
                </p>
              </div>
            )}
          </div>
        ) : null}

        {/* Inline Progress Card */}
        {isUploading && progress ? (
          <div className="space-y-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-semibold text-foreground">
                  {progress.phase === 'init'
                    ? 'Menyiapkan sesi unggah & memeriksa ruang disk...'
                    : progress.phase === 'verifying'
                      ? 'Memverifikasi integritas ZIP & database.sql...'
                      : `Mengunggah bagian ${String(progress.chunkIndex)} / ${String(progress.totalChunks)}...`}
                </p>
                <p className="truncate text-[11px] tabular-nums text-muted-foreground">
                  {formatBytes(progress.uploadedBytes)} / {formatBytes(progress.totalBytes)}
                  {progress.bytesPerSecond > 0
                    ? ` · ${formatBytes(progress.bytesPerSecond)}/dtk`
                    : ''}
                </p>
              </div>
              <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-primary">
                {progress.percent}%
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary via-info to-primary transition-all duration-200 ease-out motion-reduce:transition-none"
                style={{ width: `${String(Math.max(4, progress.percent))}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[10.5px] text-muted-foreground">
                Auto-retry 3× per bagian aktif bila koneksi tersendat.
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 border-destructive/40 px-2.5 text-[11px] text-destructive hover:bg-destructive/10"
                onClick={handleCancelUpload}
              >
                <X className="h-3 w-3" />
                <span>Batalkan</span>
              </Button>
            </div>
          </div>
        ) : null}

        {/* Jalur B: Transfer Langsung Server-to-Server untuk arsip multi-GB */}
        <details className="rounded-lg bg-muted/35 px-3.5 py-2.5 text-[11px] text-muted-foreground">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-foreground">
            <Server className="h-3.5 w-3.5 text-primary" />
            <span>Arsip sangat besar (&gt; 2 GB)? Gunakan transfer langsung (rsync)</span>
          </summary>
          <div className="mt-2 space-y-2 border-t border-border/60 pt-2 leading-relaxed">
            <p>
              Transfer antar-server via <code>rsync</code> lebih cepat tanpa beban browser. Setelah
              berkas <code>.zip</code> masuk ke folder backup, klik <strong>Segarkan Daftar</strong>{' '}
              untuk melakukan Restore.
            </p>
            <div className="flex items-center justify-between gap-2 rounded border border-border bg-card px-2.5 py-1.5">
              <code className="truncate font-mono text-[10.5px] text-foreground">
                {RSYNC_EXAMPLE_CMD}
              </code>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-6 w-6 shrink-0"
                aria-label="Salin perintah rsync"
                onClick={() => void handleCopyRsync()}
              >
                {copiedRsync ? (
                  <Check className="h-3 w-3 text-success" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </Button>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-[11px]"
              onClick={onRefreshArchives}
            >
              <RefreshCw className="h-3 w-3" />
              <span>Segarkan Daftar Arsip</span>
            </Button>
          </div>
        </details>
      </div>

      {!isUploading ? (
        <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/20 px-5 py-3">
          {selectedFile ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setSelectedFile(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
            >
              Bersihkan
            </Button>
          ) : (
            <span className="text-[11px] text-muted-foreground">Belum ada berkas dipilih</span>
          )}
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            disabled={disabled || !selectedFile}
            onClick={() => void handleStartUpload()}
          >
            <UploadCloud className="h-3.5 w-3.5" />
            <span>Unggah Arsip</span>
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
