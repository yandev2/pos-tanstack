import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BACKUP_UPLOAD_DEFAULT_CHUNK_BYTES,
  BACKUP_UPLOAD_MAX_BYTES,
  type BackupArchiveItem,
  type BackupScheduleConfig,
  type CreateBackupInput,
  type RestoreBackupInput,
  type ScheduledBackupLastRun,
  type SystemBackupJobStatus,
  type UploadedBackupResult,
} from '@repo/contracts';
import { apiFetch, resolveApiUrl } from '@/lib/api-client';

export type {
  BackupArchiveItem,
  BackupScheduleConfig,
  ScheduledBackupLastRun,
  SystemBackupJobStatus,
  UploadedBackupResult,
};

export interface BackupsOverviewResponse {
  archives: BackupArchiveItem[];
  schedule: BackupScheduleConfig;
  jobStatus: SystemBackupJobStatus;
  lastScheduledRun: ScheduledBackupLastRun | null;
}

export const backupQueryKeys = {
  all: ['admin', 'backups'] as const,
};

export function getBackupDownloadUrl(fileName: string): string {
  return resolveApiUrl(`/api/backups/${encodeURIComponent(fileName)}/download`);
}

export function useBackupsQuery() {
  return useQuery({
    queryKey: backupQueryKeys.all,
    queryFn: () => apiFetch<BackupsOverviewResponse>('/api/backups'),
    refetchInterval: (query) =>
      query.state.data?.jobStatus?.status === 'processing' ? 2000 : false,
  });
}

export function useCreateBackupMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateBackupInput) =>
      apiFetch<{ queued: boolean; mode: 'db_only' | 'full'; message: string }>('/api/backups', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: backupQueryKeys.all });
    },
  });
}

export function useUpdateBackupScheduleMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: BackupScheduleConfig) =>
      apiFetch<BackupScheduleConfig>('/api/backups/schedule', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: backupQueryKeys.all });
    },
  });
}

export function useDeleteBackupMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fileName: string) =>
      apiFetch<{ deleted: boolean }>(`/api/backups/${encodeURIComponent(fileName)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: backupQueryKeys.all });
    },
  });
}

export function useRestoreBackupMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: RestoreBackupInput) =>
      apiFetch<{ queued: boolean; restored: boolean; fileName: string; message: string }>(
        '/api/backups/restore',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      ),
    onSuccess: () => {
      void qc.invalidateQueries();
    },
  });
}

export interface BackupUploadProgress {
  phase: 'init' | 'uploading' | 'verifying';
  uploadedBytes: number;
  totalBytes: number;
  chunkIndex: number;
  totalChunks: number;
  percent: number;
  bytesPerSecond: number;
}

async function readUploadError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as {
      message?: string;
      error?: { message?: string };
    };
    if (body?.message) return body.message;
    if (body?.error?.message) return body.error.message;
  } catch {
    // ignore JSON parse failure
  }
  return `${fallback} (HTTP ${String(res.status)})`;
}

async function abortServerUploadSession(uploadId: string): Promise<void> {
  try {
    await fetch(resolveApiUrl(`/api/backups/upload/${encodeURIComponent(uploadId)}`), {
      method: 'DELETE',
      credentials: 'include',
    });
  } catch {
    // Abaikan kegagalan cleanup jaringan saat abort
  }
}

/**
 * Mengunggah berkas arsip backup eksternal (.zip) secara Resumable Chunked Upload (5 MB/chunk).
 * Mendukung berkas hingga 10 GB, auto-retry 3x per chunk untuk kegagalan jaringan/5xx,
 * progress real-time, serta pembatalan bersih melalui AbortSignal.
 */
export async function uploadBackupArchiveChunked(
  file: File,
  options: {
    onProgress?: ((progress: BackupUploadProgress) => void) | undefined;
    signal?: AbortSignal | undefined;
  } = {},
): Promise<UploadedBackupResult> {
  if (!file.name.toLowerCase().endsWith('.zip')) {
    throw new Error('Berkas backup wajib berformat .zip.');
  }
  if (file.size <= 0) {
    throw new Error('Berkas backup tidak boleh kosong (0 byte).');
  }
  if (file.size > BACKUP_UPLOAD_MAX_BYTES) {
    throw new Error(
      'Ukuran berkas melebihi batas unggah browser (10 GB). Gunakan transfer langsung server-to-server (rsync).',
    );
  }

  const chunkSizeBytes = BACKUP_UPLOAD_DEFAULT_CHUNK_BYTES;
  const totalChunks = Math.ceil(file.size / chunkSizeBytes);
  const startedAt = Date.now();

  options.onProgress?.({
    phase: 'init',
    uploadedBytes: 0,
    totalBytes: file.size,
    chunkIndex: 0,
    totalChunks,
    percent: 0,
    bytesPerSecond: 0,
  });

  const initFetchOptions: RequestInit = {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: file.name,
      totalSizeBytes: file.size,
      chunkSizeBytes,
      totalChunks,
    }),
  };
  if (options.signal) {
    initFetchOptions.signal = options.signal;
  }

  const initRes = await fetch(resolveApiUrl('/api/backups/upload/init'), initFetchOptions);

  if (!initRes.ok) {
    throw new Error(await readUploadError(initRes, 'Gagal memulai sesi unggah backup'));
  }

  const initBody = (await initRes.json()) as {
    uploadId: string;
    chunkSizeBytes: number;
    totalChunks: number;
    maxRetriesPerChunk: number;
  };
  const { uploadId, maxRetriesPerChunk } = initBody;
  const maxRetries = Math.max(1, maxRetriesPerChunk ?? 3);

  try {
    for (let idx = 0; idx < totalChunks; idx += 1) {
      if (options.signal?.aborted) {
        throw new DOMException('Unggahan dibatalkan oleh pengguna.', 'AbortError');
      }

      const start = idx * chunkSizeBytes;
      const end = Math.min(file.size, start + chunkSizeBytes);
      const chunkBlob = file.slice(start, end);

      let attempt = 0;
      while (true) {
        attempt += 1;
        try {
          const chunkFetchOptions: RequestInit = {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: chunkBlob,
          };
          if (options.signal) {
            chunkFetchOptions.signal = options.signal;
          }

          const chunkRes = await fetch(
            resolveApiUrl(
              `/api/backups/upload/${encodeURIComponent(uploadId)}/chunk/${String(idx)}`,
            ),
            chunkFetchOptions,
          );

          if (!chunkRes.ok) {
            const isRetryable =
              chunkRes.status >= 500 || chunkRes.status === 408 || chunkRes.status === 429;
            const errMsg = await readUploadError(
              chunkRes,
              `Gagal mengunggah bagian #${String(idx + 1)}`,
            );
            if (isRetryable && attempt < maxRetries) {
              await new Promise((r) => window.setTimeout(r, attempt * 1000));
              continue;
            }
            throw new Error(errMsg);
          }
          break;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            throw err;
          }
          if (attempt < maxRetries) {
            await new Promise((r) => window.setTimeout(r, attempt * 1000));
            continue;
          }
          throw err;
        }
      }

      const uploadedBytes = end;
      const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
      const percent = Math.min(98, Math.round((uploadedBytes / file.size) * 98));
      options.onProgress?.({
        phase: 'uploading',
        uploadedBytes,
        totalBytes: file.size,
        chunkIndex: idx + 1,
        totalChunks,
        percent,
        bytesPerSecond: Math.round(uploadedBytes / elapsedSec),
      });
    }

    options.onProgress?.({
      phase: 'verifying',
      uploadedBytes: file.size,
      totalBytes: file.size,
      chunkIndex: totalChunks,
      totalChunks,
      percent: 99,
      bytesPerSecond: 0,
    });

    const completeFetchOptions: RequestInit = {
      method: 'POST',
      credentials: 'include',
    };
    if (options.signal) {
      completeFetchOptions.signal = options.signal;
    }

    const completeRes = await fetch(
      resolveApiUrl(`/api/backups/upload/${encodeURIComponent(uploadId)}/complete`),
      completeFetchOptions,
    );

    if (!completeRes.ok) {
      throw new Error(await readUploadError(completeRes, 'Validasi arsip backup gagal'));
    }

    return (await completeRes.json()) as UploadedBackupResult;
  } catch (err) {
    await abortServerUploadSession(uploadId);
    throw err;
  }
}
