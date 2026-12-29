import type { Config } from '@netlify/functions'
import { and, asc, eq, gt, sql } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { broadcasts, users } from '../../db/schema.js'
import { startBroadcast } from '../lib/broadcast.js'
import { siteUrl } from '../lib/http.js'
import { botToken, derivedSecret, esc, safeEqual, send } from '../lib/telegram.js'

const TIME_BUDGET = 12 * 60 * 1000
const BATCH = 20
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Sends one message to everyone, about 20 per second, saving its position after every batch. */
export default async (req: Request) => {
  if (!botToken() || !safeEqual(req.headers.get('x-internal-key') ?? '', derivedSecret('internal'))) return
  const { id } = await req.json() as { id: number }
  const [job] = await db.update(broadcasts).set({ status: 'sending' })
    .where(and(eq(broadcasts.id, id), eq(broadcasts.status, 'queued'))).returning()
  if (!job) return

  const started = Date.now()
  const keyboard = job.withButton ? [[{ text: 'Do‘konni ochish', web_app: { url: siteUrl(req) } }]] : undefined
  let last = job.lastUserId
  try {
    while (Date.now() - started < TIME_BUDGET) {
      const batch = await db.select().from(users)
        .where(and(gt(users.id, last), eq(users.blocked, false), eq(users.unreachable, false)))
        .orderBy(asc(users.id)).limit(BATCH)
      if (!batch.length) {
        await db.update(broadcasts).set({ status: 'done' }).where(eq(broadcasts.id, id))
        return
      }
      const tick = Date.now()
      const results = await Promise.all(batch.map(async (user) => {
        let r = await send(user.telegramId, esc(job.text), keyboard)
        if (!r.ok && r.retryAfter) {
          await wait((r.retryAfter + 1) * 1000)
          r = await send(user.telegramId, esc(job.text), keyboard)
        }
        if (!r.ok && (r.status === 403 || /chat not found/i.test(r.error))) {
          await db.update(users).set({ unreachable: true }).where(eq(users.id, user.id))
        }
        return r.ok
      }))
      last = batch[batch.length - 1].id
      const sent = results.filter(Boolean).length
      await db.update(broadcasts).set({
        lastUserId: last, sent: sql`${broadcasts.sent} + ${sent}`, failed: sql`${broadcasts.failed} + ${batch.length - sent}`,
      }).where(eq(broadcasts.id, id))
      await wait(Math.max(0, 1000 - (Date.now() - tick)))
    }
  } catch (err) {
    await db.update(broadcasts).set({ status: 'queued' }).where(eq(broadcasts.id, id))
    throw err
  }
  await db.update(broadcasts).set({ status: 'queued' }).where(eq(broadcasts.id, id))
  await startBroadcast(req, id)
}

export const config: Config = { path: '/api/internal/broadcast', background: true }
