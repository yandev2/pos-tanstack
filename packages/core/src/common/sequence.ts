import { documentSequences, type DbClient } from '@repo/db';
import { sql } from 'drizzle-orm';

export type DbOrTx = Pick<DbClient, 'select' | 'insert' | 'update' | 'delete'>;

export async function nextDocumentNumber(
  db: DbOrTx,
  code: string,
  defaultPrefix: string,
  isoDate: string,
): Promise<string> {
  const [updated] = await db
    .insert(documentSequences)
    .values({
      code,
      prefix: defaultPrefix,
      lastNumber: 1,
    })
    .onConflictDoUpdate({
      target: documentSequences.code,
      set: {
        lastNumber: sql`${documentSequences.lastNumber} + 1`,
        updatedAt: new Date(),
      },
    })
    .returning({
      prefix: documentSequences.prefix,
      lastNumber: documentSequences.lastNumber,
    });

  const prefix = updated?.prefix ?? defaultPrefix;
  const seq = updated?.lastNumber ?? 1;
  const ym = isoDate.slice(0, 7).replace('-', '');
  return `${prefix}-${ym}-${String(seq).padStart(4, '0')}`;
}
