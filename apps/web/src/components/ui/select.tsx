import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  readonly variant?: 'default' | 'storefront';
}

interface ParsedOption {
  readonly value: string;
  readonly label: string;
  readonly disabled: boolean;
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function parseOptions(children: ReactNode): ParsedOption[] {
  const result: ParsedOption[] = [];
  Children.forEach(children, (child) => {
    if (
      !isValidElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>(child)
    ) {
      return;
    }
    if (child.type === 'option') {
      const label = extractText(child.props.children).trim();
      const val =
        child.props.value !== undefined && child.props.value !== null
          ? String(child.props.value)
          : label;
      result.push({
        value: val,
        label,
        disabled: Boolean(child.props.disabled),
      });
    } else if (child.props.children) {
      result.push(...parseOptions(child.props.children));
    }
  });
  return result;
}

export function Select({
  className,
  children,
  value,
  defaultValue,
  onChange,
  disabled = false,
  id,
  name,
  required,
  variant = 'default',
  'aria-label': ariaLabel,
}: SelectProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [layout, setLayout] = useState<{
    openUpward: boolean;
    alignRight: boolean;
    listMaxHeight: number;
  }>({
    openUpward: false,
    alignRight: false,
    listMaxHeight: 208,
  });
  const [internalVal, setInternalVal] = useState<string>(
    defaultValue !== undefined ? String(defaultValue) : '',
  );

  const options = useMemo(() => parseOptions(children), [children]);
  const isControlled = value !== undefined;
  const currentValue = isControlled ? String(value ?? '') : internalVal;

  const selectedOption = options.find((opt) => opt.value === currentValue) ?? options[0];
  const showSearch = options.length > 8;
  const isStorefront = variant === 'storefront';

  const filteredOptions = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return options;
    return options.filter((opt) => opt.label.toLowerCase().includes(term));
  }, [options, search]);

  useEffect(() => {
    if (!open) return;
    const selectedIdx = filteredOptions.findIndex((o) => o.value === currentValue && !o.disabled);
    const firstEnabled = filteredOptions.findIndex((o) => !o.disabled);
    setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : firstEnabled);
  }, [open, filteredOptions, currentValue]);

  useEffect(() => {
    if (!open) return;
    if (showSearch) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch('');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setSearch('');
        triggerRef.current?.focus();
      }
    };

    const updatePosition = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const safeMargin = 20;
      const spaceBelow = window.innerHeight - rect.bottom - safeMargin;
      const spaceAbove = rect.top - safeMargin;
      const openUpward = spaceBelow < 170 && spaceAbove > spaceBelow;
      const availableVertical = openUpward ? spaceAbove : spaceBelow;
      const searchBarHeight = showSearch ? 44 : 0;
      const listMaxHeight = Math.max(
        96,
        Math.min(208, Math.floor(availableVertical - searchBarHeight - 12)),
      );
      const estimatedWidth = Math.min(Math.max(rect.width, 180), 260);
      const alignRight = rect.left + estimatedWidth > window.innerWidth - safeMargin;
      setLayout({ openUpward, alignRight, listMaxHeight });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, showSearch]);

  const handleSelect = (nextValue: string) => {
    if (!isControlled) {
      setInternalVal(nextValue);
    }
    if (onChange) {
      const syntheticEvent = {
        target: { value: nextValue, name: name ?? '' },
        currentTarget: { value: nextValue, name: name ?? '' },
      } as ChangeEvent<HTMLSelectElement>;
      onChange(syntheticEvent);
    }
    setOpen(false);
    setSearch('');
    triggerRef.current?.focus();
  };

  const moveHighlight = (delta: 1 | -1) => {
    if (filteredOptions.length === 0) return;
    let next = highlightedIndex;
    for (let step = 0; step < filteredOptions.length; step += 1) {
      next = (next + delta + filteredOptions.length) % filteredOptions.length;
      if (!filteredOptions[next]?.disabled) {
        setHighlightedIndex(next);
        return;
      }
    }
  };

  const handleTriggerKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        moveHighlight(e.key === 'ArrowDown' ? 1 : -1);
      }
      return;
    }
    if (e.key === 'Home' && open) {
      e.preventDefault();
      const first = filteredOptions.findIndex((o) => !o.disabled);
      if (first >= 0) setHighlightedIndex(first);
      return;
    }
    if (e.key === 'End' && open) {
      e.preventDefault();
      for (let i = filteredOptions.length - 1; i >= 0; i -= 1) {
        if (!filteredOptions[i]?.disabled) {
          setHighlightedIndex(i);
          break;
        }
      }
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && open) {
      const opt = filteredOptions[highlightedIndex];
      if (opt && !opt.disabled) {
        e.preventDefault();
        handleSelect(opt.value);
      }
    }
  };

  const activeOptionId =
    open && highlightedIndex >= 0 ? `${listboxId}-opt-${String(highlightedIndex)}` : undefined;

  return (
    <div ref={containerRef} className={cn('relative inline-block w-full', className)}>
      {name ? <input type="hidden" name={name} value={currentValue} required={required} /> : null}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        aria-label={ariaLabel}
        disabled={disabled}
        onKeyDown={handleTriggerKeyDown}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-lg border px-3 py-1 text-left text-xs shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50',
          isStorefront
            ? cn(
                'border-emerald-700/70 bg-[#081a0f] text-white hover:border-lime-400/60 hover:bg-[#0c2416] focus-visible:ring-lime-400/60',
                open && 'border-lime-400 ring-2 ring-lime-400/25',
              )
            : cn(
                'rounded-md border-input bg-background text-foreground hover:border-ring/60 hover:bg-accent/30 focus-visible:ring-ring',
                open && 'border-ring ring-2 ring-ring/30',
              ),
        )}
      >
        <span className="truncate">{selectedOption?.label ?? 'Pilih...'}</span>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 transition-transform duration-150',
            isStorefront
              ? cn('text-emerald-200/70', open && 'rotate-180 text-lime-400')
              : cn('text-muted-foreground', open && 'rotate-180 text-primary'),
          )}
        />
      </button>

      {open ? (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className={cn(
            'absolute z-50 w-full min-w-[168px] max-w-[min(260px,calc(100vw-32px))] overflow-hidden rounded-lg border shadow-xl',
            isStorefront
              ? 'border-emerald-700/80 bg-[#0b2114] text-emerald-50 shadow-black/50'
              : 'border-border bg-popover text-popover-foreground',
            layout.openUpward
              ? 'dms-animate-popover-up bottom-[calc(100%+4px)] origin-bottom'
              : 'dms-animate-popover top-[calc(100%+4px)] origin-top',
            layout.alignRight ? 'right-0' : 'left-0',
          )}
        >
          {showSearch ? (
            <div
              className={cn(
                'border-b p-1.5',
                isStorefront ? 'border-emerald-800/70' : 'border-border',
              )}
            >
              <div className="relative">
                <Search
                  className={cn(
                    'pointer-events-none absolute left-2 top-2 h-3.5 w-3.5',
                    isStorefront ? 'text-emerald-200/60' : 'text-muted-foreground',
                  )}
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                      e.preventDefault();
                      moveHighlight(e.key === 'ArrowDown' ? 1 : -1);
                    } else if (e.key === 'Enter') {
                      const opt = filteredOptions[highlightedIndex];
                      if (opt && !opt.disabled) {
                        e.preventDefault();
                        handleSelect(opt.value);
                      }
                    }
                  }}
                  placeholder="Cari opsi..."
                  className={cn(
                    'h-7 w-full rounded-md border pl-7 pr-2 text-xs placeholder:text-[11px] focus:outline-none focus:ring-1',
                    isStorefront
                      ? 'border-emerald-700/70 bg-[#081a0f] text-white placeholder:text-emerald-200/50 focus:ring-lime-400'
                      : 'border-input bg-background text-foreground placeholder:text-muted-foreground focus:ring-ring',
                  )}
                />
              </div>
            </div>
          ) : null}

          <div
            className={cn(
              'dms-scroll-smooth divide-y overflow-y-auto p-1 pr-1.5',
              isStorefront ? 'divide-emerald-800/40' : 'divide-border/50',
            )}
            style={{ maxHeight: `${String(layout.listMaxHeight)}px` }}
          >
            {filteredOptions.length === 0 ? (
              <div
                className={cn(
                  'px-2.5 py-4 text-center text-xs',
                  isStorefront ? 'text-emerald-200/65' : 'text-muted-foreground',
                )}
              >
                Tidak ada opsi yang cocok.
              </div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === currentValue;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={`${opt.value}-${String(idx)}`}
                    id={`${listboxId}-opt-${String(idx)}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    title={opt.label}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelect(opt.value)}
                    className={cn(
                      'flex w-full items-start justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors',
                      isStorefront
                        ? isSelected
                          ? 'bg-lime-400/15 font-semibold text-lime-300'
                          : isHighlighted
                            ? 'bg-emerald-800/50 text-white'
                            : 'text-emerald-100/85 hover:bg-emerald-800/45 hover:text-white'
                        : isSelected
                          ? 'bg-primary/15 font-medium text-primary'
                          : isHighlighted
                            ? 'bg-accent text-accent-foreground'
                            : 'text-popover-foreground hover:bg-accent hover:text-accent-foreground',
                      opt.disabled && 'cursor-not-allowed opacity-40',
                    )}
                  >
                    <span className="line-clamp-2 min-w-0 flex-1 whitespace-normal break-words leading-snug">
                      {opt.label}
                    </span>
                    {isSelected ? (
                      <Check
                        className={cn(
                          'mt-0.5 h-3.5 w-3.5 shrink-0',
                          isStorefront ? 'text-lime-400' : 'text-primary',
                        )}
                      />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
