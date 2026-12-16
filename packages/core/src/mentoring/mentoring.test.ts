import { MENTORING_STATUS } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import {
  addMonthsIsoDate,
  evaluateMentoringStatus,
  isQualifiedForMentoring,
} from './mentoring-utils.js';

describe('@repo/core mentoring benefit logic', () => {
  it('computes calendar month end dates accurately including leap and short months', () => {
    expect(addMonthsIsoDate('2026-12-14', 12)).toBe('2027-12-14');
    expect(addMonthsIsoDate('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsIsoDate('2024-01-31', 1)).toBe('2024-02-29');
  });

  it('qualifies mentoring only when benefit switch is ON and qty meets minimum', () => {
    expect(
      isQualifiedForMentoring({
        hasMentoringBenefit: true,
        durationMonths: 12,
        minQty: 100,
        purchasedQty: 100,
      }),
    ).toBe(true);

    expect(
      isQualifiedForMentoring({
        hasMentoringBenefit: true,
        durationMonths: 12,
        minQty: 100,
        purchasedQty: 99,
      }),
    ).toBe(false);

    expect(
      isQualifiedForMentoring({
        hasMentoringBenefit: false,
        durationMonths: 12,
        minQty: 1,
        purchasedQty: 500,
      }),
    ).toBe(false);
  });

  it('evaluates running vs expired vs cancelled status deterministically', () => {
    expect(
      evaluateMentoringStatus({
        storedStatus: MENTORING_STATUS.Active,
        endDate: '2026-12-20',
        todayIso: '2026-12-14',
      }),
    ).toEqual({
      effectiveStatus: MENTORING_STATUS.Active,
      isRunning: true,
      remainingDays: 6,
    });

    expect(
      evaluateMentoringStatus({
        storedStatus: MENTORING_STATUS.Active,
        endDate: '2026-12-13',
        todayIso: '2026-12-14',
      }),
    ).toEqual({
      effectiveStatus: MENTORING_STATUS.Expired,
      isRunning: false,
      remainingDays: null,
    });

    expect(
      evaluateMentoringStatus({
        storedStatus: MENTORING_STATUS.Cancelled,
        endDate: '2027-06-14',
        todayIso: '2026-12-14',
      }),
    ).toEqual({
      effectiveStatus: MENTORING_STATUS.Cancelled,
      isRunning: false,
      remainingDays: null,
    });
  });
});
