import type { ReactNode } from 'react';
import { AutoAlert } from '@/components/shared/auto-alert';
import { ShineStatCard } from '@/components/shared/shine-stat-card';
import { Badge as UiBadge, type BadgeProps as UiBadgeProps } from '@/components/ui/badge';
import { Button as UiButton, type ButtonProps as UiButtonProps } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { CurrencyInput } from '@/components/ui/currency-input';
import { DatePicker, DateRangePicker } from '@/components/ui/date-picker';
import { ImageUploader, cleanupTempMediaUrl } from '@/components/ui/image-uploader';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RichTextEditor } from '@/components/ui/rich-text-editor';
import { Select } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

export {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  cn,
  CurrencyInput,
  DatePicker,
  DateRangePicker,
  ImageUploader,
  Input,
  Label,
  RichTextEditor,
  Select,
  Slider,
  Switch,
  cleanupTempMediaUrl,
};

export interface ButtonProps extends Omit<UiButtonProps, 'variant' | 'size'> {
  readonly variant?:
    'primary' | 'default' | 'secondary' | 'outline' | 'danger' | 'destructive' | 'ghost' | 'link';
  readonly size?: 'sm' | 'md' | 'default' | 'lg' | 'icon';
}

export function Button({ variant = 'primary', size = 'md', ...props }: ButtonProps) {
  const mappedVariant: UiButtonProps['variant'] =
    variant === 'primary' ? 'default' : variant === 'danger' ? 'destructive' : variant;
  const mappedSize: UiButtonProps['size'] = size === 'md' ? 'default' : size;
  return <UiButton variant={mappedVariant} size={mappedSize} {...props} />;
}

export function Badge({
  children,
  tone = 'neutral',
  variant,
  className,
}: {
  readonly children: ReactNode;
  readonly tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  readonly variant?: UiBadgeProps['variant'];
  readonly className?: string;
}) {
  const mapped: UiBadgeProps['variant'] =
    variant ?? (tone === 'danger' ? 'destructive' : tone === 'neutral' ? 'secondary' : tone);
  return (
    <UiBadge variant={mapped} className={className}>
      {children}
    </UiBadge>
  );
}

const ACCENT_COLORS: Record<
  'emerald' | 'amber' | 'sky' | 'rose' | 'slate',
  { readonly primary: string; readonly secondary: string; readonly dot: string }
> = {
  emerald: { primary: 'var(--primary)', secondary: 'var(--success)', dot: 'bg-primary' },
  amber: { primary: 'var(--warning)', secondary: 'var(--orange)', dot: 'bg-warning' },
  sky: { primary: 'var(--primary)', secondary: 'var(--success)', dot: 'bg-primary' },
  rose: { primary: 'var(--destructive)', secondary: 'var(--orange)', dot: 'bg-destructive' },
  slate: { primary: 'var(--success)', secondary: 'var(--info)', dot: 'bg-info' },
};

export function StatCard({
  label,
  value,
  hint,
  accent = 'sky',
}: {
  readonly label: string;
  readonly value: string;
  readonly hint?: string | undefined;
  readonly accent?: 'emerald' | 'amber' | 'sky' | 'rose' | 'slate';
}) {
  const palette = ACCENT_COLORS[accent];
  return (
    <ShineStatCard
      primaryColor={palette.primary}
      secondaryColor={palette.secondary}
      className="p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
          {label}
        </p>
        <span className={cn('h-2 w-2 rounded-full', palette.dot)} />
      </div>
      <p className="mt-1.5 text-lg font-bold tracking-tight text-foreground tabular-nums">
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p> : null}
    </ShineStatCard>
  );
}

export function AlertBanner({
  tone = 'danger',
  message,
  onClose,
}: {
  readonly tone?: 'danger' | 'success' | 'warning' | 'info';
  readonly message: string;
  readonly onClose?: () => void;
}) {
  const mappedType = tone === 'danger' ? 'error' : tone;
  return <AutoAlert type={mappedType} message={message} durationMs={0} onClose={onClose} />;
}
