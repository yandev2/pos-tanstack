import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface DatePickerProps {
  readonly id?: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly min?: string | undefined;
  readonly max?: string | undefined;
  readonly align?: 'left' | 'right';
  readonly compact?: boolean;
  readonly className?: string;
}

export interface DateRangePickerProps {
  readonly id?: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly onChange: (range: { readonly startDate: string; readonly endDate: string }) => void;
  readonly align?: 'left' | 'right';
  readonly className?: string;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const SHORT_MONTH_NAMES_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const WEEKDAYS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function parseIsoDate(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

function toIsoDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${String(y)}-${m}-${d}`;
}

function formatDisplayDate(iso: string, shortMonth = false): string {
  const dt = parseIsoDate(iso);
  if (!dt) return '';
  const monthLabel = shortMonth
    ? SHORT_MONTH_NAMES_ID[dt.getMonth()]
    : MONTH_NAMES_ID[dt.getMonth()];
  return `${String(dt.getDate())} ${monthLabel ?? ''} ${String(dt.getFullYear())}`;
}

function buildCalendarCells(
  viewYear: number,
  viewMonth: number,
  todayIso: string,
  min?: string,
  max?: string,
) {
  const firstOfMonth = new Date(viewYear, viewMonth, 1);
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(viewYear, viewMonth, 1 - startOffset);

  return Array.from({ length: 42 }, (_, idx) => {
    const cellDate = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + idx,
    );
    const iso = toIsoDate(cellDate);
    const inCurrentMonth = cellDate.getMonth() === viewMonth;
    const isDisabled = Boolean((min && iso < min) || (max && iso > max));
    return {
      iso,
      day: cellDate.getDate(),
      inCurrentMonth,
      isToday: iso === todayIso,
      isDisabled,
    };
  });
}

function findFixedContainingBlockRect(el: HTMLElement | null): DOMRect | null {
  let curr = el?.parentElement ?? null;
  while (curr && curr !== document.documentElement) {
    const style = window.getComputedStyle(curr);
    if (
      style.transform !== 'none' ||
      style.perspective !== 'none' ||
      style.filter !== 'none' ||
      style.backdropFilter !== 'none' ||
      style.contain.includes('paint') ||
      style.contain.includes('layout')
    ) {
      return curr.getBoundingClientRect();
    }
    curr = curr.parentElement;
  }
  return null;
}

function computePopoverCoords(
  trigger: HTMLElement | null,
  preferredWidth: number,
  align: 'left' | 'right',
  inTopLayer: boolean,
): { top: number; left: number; width: number } {
  if (!trigger) return { top: 0, left: 0, width: preferredWidth };
  const rect = trigger.getBoundingClientRect();
  const panelWidth = Math.min(window.innerWidth - 16, Math.max(preferredWidth, rect.width));
  const panelHeight = 324;
  const spaceBelow = window.innerHeight - rect.bottom;
  const openUpward = spaceBelow < panelHeight && rect.top > panelHeight;
  const viewportTop = openUpward
    ? Math.max(8, rect.top - panelHeight - 6)
    : Math.min(window.innerHeight - panelHeight - 8, rect.bottom + 6);
  const rawLeft = align === 'right' ? rect.right - panelWidth : rect.left;
  const viewportLeft = Math.max(8, Math.min(rawLeft, window.innerWidth - panelWidth - 8));

  if (inTopLayer) {
    return { top: viewportTop, left: viewportLeft, width: panelWidth };
  }

  const cbRect = findFixedContainingBlockRect(trigger);
  if (cbRect) {
    return {
      top: viewportTop - cbRect.top,
      left: viewportLeft - cbRect.left,
      width: panelWidth,
    };
  }
  return { top: viewportTop, left: viewportLeft, width: panelWidth };
}

export function DatePicker({
  id,
  value,
  onChange,
  placeholder = 'Pilih tanggal',
  disabled = false,
  required = false,
  min,
  max,
  align = 'left',
  compact = false,
  className,
}: DatePickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'days' | 'months'>('days');
  const [popoverPos, setPopoverPos] = useState({ top: 0, left: 0, width: 280 });

  const selectedDate = useMemo(() => parseIsoDate(value), [value]);
  const todayIso = useMemo(() => toIsoDate(new Date()), []);

  const [viewYear, setViewYear] = useState<number>(
    () => selectedDate?.getFullYear() ?? new Date().getFullYear(),
  );
  const [viewMonth, setViewMonth] = useState<number>(
    () => selectedDate?.getMonth() ?? new Date().getMonth(),
  );

  useEffect(() => {
    if (selectedDate) {
      setViewYear(selectedDate.getFullYear());
      setViewMonth(selectedDate.getMonth());
    }
  }, [selectedDate]);

  useEffect(() => {
    if (!open) return;

    const popEl = popoverRef.current;
    let inTopLayer = false;
    if (popEl && typeof popEl.showPopover === 'function') {
      try {
        if (!popEl.matches(':popover-open')) {
          popEl.showPopover();
        }
        inTopLayer = true;
      } catch {
        inTopLayer = false;
      }
    }

    const updatePosition = () => {
      setPopoverPos(computePopoverCoords(triggerRef.current, 280, align, inTopLayer));
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setMode('days');
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        setMode('days');
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
      if (popEl && typeof popEl.hidePopover === 'function') {
        try {
          if (popEl.matches(':popover-open')) {
            popEl.hidePopover();
          }
        } catch {
          // ignore
        }
      }
    };
  }, [open, align]);

  const calendarCells = useMemo(
    () => buildCalendarCells(viewYear, viewMonth, todayIso, min, max),
    [viewYear, viewMonth, todayIso, min, max],
  );
  const isTodayDisabled = Boolean((min && todayIso < min) || (max && todayIso > max));

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectIso = (iso: string) => {
    onChange(iso);
    setOpen(false);
    setMode('days');
  };

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      <input
        type="text"
        tabIndex={-1}
        aria-hidden="true"
        required={required}
        value={value}
        onChange={() => {}}
        className="pointer-events-none absolute inset-x-0 bottom-0 h-0 w-full opacity-0"
      />
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => !prev);
          setMode('days');
        }}
        className={cn(
          'flex w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-2.5 text-left text-xs text-foreground shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          compact ? 'h-8' : 'h-9',
          !value && 'text-muted-foreground',
        )}
      >
        <span className="flex items-center gap-2 truncate">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">
            {value ? formatDisplayDate(value, compact) : placeholder}
          </span>
        </span>
        {value && !required && !disabled ? (
          <span
            role="button"
            tabIndex={0}
            aria-label="Hapus tanggal"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onChange('');
              }
            }}
            className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-3 w-3" />
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          ref={popoverRef}
          popover="manual"
          role="dialog"
          aria-label="Pilih tanggal"
          style={{
            position: 'fixed',
            inset: 'auto',
            margin: 0,
            top: popoverPos.top,
            left: popoverPos.left,
            width: popoverPos.width,
            zIndex: 100,
          }}
          className="rounded-lg border border-border bg-card p-3 text-card-foreground shadow-2xl"
        >
          <div className="mb-2.5 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={mode === 'days' ? handlePrevMonth : () => setViewYear((y) => y - 1)}
              aria-label={mode === 'days' ? 'Bulan sebelumnya' : 'Tahun sebelumnya'}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setMode((m) => (m === 'days' ? 'months' : 'days'))}
              className="rounded-md px-2 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
            >
              {mode === 'days'
                ? `${MONTH_NAMES_ID[viewMonth] ?? ''} ${String(viewYear)}`
                : `Tahun ${String(viewYear)}`}
            </button>

            <button
              type="button"
              onClick={mode === 'days' ? handleNextMonth : () => setViewYear((y) => y + 1)}
              aria-label={mode === 'days' ? 'Bulan berikutnya' : 'Tahun berikutnya'}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {mode === 'months' ? (
            <div className="grid grid-cols-3 gap-1.5 py-1">
              {SHORT_MONTH_NAMES_ID.map((mName, idx) => {
                const active = idx === viewMonth;
                return (
                  <button
                    key={mName}
                    type="button"
                    onClick={() => {
                      setViewMonth(idx);
                      setMode('days');
                    }}
                    className={cn(
                      'rounded-md py-2 text-xs font-medium transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground hover:bg-muted',
                    )}
                  >
                    {mName}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <div className="mb-1 grid grid-cols-7 gap-0.5 text-center">
                {WEEKDAYS_ID.map((day) => (
                  <div key={day} className="py-1 text-[10px] font-medium text-muted-foreground">
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {calendarCells.map((cell) => {
                  const isSelected = cell.iso === value;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      disabled={cell.isDisabled}
                      onClick={() => handleSelectIso(cell.iso)}
                      className={cn(
                        'flex h-7 w-full items-center justify-center rounded-md text-[11px] transition-colors',
                        isSelected
                          ? 'bg-primary font-semibold text-primary-foreground'
                          : cell.isToday
                            ? 'border border-primary/50 font-semibold text-primary hover:bg-muted'
                            : cell.inCurrentMonth
                              ? 'text-foreground hover:bg-muted'
                              : 'text-muted-foreground/45 hover:bg-muted/50',
                        cell.isDisabled && 'cursor-not-allowed opacity-35 hover:bg-transparent',
                      )}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 text-[11px]">
            <button
              type="button"
              disabled={isTodayDisabled}
              onClick={() => handleSelectIso(todayIso)}
              className="font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-40 disabled:no-underline"
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setMode('days');
              }}
              className="text-muted-foreground hover:text-foreground"
            >
              Tutup
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function DateRangePicker({
  id,
  startDate,
  endDate,
  onChange,
  align = 'right',
  className,
}: DateRangePickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'days' | 'months'>('days');
  const [pickingEnd, setPickingEnd] = useState(false);
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const [popoverPos, setPopoverPos] = useState({ top: 0, left: 0, width: 296 });

  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const anchorDate = useMemo(() => parseIsoDate(endDate) ?? new Date(), [endDate]);

  const [viewYear, setViewYear] = useState<number>(() => anchorDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => anchorDate.getMonth());

  useEffect(() => {
    setDraftStart(startDate);
    setDraftEnd(endDate);
  }, [startDate, endDate]);

  useEffect(() => {
    if (!open) return;

    const popEl = popoverRef.current;
    let inTopLayer = false;
    if (popEl && typeof popEl.showPopover === 'function') {
      try {
        if (!popEl.matches(':popover-open')) {
          popEl.showPopover();
        }
        inTopLayer = true;
      } catch {
        inTopLayer = false;
      }
    }

    const updatePosition = () => {
      setPopoverPos(computePopoverCoords(triggerRef.current, 296, align, inTopLayer));
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setPickingEnd(false);
        setMode('days');
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        setPickingEnd(false);
        setMode('days');
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
      if (popEl && typeof popEl.hidePopover === 'function') {
        try {
          if (popEl.matches(':popover-open')) {
            popEl.hidePopover();
          }
        } catch {
          // ignore
        }
      }
    };
  }, [open, align]);

  const calendarCells = useMemo(
    () => buildCalendarCells(viewYear, viewMonth, todayIso),
    [viewYear, viewMonth, todayIso],
  );

  const handleDayClick = (iso: string) => {
    if (!pickingEnd) {
      setDraftStart(iso);
      setDraftEnd(iso);
      setPickingEnd(true);
      return;
    }
    const nextStart = iso < draftStart ? iso : draftStart;
    const nextEnd = iso < draftStart ? draftStart : iso;
    setDraftStart(nextStart);
    setDraftEnd(nextEnd);
    setPickingEnd(false);
    onChange({ startDate: nextStart, endDate: nextEnd });
    setOpen(false);
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const displayLabel =
    startDate && endDate
      ? `${formatDisplayDate(startDate, true)} – ${formatDisplayDate(endDate, true)}`
      : 'Pilih rentang tanggal';

  return (
    <div ref={containerRef} className={cn('relative inline-block', className)}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen((prev) => !prev);
          setPickingEnd(false);
          setMode('days');
        }}
        className="flex h-8 items-center gap-2 rounded-lg border border-input bg-background px-3 text-xs font-medium text-foreground shadow-2xs transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Calendar className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="whitespace-nowrap tabular-nums">{displayLabel}</span>
      </button>

      {open ? (
        <div
          ref={popoverRef}
          popover="manual"
          role="dialog"
          aria-label="Pilih rentang tanggal"
          style={{
            position: 'fixed',
            inset: 'auto',
            margin: 0,
            top: popoverPos.top,
            left: popoverPos.left,
            width: popoverPos.width,
            zIndex: 100,
          }}
          className="rounded-lg border border-border bg-card p-3 text-card-foreground shadow-2xl"
        >
          <div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="font-medium text-foreground">
              {pickingEnd ? 'Langkah 2: Pilih tanggal akhir' : 'Langkah 1: Pilih tanggal mulai'}
            </span>
            <span className="tabular-nums">
              {formatDisplayDate(draftStart, true)} – {formatDisplayDate(draftEnd, true)}
            </span>
          </div>

          <div className="mb-2.5 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={mode === 'days' ? handlePrevMonth : () => setViewYear((y) => y - 1)}
              aria-label={mode === 'days' ? 'Bulan sebelumnya' : 'Tahun sebelumnya'}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setMode((m) => (m === 'days' ? 'months' : 'days'))}
              className="rounded-md px-2 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
            >
              {mode === 'days'
                ? `${MONTH_NAMES_ID[viewMonth] ?? ''} ${String(viewYear)}`
                : `Tahun ${String(viewYear)}`}
            </button>

            <button
              type="button"
              onClick={mode === 'days' ? handleNextMonth : () => setViewYear((y) => y + 1)}
              aria-label={mode === 'days' ? 'Bulan berikutnya' : 'Tahun berikutnya'}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {mode === 'months' ? (
            <div className="grid grid-cols-3 gap-1.5 py-1">
              {SHORT_MONTH_NAMES_ID.map((mName, idx) => {
                const active = idx === viewMonth;
                return (
                  <button
                    key={mName}
                    type="button"
                    onClick={() => {
                      setViewMonth(idx);
                      setMode('days');
                    }}
                    className={cn(
                      'rounded-md py-2 text-xs font-medium transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground hover:bg-muted',
                    )}
                  >
                    {mName}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <div className="mb-1 grid grid-cols-7 gap-0.5 text-center">
                {WEEKDAYS_ID.map((day) => (
                  <div key={day} className="py-1 text-[10px] font-medium text-muted-foreground">
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {calendarCells.map((cell) => {
                  const isEndpoint = cell.iso === draftStart || cell.iso === draftEnd;
                  const inRange =
                    draftStart && draftEnd && cell.iso > draftStart && cell.iso < draftEnd;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => handleDayClick(cell.iso)}
                      className={cn(
                        'flex h-7 w-full items-center justify-center rounded-md text-[11px] transition-colors',
                        isEndpoint
                          ? 'bg-primary font-semibold text-primary-foreground'
                          : inRange
                            ? 'bg-primary/15 font-medium text-primary'
                            : cell.isToday
                              ? 'border border-primary/50 font-semibold text-primary hover:bg-muted'
                              : cell.inCurrentMonth
                                ? 'text-foreground hover:bg-muted'
                                : 'text-muted-foreground/45 hover:bg-muted/50',
                      )}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 text-[11px]">
            <button
              type="button"
              onClick={() => {
                const monthStart = `${todayIso.slice(0, 7)}-01`;
                setDraftStart(monthStart);
                setDraftEnd(todayIso);
                setPickingEnd(false);
                onChange({ startDate: monthStart, endDate: todayIso });
                setOpen(false);
              }}
              className="font-medium text-primary hover:underline"
            >
              Bulan Ini
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setPickingEnd(false);
                setMode('days');
              }}
              className="text-muted-foreground hover:text-foreground"
            >
              Tutup
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
