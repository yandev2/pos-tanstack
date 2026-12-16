import { DASHBOARD_PRESET } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { createCacheService } from '../cache/cache-service.js';
import {
  computeGrowthPercent,
  enumerateIsoDates,
  resolveDashboardDateWindow,
} from './dashboard-utils.js';

describe('@repo/core dashboard analytics & cache helpers', () => {
  it('resolves presets and matching previous comparison periods accurately', () => {
    const now = new Date('2026-12-15T01:00:00.000Z');
    const win7 = resolveDashboardDateWindow({ preset: DASHBOARD_PRESET.SevenDays, now });
    expect(win7.startDate).toBe('2026-12-09');
    expect(win7.endDate).toBe('2026-12-15');
    expect(win7.dayCount).toBe(7);
    expect(win7.previousStartDate).toBe('2026-12-02');
    expect(win7.previousEndDate).toBe('2026-12-08');

    const winMonth = resolveDashboardDateWindow({ preset: DASHBOARD_PRESET.ThisMonth, now });
    expect(winMonth.startDate).toBe('2026-12-01');
    expect(winMonth.endDate).toBe('2026-12-15');
    expect(winMonth.dayCount).toBe(15);

    const days = enumerateIsoDates(win7.startDate, win7.endDate);
    expect(days).toHaveLength(7);
  });

  it('computes growth percentages cleanly including zero baselines', () => {
    expect(computeGrowthPercent(150000, 100000)).toBe(50);
    expect(computeGrowthPercent(80000, 100000)).toBe(-20);
    expect(computeGrowthPercent(50000, 0)).toBe(100);
    expect(computeGrowthPercent(0, 0)).toBeNull();
  });

  it('supports bounded in-memory cache fallback and version bumping cleanly', async () => {
    const cache = createCacheService({ isProduction: false });
    expect(cache.getEngineName()).toBe('memory');
    expect(cache.isRedisActive()).toBe(false);

    const v1 = await cache.getVersion('pos:dashboard:version');
    expect(v1).toBe(1);

    await cache.setJson('k1', { ok: true }, 30);
    expect(await cache.getJson<{ ok: boolean }>('k1')).toEqual({ ok: true });

    const v2 = await cache.bumpVersion('pos:dashboard:version');
    expect(v2).toBe(2);
    await cache.close();
  });
});
