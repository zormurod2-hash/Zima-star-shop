import { desc, eq, sql } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { users } from '../../db/schema.js'
import type { TgUser } from './telegram.js'

export type User = typeof users.$inferSelect

/** Creates or refreshes the account. The referrer is only recorded on the very first visit. */
export async function upsertUser(from: TgUser, startParam = '', reachable = false): Promise<User> {
  const profile = {
    username: from.username ?? null,
    firstName: from.first_name ?? '',
    lastName: from.last_name ?? null,
    lastSeenAt: new Date(),
    ...(reachable && { unreachable: false }),
  }
  const [known] = await db.update(users).set(profile).where(eq(users.telegramId, from.id)).returning()
  if (known) return known

  let referrerId: number | null = null
  const ref = /^ref_(\d{1,9})$/.exec(startParam)
  if (ref) {
    const [referrer] = await db.select({ id: users.id }).from(users).where(eq(users.id, Number(ref[1])))
    referrerId = referrer?.id ?? null
  }
  const [created] = await db.insert(users).values({ telegramId: from.id, referrerId, ...profile })
    .onConflictDoUpdate({ target: users.telegramId, set: profile }).returning()
  return created
}

export async function findByUsername(username: string): Promise<User | undefined> {
  const [user] = await db.select().from(users)
    .where(sql`lower(${users.username}) = ${username.toLowerCase()}`)
    .orderBy(desc(users.lastSeenAt)).limit(1)
  return user
}
