import { cn } from '@/lib/utils';

export interface SliderProps {
  readonly id?: string;
  readonly value: number;
  readonly onValueChange: (value: number) => void;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly disabled?: boolean;
  readonly ariaLabel?: string;
  readonly className?: string;
}

export function Slider({
  id,
  value,
  onValueChange,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  ariaLabel,
  className,
}: SliderProps) {
  const clamped = Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
  const range = Math.max(1, max - min);
  const percent = ((clamped - min) / range) * 100;

  return (
    <div
      className={cn(
        'relative flex h-6 w-full touch-none select-none items-center',
        disabled && 'opacity-50',
        className,
      )}
    >
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted ring-1 ring-inset ring-border">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-75"
          style={{ width: `${String(percent)}%` }}
        />
      </div>

      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-background shadow-sm transition-[left,transform] duration-75"
        style={{ left: `${String(percent)}%` }}
      />

      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamped}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => {
          onValueChange(Number(e.target.value));
        }}
        className={cn(
          'peer absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0 focus-visible:outline-none',
          disabled && 'cursor-not-allowed',
        )}
      />

      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-ring opacity-0 transition-opacity peer-focus-visible:opacity-100"
        style={{ left: `${String(percent)}%` }}
      />
    </div>
  );
}
