import { useState } from 'react';
import { formatRupiah } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface DashboardTrendPoint {
  readonly date: string;
  readonly revenue: string;
  readonly cost: string | null;
  readonly profit: string | null;
  readonly txCount: number;
}

export interface DashboardAnalyticsChartProps {
  readonly data: readonly DashboardTrendPoint[];
  readonly mode: 'revenue_profit' | 'transactions';
  readonly canViewProfit: boolean;
}

function formatCompactAxis(val: number, isCurrency: boolean): string {
  if (!isCurrency) return String(Math.round(val));
  if (val >= 1_000_000) {
    const jt = val / 1_000_000;
    return `${jt >= 10 ? jt.toFixed(0) : jt.toFixed(1)} jt`;
  }
  if (val >= 1_000) {
    return `${Math.round(val / 1_000)} rb`;
  }
  return String(Math.round(val));
}

export function DashboardAnalyticsChart({
  data,
  mode,
  canViewProfit,
}: DashboardAnalyticsChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center text-xs text-muted-foreground">
        Belum ada data transaksi pada periode ini.
      </div>
    );
  }

  const width = 760;
  const height = 228;
  const padLeft = 56;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const isTxMode = mode === 'transactions';
  const rawMax = Math.max(
    1,
    ...data.map((d) => {
      if (isTxMode) return d.txCount;
      const rev = Number(d.revenue);
      const prof = canViewProfit && d.profit !== null ? Math.max(0, Number(d.profit)) : 0;
      return Math.max(rev, prof);
    }),
  );

  // Nice rounded upper bound so axis ticks look clean
  const niceMax = isTxMode ? Math.max(4, Math.ceil(rawMax / 2) * 2) : rawMax * 1.12;
  const gridSteps = [0, 0.25, 0.5, 0.75, 1];
  const slotW = plotW / data.length;
  const showProfitBar = !isTxMode && canViewProfit;
  const labelStride = data.length <= 15 ? 1 : data.length <= 31 ? 3 : 5;

  const linePoints = data.map((d, idx) => {
    const cx = padLeft + idx * slotW + slotW / 2;
    const val = isTxMode ? d.txCount : Number(d.revenue);
    const cy = padTop + plotH - (val / niceMax) * plotH;
    return { x: cx, y: cy };
  });
  const linePath = linePoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath =
    linePoints.length > 0
      ? `${linePath} L ${linePoints[linePoints.length - 1]?.x ?? 0} ${padTop + plotH} L ${linePoints[0]?.x ?? 0} ${padTop + plotH} Z`
      : '';

  const hoveredItem = hoveredIndex !== null ? data[hoveredIndex] : undefined;
  const tooltipLeftPct = hoveredIndex !== null ? ((hoveredIndex + 0.5) / data.length) * 100 : 50;

  return (
    <div className="relative select-none">
      <svg
        viewBox={`0 0 ${String(width)} ${String(height)}`}
        className="h-56 w-full overflow-visible"
        role="img"
        aria-label="Grafik analitik penjualan"
      >
        <defs>
          <linearGradient id="txAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {gridSteps.map((step) => {
          const y = padTop + plotH * (1 - step);
          const tickValue = niceMax * step;
          return (
            <g key={step}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                className="stroke-border"
                strokeDasharray={step === 0 ? undefined : '3 3'}
                strokeWidth={1}
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-muted-foreground text-[10px] tabular-nums"
              >
                {formatCompactAxis(tickValue, !isTxMode)}
              </text>
            </g>
          );
        })}

        {isTxMode ? (
          <>
            {areaPath ? <path d={areaPath} fill="url(#txAreaGrad)" /> : null}
            {linePath ? (
              <path
                d={linePath}
                fill="none"
                stroke="var(--primary)"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
          </>
        ) : null}

        {data.map((day, idx) => {
          const xStart = padLeft + idx * slotW;
          const isHovered = hoveredIndex === idx;
          const center = xStart + slotW / 2;

          const revVal = Math.max(0, Number(day.revenue));
          const profVal =
            showProfitBar && day.profit !== null ? Math.max(0, Number(day.profit)) : 0;

          const revH = Math.max(revVal > 0 ? 3 : 1, (revVal / niceMax) * plotH);
          const profH = Math.max(profVal > 0 ? 3 : 0, (profVal / niceMax) * plotH);

          const groupWidth = Math.min(28, Math.max(6, slotW * 0.68));
          const barW = showProfitBar ? Math.max(3, groupWidth / 2 - 1) : groupWidth;
          const revX = showProfitBar ? center - barW - 1 : center - barW / 2;
          const profX = center + 1;

          const showTick = idx % labelStride === 0 || idx === data.length - 1;

          return (
            <g key={day.date}>
              {isHovered ? (
                <rect
                  x={xStart}
                  y={padTop}
                  width={slotW}
                  height={plotH}
                  rx={4}
                  className="fill-primary/10"
                />
              ) : null}

              {isTxMode ? (
                <circle
                  cx={center}
                  cy={padTop + plotH - (day.txCount / niceMax) * plotH}
                  r={isHovered ? 5 : 3.2}
                  fill="var(--primary)"
                  className="stroke-card"
                  strokeWidth={1.5}
                />
              ) : (
                <>
                  <rect
                    x={revX}
                    y={padTop + plotH - revH}
                    width={barW}
                    height={revH}
                    rx={3}
                    fill="var(--primary)"
                    opacity={isHovered ? 1 : 0.85}
                  />
                  {showProfitBar && profH > 0 ? (
                    <rect
                      x={profX}
                      y={padTop + plotH - profH}
                      width={barW}
                      height={profH}
                      rx={3}
                      fill="var(--chart-profit)"
                      opacity={isHovered ? 1 : 0.85}
                    />
                  ) : null}
                </>
              )}

              {showTick ? (
                <text
                  x={center}
                  y={height - 7}
                  textAnchor="middle"
                  className={cn(
                    'text-[10px] tabular-nums',
                    isHovered ? 'fill-foreground font-semibold' : 'fill-muted-foreground',
                  )}
                >
                  {day.date.slice(5)}
                </text>
              ) : null}

              <rect
                x={xStart}
                y={padTop}
                width={slotW}
                height={plotH + padBottom}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
              />
            </g>
          );
        })}
      </svg>

      {hoveredItem ? (
        <div
          className={cn(
            'pointer-events-none absolute top-2 z-20 min-w-[175px] rounded-lg border border-border bg-card/95 p-2.5 text-[11px] shadow-md backdrop-blur-xs',
            tooltipLeftPct > 65
              ? '-translate-x-full'
              : tooltipLeftPct > 35
                ? '-translate-x-1/2'
                : '',
          )}
          style={{ left: `${String(Math.min(92, Math.max(8, tooltipLeftPct)))}%` }}
        >
          <p className="font-semibold text-foreground">{hoveredItem.date}</p>
          <div className="mt-1 space-y-0.5 tabular-nums">
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-primary" />
                Omzet
              </span>
              <span className="font-semibold text-foreground">
                {formatRupiah(hoveredItem.revenue)}
              </span>
            </div>
            {canViewProfit && hoveredItem.cost !== null ? (
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Modal Beli</span>
                <span className="text-muted-foreground">{formatRupiah(hoveredItem.cost)}</span>
              </div>
            ) : null}
            {canViewProfit && hoveredItem.profit !== null ? (
              <div className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="h-2 w-2 rounded-full bg-chart-profit" />
                  Untung
                </span>
                <span className="font-semibold text-success-fg">
                  +{formatRupiah(hoveredItem.profit)}
                </span>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-4 border-t border-border pt-1">
              <span className="text-muted-foreground">Transaksi</span>
              <span className="font-semibold text-foreground">
                {String(hoveredItem.txCount)} nota
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
