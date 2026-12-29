import { cn } from '@/lib/utils';

export function StorefrontCategoryBadge({
  productType,
  long = false,
  variant = 'default',
  className,
}: {
  readonly productType: string;
  readonly long?: boolean;
  readonly variant?: 'default' | 'overlay';
  readonly className?: string;
}) {
  const isSawit = productType === 'BIBIT_SAWIT';
  const label = isSawit
    ? long
      ? 'Bibit Kelapa Sawit'
      : 'Bibit Sawit'
    : long
      ? 'Pupuk Perkebunan'
      : 'Pupuk';

  const toneClass =
    variant === 'overlay'
      ? isSawit
        ? 'border-emerald-300/25 bg-[#081a0f]/85 px-1.5 text-[9.5px] font-semibold text-emerald-100 shadow-xs backdrop-blur-xs sm:px-2 sm:text-[10.5px]'
        : 'border-sky-300/30 bg-[#081520]/85 px-1.5 text-[9.5px] font-semibold text-sky-100 shadow-xs backdrop-blur-xs sm:px-2 sm:text-[10.5px]'
      : isSawit
        ? 'border-emerald-400/20 bg-emerald-400/[0.08] px-2 text-[10.5px] font-medium tracking-wide text-emerald-200/90'
        : 'border-sky-300/20 bg-sky-300/[0.08] px-2 text-[10.5px] font-medium tracking-wide text-sky-200/90';

  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-md border py-0.5 leading-tight',
        toneClass,
        className,
      )}
    >
      <span className="truncate">{label}</span>
    </span>
  );
}

const STOCK_LABELS: Record<string, string> = {
  TERSEDIA: 'Tersedia',
  STOK_TERBATAS: 'Stok Terbatas',
  HABIS: 'Habis',
};

export function StorefrontStockBadge({
  stockBadge,
  label,
  variant = 'default',
  className,
}: {
  readonly stockBadge: string;
  readonly label?: string;
  readonly variant?: 'default' | 'overlay';
  readonly className?: string;
}) {
  const toneClass =
    variant === 'overlay'
      ? stockBadge === 'TERSEDIA'
        ? 'border-emerald-400/30 bg-[#081a0f]/85 px-1.5 text-[9.5px] font-semibold text-emerald-200 shadow-xs backdrop-blur-xs sm:px-2 sm:text-[10.5px]'
        : stockBadge === 'STOK_TERBATAS'
          ? 'border-amber-400/35 bg-[#1a1508]/85 px-1.5 text-[9.5px] font-semibold text-amber-200 shadow-xs backdrop-blur-xs sm:px-2 sm:text-[10.5px]'
          : 'border-rose-400/35 bg-[#1b0c10]/85 px-1.5 text-[9.5px] font-semibold text-rose-200 shadow-xs backdrop-blur-xs sm:px-2 sm:text-[10.5px]'
      : stockBadge === 'TERSEDIA'
        ? 'border-emerald-400/20 bg-emerald-400/[0.08] px-2 text-[10.5px] font-medium text-emerald-200/90'
        : stockBadge === 'STOK_TERBATAS'
          ? 'border-amber-400/25 bg-amber-400/[0.09] px-2 text-[10.5px] font-medium text-amber-200/90'
          : 'border-rose-400/25 bg-rose-400/[0.1] px-2 text-[10.5px] font-medium text-rose-200/90';

  const dotClass =
    stockBadge === 'TERSEDIA'
      ? 'bg-emerald-400'
      : stockBadge === 'STOK_TERBATAS'
        ? 'bg-amber-400'
        : 'bg-rose-400';

  const displayText = label ?? STOCK_LABELS[stockBadge] ?? stockBadge.replace('_', ' ');

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border py-0.5 leading-tight',
        toneClass,
        className,
      )}
    >
      <span aria-hidden="true" className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dotClass)} />
      <span>{displayText}</span>
    </span>
  );
}

export function storefrontPhotoBadgeClass(tone: 'default' | 'warning' | 'danger' = 'default') {
  return cn(
    'rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold shadow-xs backdrop-blur-xs sm:px-2 sm:text-[10.5px]',
    tone === 'danger'
      ? 'border-rose-400/35 bg-[#1b0c10]/85 text-rose-200'
      : tone === 'warning'
        ? 'border-amber-400/35 bg-[#1a1508]/85 text-amber-200'
        : 'border-lime-400/30 bg-[#081a0f]/85 text-lime-300',
  );
}

