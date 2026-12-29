import { useMutation } from '@tanstack/react-query';
import { Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { ApiClientError, apiFetch, resolveApiUrl } from '@/lib/api-client';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export async function cleanupTempMediaUrl(
  deleteEndpoint: string,
  url: string | null | undefined,
): Promise<void> {
  if (!url) return;
  try {
    await apiFetch(deleteEndpoint, {
      method: 'DELETE',
      body: JSON.stringify({ url }),
    });
  } catch {
    // Cleanup terbaik-usaha: DB observer tetap menjaga integritas penyimpanan
  }
}

export interface ImageUploaderProps {
  readonly label: string;
  readonly helperText?: string;
  readonly uploadEndpoint: string;
  readonly deleteEndpoint: string;
  readonly folder?: string;
  readonly value: string | null;
  readonly onChange: (nextUrl: string | null) => void;
  readonly onUploadError?: (msg: string) => void;
  readonly onTrackTempUrl?: (url: string) => void;
  readonly compact?: boolean;
  readonly variant?: 'banner' | 'logo';
  readonly uploadButtonLabel?: string;
  readonly emptyStateLabel?: string;
}

export function ImageUploader({
  label,
  helperText,
  uploadEndpoint,
  deleteEndpoint,
  folder,
  value,
  onChange,
  onUploadError,
  onTrackTempUrl,
  compact = false,
  variant = 'banner',
  uploadButtonLabel = 'Ganti Gambar',
  emptyStateLabel = 'Unggah Gambar',
}: ImageUploaderProps) {
  const inputId = useId();
  const [uploadError, setUploadError] = useState<string | null>(null);
  const sessionTempUrlsRef = useRef<Set<string>>(new Set());

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      if (folder) {
        fd.append('folder', folder);
      }
      fd.append('file', file);
      return apiFetch<{ url: string }>(uploadEndpoint, {
        method: 'POST',
        body: fd,
      });
    },
    onSuccess: (res) => {
      setUploadError(null);
      const prevUrl = value;
      sessionTempUrlsRef.current.add(res.url);
      onTrackTempUrl?.(res.url);
      onChange(res.url);

      if (prevUrl && prevUrl !== res.url && sessionTempUrlsRef.current.has(prevUrl)) {
        sessionTempUrlsRef.current.delete(prevUrl);
        void cleanupTempMediaUrl(deleteEndpoint, prevUrl);
      }
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Gagal mengunggah gambar.';
      setUploadError(msg);
      onUploadError?.(msg);
    },
  });

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    if (file.type && !ALLOWED_IMAGE_TYPES.has(file.type)) {
      const msg = 'Format gambar harus PNG, JPG, atau WebP.';
      setUploadError(msg);
      onUploadError?.(msg);
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
      const msg = `Ukuran gambar (${sizeMb} MB) melebihi batas maksimal 5 MB.`;
      setUploadError(msg);
      onUploadError?.(msg);
      return;
    }

    uploadMutation.mutate(file);
  };

  const handleRemove = () => {
    setUploadError(null);
    const prevUrl = value;
    onChange(null);
    if (prevUrl && sessionTempUrlsRef.current.has(prevUrl)) {
      sessionTempUrlsRef.current.delete(prevUrl);
      void cleanupTempMediaUrl(deleteEndpoint, prevUrl);
    }
  };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={inputId}>{label}</Label>
      <input
        id={inputId}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={uploadMutation.isPending}
        onChange={handleFile}
        className="sr-only"
      />
      {variant === 'logo' ? (
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/35 p-2">
            {value ? (
              <img
                src={resolveApiUrl(value)}
                alt={label}
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <ImageIcon className="h-6 w-6 text-muted-foreground/70" />
            )}
          </div>
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor={inputId}
                className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted ${
                  uploadMutation.isPending ? 'pointer-events-none opacity-50' : 'cursor-pointer'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                {uploadMutation.isPending
                  ? 'Mengunggah...'
                  : value
                    ? uploadButtonLabel
                    : emptyStateLabel}
              </label>
              {value ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleRemove}
                  className="text-destructive-fg"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </Button>
              ) : null}
            </div>
            <p className="text-[11px] text-muted-foreground">
              PNG, JPG, atau WebP transparan · Maks. 5 MB
            </p>
          </div>
        </div>
      ) : value ? (
        <div className="space-y-2">
          <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
            <img
              src={resolveApiUrl(value)}
              alt={label}
              className={`${compact ? 'h-24' : 'h-32'} w-full object-cover`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor={inputId}
              className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-md border border-input bg-background px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted ${
                uploadMutation.isPending ? 'pointer-events-none opacity-50' : 'cursor-pointer'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              {uploadMutation.isPending ? 'Mengunggah...' : uploadButtonLabel}
            </label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleRemove}
              className="text-destructive-fg"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus
            </Button>
          </div>
        </div>
      ) : (
        <label
          htmlFor={inputId}
          className={`flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border bg-muted/20 px-3 ${
            compact ? 'py-3.5' : 'py-5'
          } text-center transition-colors hover:border-primary/50 hover:bg-muted/40 ${
            uploadMutation.isPending ? 'pointer-events-none opacity-50' : 'cursor-pointer'
          }`}
        >
          <ImageIcon className="h-5 w-5 text-muted-foreground" />
          <span className="text-xs font-medium text-foreground">
            {uploadMutation.isPending ? 'Mengunggah...' : emptyStateLabel}
          </span>
          <span className="text-[10.5px] text-muted-foreground">PNG / JPG / WebP • Maks 5 MB</span>
        </label>
      )}
      {uploadError ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11px] font-medium text-destructive-fg"
        >
          {uploadError}
        </p>
      ) : null}
      {helperText ? <p className="text-[10.5px] text-muted-foreground">{helperText}</p> : null}
    </div>
  );
}
