import { MENTORING_STATUS, type MentoringStatus } from '@repo/contracts';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

function parseIsoDateParts(isoDate: string): { year: number; month: number; day: number } {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) {
    throw new Error(`Invalid ISO date format: ${isoDate}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function toUtcMs(isoDate: string): number {
  const { year, month, day } = parseIsoDateParts(isoDate);
  return Date.UTC(year, month - 1, day);
}

export function getTodayIsoDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Adds whole calendar months to an ISO `YYYY-MM-DD` date, clamping end-of-month dates cleanly.
 */
export function addMonthsIsoDate(isoDate: string, months: number): string {
  const { year, month, day } = parseIsoDateParts(isoDate);
  const safeMonths = Math.max(0, Math.trunc(months));
  const totalMonths = month - 1 + safeMonths;
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDayInMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(day, maxDayInMonth);
  const mm = String(targetMonth).padStart(2, '0');
  const dd = String(targetDay).padStart(2, '0');
  return `${String(targetYear)}-${mm}-${dd}`;
}

export function diffIsoDays(fromIso: string, toIso: string): number {
  return Math.round((toUtcMs(toIso) - toUtcMs(fromIso)) / MS_PER_DAY);
}

export function isQualifiedForMentoring(params: {
  readonly hasMentoringBenefit: boolean;
  readonly durationMonths: number;
  readonly minQty: number;
  readonly purchasedQty: number;
}): boolean {
  if (!params.hasMentoringBenefit || params.durationMonths < 1) {
    return false;
  }
  return params.purchasedQty + 1e-9 >= params.minQty;
}

export function evaluateMentoringStatus(params: {
  readonly storedStatus: string;
  readonly endDate: string;
  readonly todayIso: string;
}): {
  readonly effectiveStatus: MentoringStatus;
  readonly isRunning: boolean;
  readonly remainingDays: number | null;
} {
  if (params.storedStatus === MENTORING_STATUS.Cancelled) {
    return {
      effectiveStatus: MENTORING_STATUS.Cancelled,
      isRunning: false,
      remainingDays: null,
    };
  }

  if (params.storedStatus === MENTORING_STATUS.Expired || params.endDate < params.todayIso) {
    return {
      effectiveStatus: MENTORING_STATUS.Expired,
      isRunning: false,
      remainingDays: null,
    };
  }

  return {
    effectiveStatus: MENTORING_STATUS.Active,
    isRunning: true,
    remainingDays: Math.max(0, diffIsoDays(params.todayIso, params.endDate)),
  };
}
