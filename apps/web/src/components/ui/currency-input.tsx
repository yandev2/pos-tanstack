import { useRef, type ChangeEvent, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const thousandFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
});

export interface CurrencyInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'onChange'
> {
  readonly value: number;
  readonly onValueChange: (value: number) => void;
  readonly allowZeroDisplay?: boolean;
}

export function CurrencyInput({
  value,
  onValueChange,
  allowZeroDisplay = true,
  className,
  placeholder = '0',
  ...props
}: CurrencyInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const displayValue = Number.isFinite(value)
    ? value > 0
      ? thousandFormatter.format(Math.trunc(value))
      : allowZeroDisplay && value === 0
        ? '0'
        : ''
    : '';

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const caretPos = e.target.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caretPos).replace(/\D/g, '').length;

    const digitsOnly = raw.replace(/\D/g, '');
    const numeric = digitsOnly === '' ? 0 : Number(digitsOnly);
    onValueChange(Number.isFinite(numeric) ? numeric : 0);

    const formattedNext =
      numeric > 0
        ? thousandFormatter.format(numeric)
        : allowZeroDisplay && digitsOnly !== ''
          ? '0'
          : '';

    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el || document.activeElement !== el) return;
      if (digitsBeforeCaret === 0) {
        el.setSelectionRange(0, 0);
        return;
      }
      let seenDigits = 0;
      let nextCaret = formattedNext.length;
      for (let i = 0; i < formattedNext.length; i += 1) {
        if (/\d/.test(formattedNext[i] ?? '')) {
          seenDigits += 1;
          if (seenDigits === digitsBeforeCaret) {
            nextCaret = i + 1;
            break;
          }
        }
      }
      el.setSelectionRange(nextCaret, nextCaret);
    });
  };

  return (
    <div className="relative flex items-center">
      <span className="pointer-events-none absolute left-2.5 text-[11px] font-medium text-muted-foreground select-none">
        Rp
      </span>
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        value={displayValue}
        onChange={handleChange}
        placeholder={placeholder}
        className={cn(
          'flex h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 py-1 text-right text-xs font-medium tabular-nums text-foreground shadow-xs transition-colors placeholder:text-[11px] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        {...props}
      />
    </div>
  );
}
