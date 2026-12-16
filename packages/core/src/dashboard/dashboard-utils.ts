import { DASHBOARD_PRESET, type DashboardPreset } from '@repo/contracts';

const MS_PER_DAY = 86_400_000;

export interface ResolvedDateWindow {
  readonly preset: DashboardPreset;
  readonly todayDate: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly previousStartDate: string;
  readonly previousEndDate: string;
  readonly dayCount: number;
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00.000Z`) + deltaDays * MS_PER_DAY;
  return new Date(ms).toISOString().slice(0, 10);
}

export function enumerateIsoDates(startDate: string, endDate: string): readonly string[] {
  const result: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate && result.length < 366) {
    result.push(cursor);
    cursor = addDaysIso(cursor, 1);
  }
  return result;
}

export function resolveDashboardDateWindow(params: {
  readonly preset: DashboardPreset;
  readonly startDate?: string | undefined;
  readonly endDate?: string | undefined;
  readonly now?: Date;
}): ResolvedDateWindow {
  const todayDate = (params.now ?? new Date()).toISOString().slice(0, 10);
  let startDate: string;
  let endDate = todayDate;

  if (params.preset === DASHBOARD_PRESET.Custom && params.startDate && params.endDate) {
    startDate = params.startDate <= params.endDate ? params.startDate : params.endDate;
    endDate = params.endDate >= params.startDate ? params.endDate : params.startDate;
  } else if (params.preset === DASHBOARD_PRESET.SevenDays) {
    startDate = addDaysIso(todayDate, -6);
  } else if (params.preset === DASHBOARD_PRESET.ThirtyDays) {
    startDate = addDaysIso(todayDate, -29);
  } else if (params.preset === DASHBOARD_PRESET.ThisMonth) {
    startDate = `${todayDate.slice(0, 7)}-01`;
  } else {
    startDate = addDaysIso(todayDate, -13);
  }

  const rawDays =
    Math.round(
      (Date.parse(`${endDate}T00:00:00.000Z`) - Date.parse(`${startDate}T00:00:00.000Z`)) /
        MS_PER_DAY,
    ) + 1;
  const dayCount = Math.max(1, Math.min(365, rawDays));
  const previousEndDate = addDaysIso(startDate, -1);
  const previousStartDate = addDaysIso(previousEndDate, -(dayCount - 1));

  return {
    preset: params.preset,
    todayDate,
    startDate,
    endDate,
    previousStartDate,
    previousEndDate,
    dayCount,
  };
}

export function computeGrowthPercent(currentCents: number, previousCents: number): number | null {
  if (previousCents === 0) {
    if (currentCents === 0) return null;
    return 100;
  }
  return Number((((currentCents - previousCents) / Math.abs(previousCents)) * 100).toFixed(1));
}
