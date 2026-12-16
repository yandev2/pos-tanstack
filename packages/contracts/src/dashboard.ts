import { z } from 'zod';
import { PRODUCT_TYPE } from './constants.js';

export const DASHBOARD_PRESET = {
  SevenDays: '7d',
  FourteenDays: '14d',
  ThirtyDays: '30d',
  ThisMonth: 'month',
  Custom: 'custom',
} as const;
export type DashboardPreset = (typeof DASHBOARD_PRESET)[keyof typeof DASHBOARD_PRESET];

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const dashboardSummaryQuerySchema = z.object({
  preset: z
    .enum([
      DASHBOARD_PRESET.SevenDays,
      DASHBOARD_PRESET.FourteenDays,
      DASHBOARD_PRESET.ThirtyDays,
      DASHBOARD_PRESET.ThisMonth,
      DASHBOARD_PRESET.Custom,
    ])
    .default(DASHBOARD_PRESET.FourteenDays),
  startDate: z.string().regex(isoDateRegex).optional(),
  endDate: z.string().regex(isoDateRegex).optional(),
  productType: z.enum([PRODUCT_TYPE.BibitSawit, PRODUCT_TYPE.Pupuk]).optional(),
});
export type DashboardSummaryQuery = z.infer<typeof dashboardSummaryQuerySchema>;
