import { QRCodeSVG } from 'qrcode.react';

export interface ReviewQrCardProps {
  readonly reviewUrl: string;
  readonly invoiceNumber: string;
  readonly expiresAt?: string | null;
  readonly size?: number;
  readonly compact?: boolean;
}

export function ReviewQrCard({
  reviewUrl,
  invoiceNumber,
  expiresAt,
  size = 112,
  compact = false,
}: ReviewQrCardProps) {
  const formattedExpiry = expiresAt
    ? new Date(expiresAt).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : null;

  return (
    <div
      className={
        compact
          ? 'flex items-center gap-3 rounded-lg border border-border bg-background/80 p-2.5'
          : 'flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-background/80 p-3 text-center'
      }
    >
      <div className="shrink-0 rounded-md bg-white p-1.5 shadow-2xs ring-1 ring-slate-200">
        <QRCodeSVG
          value={reviewUrl}
          size={size}
          level="M"
          bgColor="#ffffff"
          fgColor="#0f172a"
          includeMargin={false}
        />
      </div>
      <div className={compact ? 'min-w-0 space-y-0.5 text-left' : 'space-y-0.5 text-center'}>
        <p className="text-[11px] font-semibold text-foreground">
          Scan QR untuk Beri Ulasan Produk
        </p>
        <p className="text-[10.5px] text-muted-foreground">
          Nota <span className="font-mono font-medium">{invoiceNumber}</span>
          {formattedExpiry ? ` · Berlaku s.d. ${formattedExpiry}` : ''}
        </p>
      </div>
    </div>
  );
}

