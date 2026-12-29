import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  badge?: number | string;
}

export interface SegmentedTabsProps<T extends string> {
  items: readonly SegmentedTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel = 'Navigasi tab',
  className,
}: SegmentedTabsProps<T>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const syncScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(maxScroll - el.scrollLeft > 2);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    syncScrollState();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncScrollState) : null;
    ro?.observe(el);
    window.addEventListener('resize', syncScrollState);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncScrollState);
    };
  }, [syncScrollState, items.length]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const activeTab = el.querySelector<HTMLElement>('[aria-selected="true"]');
    activeTab?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
  }, [value]);

  const scrollByStep = (direction: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(160, Math.round(el.clientWidth * 0.55));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  return (
    <div
      className={cn(
        'relative inline-flex max-w-full items-center overflow-hidden rounded-xl border border-border bg-card/85 shadow-2xs',
        className,
      )}
    >
      <div
        ref={scrollRef}
        role="tablist"
        aria-label={ariaLabel}
        onScroll={syncScrollState}
        className="no-scrollbar flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto p-1"
      >
        {items.map((item) => {
          const active = item.id === value;
          const Icon = item.icon;
          const hasBadge = item.badge !== undefined && item.badge !== null && item.badge !== '';

          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(item.id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all',
                active
                  ? 'border-primary bg-primary font-semibold text-primary-foreground shadow-sm shadow-primary/25'
                  : 'border-transparent text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )}
            >
              {Icon ? (
                <Icon
                  className={cn(
                    'h-3.5 w-3.5 shrink-0',
                    active ? 'text-primary-foreground' : 'text-muted-foreground',
                  )}
                />
              ) : null}
              <span className="whitespace-nowrap">{item.label}</span>
              {hasBadge ? (
                <span
                  className={cn(
                    'inline-flex min-w-[20px] items-center justify-center rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold leading-none tabular-nums',
                    active ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {canScrollLeft ? (
        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center bg-gradient-to-r from-card via-card/90 to-transparent pl-1 pr-3">
          <button
            type="button"
            aria-label="Geser tab ke kiri"
            onClick={() => scrollByStep(-1)}
            className="pointer-events-auto flex h-6 w-6 items-center justify-center rounded-md border border-border/80 bg-card text-muted-foreground shadow-xs transition-colors hover:bg-accent hover:text-foreground"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {canScrollRight ? (
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center bg-gradient-to-l from-card via-card/90 to-transparent pl-3 pr-1">
          <button
            type="button"
            aria-label="Geser tab ke kanan"
            onClick={() => scrollByStep(1)}
            className="pointer-events-auto flex h-6 w-6 items-center justify-center rounded-md border border-border/80 bg-card text-muted-foreground shadow-xs transition-colors hover:bg-accent hover:text-foreground"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
