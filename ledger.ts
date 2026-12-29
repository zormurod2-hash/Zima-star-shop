import { eq, sql } from 'drizzle-orm'
import type { Tx } from '../../db/index.js'
import { transactions, users } from '../../db/schema.js'
import type { TxType } from '../../shared/types.js'
import { ApiError } from './http.js'

/** The only place a balance changes: every movement gets a ledger row in the same transaction. */
export async function moveMoney(tx: Tx, entry: {
  userId: number; type: TxType; amount: number; orderId?: number; topupId?: number; note?: string
}): Promise<number> {
  const [row] = await tx.update(users)
    .set({ balance: sql`${users.balance} + ${entry.amount}` })
    .where(sql`${eq(users.id, entry.userId)} and ${users.balance} + ${entry.amount} >= 0`)
    .returning({ balance: users.balance })
  if (!row) throw new ApiError(402, 'Hisobda mablag‘ yetarli emas', 'balance')
  await tx.insert(transactions).values({ ...entry, balanceAfter: row.balance })
  return row.balance
}
