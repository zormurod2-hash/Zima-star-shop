import type { Config, Context } from '@netlify/functions'
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { gifts, orders, premiumPlans, topups, transactions, users } from '../../db/schema.js'
import type { Catalog, CreateOrder, Me } from '../../shared/types.js'
import { ApiError, fail, json, readJson } from '../lib/http.js'
import { createOrder, giftPrice, quote, toOrder } from '../lib/orders.js'
import { getSettings, publicSettings } from '../lib/settings.js'
import { fetchTelegramFile, verifyInitData } from '../lib/telegram.js'
import { createTopup, imageType } from '../lib/topups.js'
import { upsertUser, type User } from '../lib/users.js'

async function catalog(): Promise<Catalog> {
  const s = await getSettings()
  const [plans, list] = await Promise.all([
    db.select().from(premiumPlans).where(eq(premiumPlans.active, true)).orderBy(asc(premiumPlans.months)),
    db.select().from(gifts).where(and(eq(gifts.active, true), eq(gifts.available, true))).orderBy(asc(gifts.sort), asc(gifts.starCount)),
  ])
  const { autoDeliver: _a, cardNumber: _n, cardHolder: _h, cardBank: _b, ...settings } = publicSettings(s)
  return {
    settings,
    plans: s.premiumOn ? plans : [],
    gifts: s.giftsOn ? list.map((g) => ({
      id: g.id, title: g.title, emoji: g.emoji, starCount: g.starCount, price: giftPrice(g, s),
      limited: g.limited, remaining: g.remaining, hasImage: g.thumbFileId !== null,
    })) : [],
  }
}

async function giftImage(id: string): Promise<Response> {
  const [gift] = await db.select({ file: gifts.thumbFileId }).from(gifts).where(eq(gifts.id, id))
  const bytes = gift?.file ? await fetchTelegramFile(gift.file) : null
  const type = bytes && imageType(new Uint8Array(bytes))
  if (!bytes || !type) throw new ApiError(404, 'Rasm topilmadi')
  return new Response(bytes, {
    headers: {
      'Content-Type': type,
      'Cache-Control': 'public, max-age=86400',
      'Netlify-CDN-Cache-Control': 'public, durable, max-age=604800',
    },
  })
}

async function signIn(req: Request): Promise<User> {
  const launch = verifyInitData(req.headers.get('x-telegram-init-data') ?? '')
  if (!launch) throw new ApiError(401, 'Ilovani Telegram ichidan qayta oching', 'auth')
  const user = await upsertUser(launch.user, launch.startParam)
  if (user.blocked) throw new ApiError(403, 'Hisobingiz bloklangan. Yordamga murojaat qiling.', 'blocked')
  return user
}

async function me(user: User): Promise<Me> {
  const [s, [{ n }], [{ earned }]] = await Promise.all([
    getSettings(),
    db.select({ n: sql<number>`count(*)::int` }).from(users).where(eq(users.referrerId, user.id)),
    db.select({ earned: sql<number>`coalesce(sum(${transactions.amount}), 0)::float8` }).from(transactions)
      .where(and(eq(transactions.userId, user.id), eq(transactions.type, 'referral'))),
  ])
  return {
    id: user.id, telegramId: user.telegramId, username: user.username, firstName: user.firstName, balance: user.balance,
    card: s.cardNumber ? { number: s.cardNumber, holder: s.cardHolder, bank: s.cardBank } : null,
    referrals: n, referralEarned: earned,
  }
}

async function history(user: User) {
  const [orderRows, topupRows, txRows] = await Promise.all([
    db.select().from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.id)).limit(50),
    db.select().from(topups).where(eq(topups.userId, user.id)).orderBy(desc(topups.id)).limit(20),
    db.select().from(transactions).where(eq(transactions.userId, user.id)).orderBy(desc(transactions.id)).limit(50),
  ])
  return {
    orders: orderRows.map(toOrder),
    topups: topupRows.map((t) => ({ id: t.id, amount: t.amount, status: t.status, note: t.note, createdAt: t.createdAt })),
    transactions: txRows.map((t) => ({ id: t.id, type: t.type, amount: t.amount, balanceAfter: t.balanceAfter, note: t.note, createdAt: t.createdAt })),
  }
}

export default async (req: Request, context: Context) => {
  try {
    const route = `${req.method} ${new URL(req.url).pathname.replace('/api/shop/', '')}`
    if (route === 'GET catalog') return json(await catalog())
    const image = /^GET gift-image\/(\d{1,30})$/.exec(route)
    if (image) return await giftImage(image[1])

    const user = await signIn(req)
    switch (route) {
      case 'GET me': return json(await me(user))
      case 'GET history': return json(await history(user))
      case 'POST quote': {
        const q = await quote(user, await readJson<CreateOrder>(req), await getSettings())
        return json({ amount: q.amount, discount: q.discount })
      }
      case 'POST orders': return json(toOrder(await createOrder(user, await readJson<CreateOrder>(req))), 201)
      case 'POST topups': {
        const form = await req.formData().catch(() => { throw new ApiError(400, 'So‘rov formati noto‘g‘ri') })
        const t = await createTopup(user, form)
        return json({ id: t.id, status: t.status }, 201)
      }
    }
    throw new ApiError(404, 'Topilmadi')
  } catch (err) {
    return fail(err)
  }
}

export const config: Config = {
  path: '/api/shop/*',
  rateLimit: { windowSize: 60, windowLimit: 600, aggregateBy: ['ip', 'domain'] },
}
