import {
  ERROR_CODE,
  MENTORING_BUCKET,
  MENTORING_STATUS,
  type MentoringListQuery,
  type MentoringStatus,
  type UpdateMentoringRecordInput,
} from '@repo/contracts';
import { mentoringRecords, sales, type DbClient } from '@repo/db';
import { and, asc, desc, eq, gte, ilike, lt, or, sql } from 'drizzle-orm';
import { DomainError } from '../common/errors.js';
import { evaluateMentoringStatus, getTodayIsoDate } from './mentoring-utils.js';

export interface MentoringRecordRow {
  readonly id: string;
  readonly mentoringNumber: string;
  readonly saleId: string;
  readonly invoiceNumber: string;
  readonly saleItemId: string;
  readonly productId: string;
  readonly productNameSnapshot: string;
  readonly unitSnapshot: string;
  readonly qtyPurchased: string;
  readonly minQtySnapshot: string;
  readonly durationMonthsSnapshot: number;
  readonly customerName: string;
  readonly customerPhone: string | null;
  readonly customerAddress: string | null;
  readonly startDate: string;
  readonly endDate: string;
  readonly storedStatus: string;
  readonly effectiveStatus: MentoringStatus;
  readonly isRunning: boolean;
  readonly remainingDays: number | null;
  readonly notes: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface MentoringListSummary {
  readonly activeCount: number;
  readonly inactiveCount: number;
  readonly expiringSoonCount: number;
  readonly expiredCount: number;
  readonly cancelledCount: number;
  readonly totalCount: number;
}

export interface MentoringListResponse {
  readonly items: readonly MentoringRecordRow[];
  readonly summary: MentoringListSummary;
}

export interface MentoringServiceContract {
  listRecords(query: MentoringListQuery, now?: Date): Promise<MentoringListResponse>;
  getRecordById(id: string, now?: Date): Promise<MentoringRecordRow>;
  updateRecord(
    id: string,
    input: UpdateMentoringRecordInput,
    userId: string,
    now?: Date,
  ): Promise<MentoringRecordRow>;
}

function mapMentoringRow(
  row: {
    readonly record: typeof mentoringRecords.$inferSelect;
    readonly invoiceNumber: string;
  },
  todayIso: string,
): MentoringRecordRow {
  const { record, invoiceNumber } = row;
  const evalStatus = evaluateMentoringStatus({
    storedStatus: record.status,
    endDate: record.endDate,
    todayIso,
  });

  return {
    id: record.id,
    mentoringNumber: record.mentoringNumber,
    saleId: record.saleId,
    invoiceNumber,
    saleItemId: record.saleItemId,
    productId: record.productId,
    productNameSnapshot: record.productNameSnapshot,
    unitSnapshot: record.unitSnapshot,
    qtyPurchased: record.qtyPurchased,
    minQtySnapshot: record.minQtySnapshot,
    durationMonthsSnapshot: record.durationMonthsSnapshot,
    customerName: record.customerName,
    customerPhone: record.customerPhone,
    customerAddress: record.customerAddress,
    startDate: record.startDate,
    endDate: record.endDate,
    storedStatus: record.status,
    effectiveStatus: evalStatus.effectiveStatus,
    isRunning: evalStatus.isRunning,
    remainingDays: evalStatus.remainingDays,
    notes: record.notes,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function createMentoringService(db: DbClient): MentoringServiceContract {
  return {
    async listRecords(query, now = new Date()) {
      const todayIso = getTodayIsoDate(now);
      const conditions = [];

      if (query.productId) {
        conditions.push(eq(mentoringRecords.productId, query.productId));
      }

      const q = query.search?.trim();
      if (q) {
        conditions.push(
          or(
            ilike(mentoringRecords.mentoringNumber, `%${q}%`),
            ilike(mentoringRecords.customerName, `%${q}%`),
            ilike(mentoringRecords.customerPhone, `%${q}%`),
            ilike(mentoringRecords.productNameSnapshot, `%${q}%`),
            ilike(sales.invoiceNumber, `%${q}%`),
          ),
        );
      }

      if (query.bucket === MENTORING_BUCKET.Active) {
        conditions.push(
          and(
            eq(mentoringRecords.status, MENTORING_STATUS.Active),
            gte(mentoringRecords.endDate, todayIso),
          ),
        );
      } else if (query.bucket === MENTORING_BUCKET.Inactive) {
        if (query.inactiveReason === MENTORING_STATUS.Cancelled) {
          conditions.push(eq(mentoringRecords.status, MENTORING_STATUS.Cancelled));
        } else if (query.inactiveReason === MENTORING_STATUS.Expired) {
          conditions.push(
            or(
              eq(mentoringRecords.status, MENTORING_STATUS.Expired),
              and(
                eq(mentoringRecords.status, MENTORING_STATUS.Active),
                lt(mentoringRecords.endDate, todayIso),
              ),
            ),
          );
        } else {
          conditions.push(
            or(
              eq(mentoringRecords.status, MENTORING_STATUS.Cancelled),
              eq(mentoringRecords.status, MENTORING_STATUS.Expired),
              and(
                eq(mentoringRecords.status, MENTORING_STATUS.Active),
                lt(mentoringRecords.endDate, todayIso),
              ),
            ),
          );
        }
      }

      const soonDate = new Date(now.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);

      const [rows, summaryRows] = await Promise.all([
        db
          .select({
            record: mentoringRecords,
            invoiceNumber: sales.invoiceNumber,
          })
          .from(mentoringRecords)
          .innerJoin(sales, eq(mentoringRecords.saleId, sales.id))
          .where(conditions.length > 0 ? and(...conditions) : undefined)
          .orderBy(
            query.bucket === MENTORING_BUCKET.Active
              ? asc(mentoringRecords.endDate)
              : desc(mentoringRecords.endDate),
            desc(mentoringRecords.createdAt),
          )
          .limit(query.limit)
          .offset(query.offset),
        db
          .select({
            activeCount: sql<number>`count(*) filter (where ${mentoringRecords.status} = 'ACTIVE' and ${mentoringRecords.endDate} >= ${todayIso})::int`,
            expiringSoonCount: sql<number>`count(*) filter (where ${mentoringRecords.status} = 'ACTIVE' and ${mentoringRecords.endDate} >= ${todayIso} and ${mentoringRecords.endDate} <= ${soonDate})::int`,
            expiredCount: sql<number>`count(*) filter (where ${mentoringRecords.status} = 'EXPIRED' or (${mentoringRecords.status} = 'ACTIVE' and ${mentoringRecords.endDate} < ${todayIso}))::int`,
            cancelledCount: sql<number>`count(*) filter (where ${mentoringRecords.status} = 'CANCELLED')::int`,
            totalCount: sql<number>`count(*)::int`,
          })
          .from(mentoringRecords),
      ]);

      const agg = summaryRows[0];
      const activeCount = agg?.activeCount ?? 0;
      const expiredCount = agg?.expiredCount ?? 0;
      const cancelledCount = agg?.cancelledCount ?? 0;
      const totalCount = agg?.totalCount ?? 0;

      return {
        items: rows.map((r) => mapMentoringRow(r, todayIso)),
        summary: {
          activeCount,
          inactiveCount: expiredCount + cancelledCount,
          expiringSoonCount: agg?.expiringSoonCount ?? 0,
          expiredCount,
          cancelledCount,
          totalCount,
        },
      };
    },

    async getRecordById(id, now = new Date()) {
      const todayIso = getTodayIsoDate(now);
      const [row] = await db
        .select({
          record: mentoringRecords,
          invoiceNumber: sales.invoiceNumber,
        })
        .from(mentoringRecords)
        .innerJoin(sales, eq(mentoringRecords.saleId, sales.id))
        .where(eq(mentoringRecords.id, id))
        .limit(1);

      if (!row) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Data pendampingan tidak ditemukan.');
      }

      return mapMentoringRow(row, todayIso);
    },

    async updateRecord(id, input, userId, now = new Date()) {
      const todayIso = getTodayIsoDate(now);
      const [existing] = await db
        .select({
          record: mentoringRecords,
          invoiceNumber: sales.invoiceNumber,
        })
        .from(mentoringRecords)
        .innerJoin(sales, eq(mentoringRecords.saleId, sales.id))
        .where(eq(mentoringRecords.id, id))
        .limit(1);

      if (!existing) {
        throw new DomainError(ERROR_CODE.NotFound, 404, 'Data pendampingan tidak ditemukan.');
      }

      if (input.status === MENTORING_STATUS.Active && existing.record.endDate < todayIso) {
        throw new DomainError(
          ERROR_CODE.ValidationError,
          400,
          'Pendampingan yang sudah melewati tanggal berakhir tidak dapat diaktifkan kembali.',
        );
      }

      const [updated] = await db
        .update(mentoringRecords)
        .set({
          customerPhone:
            input.customerPhone !== undefined
              ? input.customerPhone?.trim() || null
              : existing.record.customerPhone,
          customerAddress:
            input.customerAddress !== undefined
              ? input.customerAddress?.trim() || null
              : existing.record.customerAddress,
          notes: input.notes !== undefined ? input.notes?.trim() || null : existing.record.notes,
          status: input.status ?? existing.record.status,
          updatedBy: userId,
          updatedAt: new Date(),
        })
        .where(eq(mentoringRecords.id, id))
        .returning();

      if (!updated) {
        throw new DomainError(ERROR_CODE.InternalError, 400, 'Gagal memperbarui pendampingan.');
      }

      return mapMentoringRow({ record: updated, invoiceNumber: existing.invoiceNumber }, todayIso);
    },
  };
}
