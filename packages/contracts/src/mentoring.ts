import { z } from 'zod';

export const MENTORING_STATUS = {
  Active: 'ACTIVE',
  Expired: 'EXPIRED',
  Cancelled: 'CANCELLED',
} as const;
export type MentoringStatus = (typeof MENTORING_STATUS)[keyof typeof MENTORING_STATUS];

export const MENTORING_BUCKET = {
  Active: 'active',
  Inactive: 'inactive',
  All: 'all',
} as const;
export type MentoringBucket = (typeof MENTORING_BUCKET)[keyof typeof MENTORING_BUCKET];

export const mentoringListQuerySchema = z.object({
  bucket: z
    .enum([MENTORING_BUCKET.Active, MENTORING_BUCKET.Inactive, MENTORING_BUCKET.All])
    .default(MENTORING_BUCKET.Active),
  inactiveReason: z.enum([MENTORING_STATUS.Expired, MENTORING_STATUS.Cancelled]).optional(),
  productId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type MentoringListQuery = z.infer<typeof mentoringListQuerySchema>;

export const updateMentoringRecordSchema = z.object({
  customerPhone: z.string().trim().max(32).nullable().optional(),
  customerAddress: z.string().trim().max(300).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  status: z.enum([MENTORING_STATUS.Active, MENTORING_STATUS.Cancelled]).optional(),
});
export type UpdateMentoringRecordInput = z.infer<typeof updateMentoringRecordSchema>;
