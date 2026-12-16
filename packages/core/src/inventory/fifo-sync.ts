import { productBatches, products, type DbClient } from '@repo/db';
import { and, asc, eq, gt } from 'drizzle-orm';

/**
 * Synchronizes `products.lastPurchasePrice` and `products.sellingPrice` to the
 * oldest active batch with remaining stock (`remainingQty > 0`, FIFO front batch).
 *
 * If all batches are exhausted (`remainingQty <= 0`), retains existing fallback prices
 * on `products` so reference prices remain available for subsequent inbound entries.
 */
export async function syncProductActiveFifoPrices(
  dbOrTx: Pick<DbClient, 'select' | 'update'>,
  productId: string,
): Promise<void> {
  const [frontBatch] = await dbOrTx
    .select({
      unitCost: productBatches.unitCost,
      sellingPrice: productBatches.sellingPrice,
    })
    .from(productBatches)
    .where(
      and(
        eq(productBatches.productId, productId),
        eq(productBatches.isActive, true),
        gt(productBatches.remainingQty, '0'),
      ),
    )
    .orderBy(asc(productBatches.receivedAt), asc(productBatches.createdAt))
    .limit(1);

  if (!frontBatch) {
    return;
  }

  await dbOrTx
    .update(products)
    .set({
      lastPurchasePrice: frontBatch.unitCost,
      sellingPrice: frontBatch.sellingPrice,
      updatedAt: new Date(),
    })
    .where(eq(products.id, productId));
}
