import { randomBytes } from 'node:crypto'
import type { Config, Context } from '@netlify/functions'
import { and, asc, desc, eq, ilike, ne, or, sql, type SQL } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { broadcasts, gifts, orders, premiumPlans, promoCodes, topups, transactions, users } from '../../db/schema.js'
import { num, parseUsername } from '../../shared/format.js'
import type { AdminGift, AdminOrder, AdminTopup, AdminUser, BotStatus, Dashboard, OrderStatus, Settings, TopupStatus } from '../../shared/types.js'
import { logout, requireAdmin } from '../lib/admin-auth.js'
import { startBroadcast } from '../lib/broadcast.js'
import { ApiError, bad, fail, int, json, readJson, siteUrl, str } from '../lib/http.js'
import { moveMoney } from '../lib/ledger.js'
import { balanceLine } from '../lib/notify.js'
import { cancel, complete, deliver, giftPrice, OPEN_STATUSES, toOrder } from '../lib/orders.js'
import { getSettings, publicSettings, saveSettings } from '../lib/settings.js'
import { botToken, derivedSecret, esc, send, tg } from '../lib/telegram.js'
import { imageType, receipts, reviewTopup } from '../lib/topups.js'

const PAGE = 30
const PRICE_MAX = 1_000_000_000

const userRef = { id: users.id, telegramId: users.telegramId, username: users.username, firstName: users.firstName }

async function dashboard(): Promise<Dashboard> {
  const local = sql`(${orders.createdAt} at time zone 'Asia/Tashkent')`
  const today = sql`(now() at time zone 'Asia/Tashkent')::date`
  const revenue = sql<number>`coalesce(sum(${orders.amount}), 0)::float8`
  const count = sql<number>`count(*)::int`
  const paid = ne(orders.status, 'cancelled')
  const last30 = and(paid, sql`${local}::date > ${today} - 30`)
  const [days, services, [month], [people], [waiting], [pay]] = await Promise.all([
    db.select({ day: sql<string>`to_char(${local}, 'YYYY-MM-DD')`.as('day'), revenue, orders: count }).from(orders)
      .where(and(paid, sql`${local}::date > ${today} - 14`)).groupBy(sql`1`),
    db.select({ type: orders.type, revenue, orders: count }).from(orders).where(last30).groupBy(orders.type),
    db.select({ revenue, orders: count }).from(orders).where(last30),
    db.select({
      total: count,
      today: sql<number>`count(*) filter (where (${users.createdAt} at time zone 'Asia/Tashkent')::date = ${today})::int`,
      balances: sql<number>`coalesce(sum(${users.balance}), 0)::float8`,
    }).from(users),
    db.select({ n: count }).from(orders).where(OPEN_STATUSES),
    db.select({ n: count }).from(topups).where(eq(topups.status, 'pending')),
  ])
  const byDay = new Map(days.map((d) => [d.day, d]))
  const tashkentNow = Date.now() + 5 * 3_600_000
  const filled = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(tashkentNow - (13 - i) * 86_400_000).toISOString().slice(0, 10)
    return byDay.get(day) ?? { day, revenue: 0, orders: 0 }
  })
  return {
    today: { revenue: filled[13].revenue, orders: filled[13].orders, users: people.today },
    month, users: people.total, balances: people.balances,
    pendingOrders: waiting.n, pendingTopups: pay.n, days: filled, services,
  }
}

const pageOf = (url: URL) => Math.max(0, Math.min(10_000, Number(url.searchParams.get('page')) || 0)) * PAGE
const paged = <T,>(rows: T[]) => ({ items: rows.slice(0, PAGE), more: rows.length > PAGE })

/** Matches an order or account number, a Telegram ID, a username or a first name. */
function search(url: URL, idColumn?: typeof orders.id | typeof topups.id | typeof users.id): SQL | undefined {
  const q = (url.searchParams.get('q') ?? '').trim().replace(/^[@#]/, '').slice(0, 64)
  if (!q) return
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  const n = /^\d{1,15}$/.test(q) ? Number(q) : null
  return or(
    ilike(users.username, like), ilike(users.firstName, like),
    n !== null ? eq(users.telegramId, n) : undefined,
    n !== null && idColumn && n < 2 ** 31 ? eq(idColumn, n) : undefined,
  )
}

async function listOrders(url: URL) {
  const status = url.searchParams.get('status')
  const rows = await db.select({ order: orders, user: userRef }).from(orders).innerJoin(users, eq(users.id, orders.userId))
    .where(and(status === 'open' ? OPEN_STATUSES : status ? eq(orders.status, status as OrderStatus) : undefined, search(url, orders.id)))
    .orderBy(status === 'open' ? asc(orders.id) : desc(orders.id)).limit(PAGE + 1).offset(pageOf(url))
  return paged(rows.map(({ order, user }): AdminOrder => ({ ...toOrder(order), error: order.error, user })))
}

async function listTopups(url: URL) {
  const status = url.searchParams.get('status')
  const rows = await db.select({ t: topups, user: userRef }).from(topups).innerJoin(users, eq(users.id, topups.userId))
    .where(and(status ? eq(topups.status, status as TopupStatus) : undefined, search(url, topups.id)))
    .orderBy(status === 'pending' ? asc(topups.id) : desc(topups.id)).limit(PAGE + 1).offset(pageOf(url))
  return paged(rows.map(({ t, user }): AdminTopup => ({
    id: t.id, amount: t.amount, status: t.status, note: t.note, createdAt: t.createdAt.toISOString(), user,
  })))
}

async function listUsers(url: URL) {
  const rows = await db.select({
    ...userRef, balance: users.balance, blocked: users.blocked, createdAt: users.createdAt, lastSeenAt: users.lastSeenAt,
    orders: sql<number>`(select count(*)::int from orders o where o.user_id = "users"."id" and o.status <> 'cancelled')`,
    spent: sql<number>`(select coalesce(sum(o.amount), 0)::float8 from orders o where o.user_id = "users"."id" and o.status <> 'cancelled')`,
  }).from(users).where(search(url, users.id)).orderBy(desc(users.lastSeenAt)).limit(PAGE + 1).offset(pageOf(url))
  return paged(rows.map((u): AdminUser => ({ ...u, createdAt: u.createdAt.toISOString(), lastSeenAt: u.lastSeenAt.toISOString() })))
}

async function listCatalog() {
  const s = await getSettings()
  const [plans, list] = await Promise.all([
    db.select().from(premiumPlans).orderBy(asc(premiumPlans.months)),
    db.select().from(gifts).orderBy(asc(gifts.sort), asc(gifts.starCount), asc(gifts.id)),
  ])
  return {
    settings: publicSettings(s),
    plans,
    gifts: list.map((g): AdminGift => ({
      id: g.id, title: g.title, emoji: g.emoji, starCount: g.starCount, price: giftPrice(g, s), priceOverride: g.priceOverride,
      active: g.active, available: g.available, limited: g.limited, remaining: g.remaining, hasImage: g.thumbFileId !== null,
    })),
  }
}

/** Mirrors Telegram's current gift list. Titles, prices and on/off choices made in the panel are kept. */
async function syncGifts() {
  const r = await tg<{ gifts: { id: string; star_count: number; total_count?: number; remaining_count?: number; sticker: { emoji?: string; thumbnail?: { file_id: string } } }[] }>('getAvailableGifts')
  if (!r.ok) throw bad(`Telegram: ${r.error}`)
  const list = r.result.gifts
  await db.transaction(async (tx) => {
    await tx.update(gifts).set({ available: false })
    for (const g of list) {
      const live = {
        starCount: g.star_count, available: g.remaining_count !== 0, limited: g.total_count !== undefined,
        remaining: g.remaining_count ?? null, thumbFileId: g.sticker.thumbnail?.file_id ?? null,
      }
      await tx.insert(gifts).values({ id: g.id, title: `Sovg‘a, ${num(g.star_count)} Stars`, emoji: g.sticker.emoji ?? '', ...live })
        .onConflictDoUpdate({ target: gifts.id, set: live })
    }
  })
  return { count: list.length }
}

function readSettings(body: Partial<Settings>): Partial<Settings> {
  const out: Partial<Settings> = {}
  const has = (k: keyof Settings) => body[k] !== undefined
  for (const k of ['open', 'starsOn', 'premiumOn', 'giftsOn', 'autoDeliver'] as const) {
    if (has(k)) out[k] = body[k] === true
  }
  const ints: [keyof Settings & ('starPrice' | 'starsMin' | 'starsMax' | 'giftStarPrice' | 'minTopup' | 'maxTopup' | 'referralPercent'), string, number, number][] = [
    ['starPrice', '1 Star narxi', 1, 100_000], ['giftStarPrice', 'Sovg‘a uchun 1 Star narxi', 1, 100_000],
    ['starsMin', 'Eng kam Stars', 1, 1_000_000], ['starsMax', 'Eng ko‘p Stars', 1, 1_000_000],
    ['minTopup', 'Eng kam to‘ldirish', 1000, PRICE_MAX], ['maxTopup', 'Eng ko‘p to‘ldirish', 1000, PRICE_MAX],
    ['referralPercent', 'Referal foizi', 0, 50],
  ]
  for (const [k, label, min, max] of ints) if (has(k)) out[k] = int(body[k], label, min, max)
  if (has('shopName')) out.shopName = str(body.shopName, 'Do‘kon nomi', 40, true)
  if (has('cardHolder')) out.cardHolder = str(body.cardHolder, 'Karta egasi', 60)
  if (has('cardBank')) out.cardBank = str(body.cardBank, 'Bank', 40)
  if (has('cardNumber')) {
    out.cardNumber = str(body.cardNumber, 'Karta raqami', 30).replace(/\D/g, '')
    if (out.cardNumber && out.cardNumber.length !== 16) throw bad('Karta raqami 16 ta raqamdan iborat bo‘lishi kerak')
  }
  if (has('supportUsername')) {
    const raw = str(body.supportUsername, 'Yordam username', 80)
    const name = raw ? parseUsername(raw) : ''
    if (name === null) throw bad('Yordam username noto‘g‘ri')
    out.supportUsername = name
  }
  return out
}

async function botStatus(): Promise<BotStatus> {
  const { adminChats } = await getSettings()
  const base: BotStatus = { tokenSet: Boolean(botToken()), connected: false, username: null, starBalance: null, webhookError: null, adminChats: adminChats.length, error: null }
  if (!base.tokenSet) return base
  const [who, hook, stars] = await Promise.all([
    tg<{ username: string }>('getMe'),
    tg<{ url: string; last_error_message?: string; pending_update_count: number }>('getWebhookInfo'),
    tg<{ amount: number }>('getMyStarBalance'),
  ])
  if (!who.ok) return { ...base, error: who.error }
  return {
    ...base, username: who.result.username,
    connected: hook.ok && hook.result.url.endsWith('/api/telegram'),
    webhookError: hook.ok && hook.result.pending_update_count > 0 ? hook.result.last_error_message ?? null : null,
    starBalance: stars.ok ? stars.result.amount : null,
  }
}

async function connectBot(req: Request) {
  const site = siteUrl(req)
  if (!site.startsWith('https://')) throw bad('Bot faqat https manzilga ulanadi')
  const who = await tg<{ username: string }>('getMe')
  if (!who.ok) throw bad(`Telegram: ${who.error}`)
  const steps = [
    await tg('setWebhook', { url: `${site}/api/telegram`, secret_token: derivedSecret('webhook'), allowed_updates: ['message', 'callback_query'] }),
    await tg('setMyCommands', {
      commands: [
        { command: 'start', description: 'Do‘konni ochish' },
        { command: 'balans', description: 'Hisobim' },
        { command: 'buyurtmalar', description: 'So‘nggi buyurtmalar' },
        { command: 'yordam', description: 'Yordam' },
      ],
    }),
    await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Do‘kon', web_app: { url: site } } }),
  ]
  const failed = steps.find((s) => !s.ok)
  if (failed && !failed.ok) throw bad(`Telegram: ${failed.error}`)
  await saveSettings({ botUsername: who.result.username })
  return botStatus()
}

async function adminLink() {
  const s = await getSettings()
  if (!s.botUsername) throw bad('Avval botni ulang')
  const code = randomBytes(18).toString('base64url')
  await saveSettings({ adminLinkCode: code, adminLinkExpires: Date.now() + 15 * 60_000 })
  return { url: `https://t.me/${s.botUsername}?start=admin_${code}` }
}

async function patchUser(id: number, req: Request) {
  const body = await readJson<{ blocked?: boolean; adjust?: number; note?: string }>(req)
  if (body.blocked !== undefined) await db.update(users).set({ blocked: body.blocked === true }).where(eq(users.id, id))
  if (body.adjust !== undefined) {
    const amount = int(body.adjust, 'Summa', -PRICE_MAX, PRICE_MAX)
    if (!amount) throw bad('Summa nol bo‘lmasin')
    const note = str(body.note, 'Izoh', 200, true)
    const [user] = await db.select().from(users).where(eq(users.id, id))
    if (!user) throw new ApiError(404, 'Foydalanuvchi topilmadi')
    const balance = await db.transaction((tx) => moveMoney(tx, { userId: id, type: 'adjust', amount, note }))
    await send(user.telegramId, `<b>Hisobingiz o‘zgardi</b>\n${balanceLine(amount, balance)}\n${esc(note)}`)
  }
  return { ok: true }
}

async function userDetail(id: number) {
  const rows = await db.select().from(transactions).where(eq(transactions.userId, id)).orderBy(desc(transactions.id)).limit(30)
  return { transactions: rows.map((t) => ({ id: t.id, type: t.type, amount: t.amount, balanceAfter: t.balanceAfter, note: t.note, createdAt: t.createdAt })) }
}

async function createPromo(req: Request) {
  const b = await readJson<{ code: string; percent: number; maxUses: number; minAmount: number; expiresAt: string | null }>(req)
  const code = str(b.code, 'Kod', 24, true).toUpperCase()
  if (!/^[A-Z0-9_-]{3,24}$/.test(code)) throw bad('Kod 3–24 ta lotin harfi yoki raqamdan iborat bo‘lsin')
  // A date means "through the end of that day" in Tashkent.
  const expiresAt = b.expiresAt ? new Date(`${b.expiresAt}T23:59:59+05:00`) : null
  if (expiresAt && Number.isNaN(+expiresAt)) throw bad('Sana noto‘g‘ri')
  const [row] = await db.insert(promoCodes).values({
    code, expiresAt, percent: int(b.percent, 'Chegirma', 1, 90), maxUses: int(b.maxUses, 'Limit', 1, 1_000_000), minAmount: int(b.minAmount, 'Eng kam summa', 0, PRICE_MAX),
  }).onConflictDoNothing().returning()
  if (!row) throw bad('Bunday kod bor')
  return row
}

async function createBroadcast(req: Request) {
  if (!botToken()) throw bad('Avval botni ulang')
  const b = await readJson<{ text: string; withButton: boolean }>(req)
  const text = str(b.text, 'Xabar', 3500, true)
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(and(eq(users.blocked, false), eq(users.unreachable, false)))
  if (!n) throw bad('Hali xabar yuboradigan foydalanuvchi yo‘q')
  const [row] = await db.insert(broadcasts).values({ text, withButton: b.withButton === true, total: n }).returning()
  if (!await startBroadcast(req, row.id)) throw bad('Yuborish boshlanmadi. Ro‘yxatdan «Davom ettirish»ni bosing.')
  return row
}

async function receipt(id: number) {
  const [row] = await db.select({ key: topups.receiptKey }).from(topups).where(eq(topups.id, id))
  const bytes = row && await receipts().get(row.key, { type: 'arrayBuffer' })
  const type = bytes && imageType(new Uint8Array(bytes))
  if (!bytes || !type) throw new ApiError(404, 'Chek topilmadi')
  return new Response(bytes, { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=3600' } })
}

export default async (req: Request, context: Context) => {
  try {
    requireAdmin(req, context)
    const url = new URL(req.url)
    const [section, rawId, action] = url.pathname.replace('/api/admin/', '').split('/')
    const id = Number(rawId)
    const isId = Number.isSafeInteger(id) && id > 0 && id < 2 ** 31
    const route = `${req.method} ${section}`

    if (isId) {
      switch (`${route}/${action ?? ''}`) {
        case 'POST orders/deliver': return json(toOrder(await deliver(id)))
        case 'POST orders/complete': return json(toOrder(await complete(id, 'manual')))
        case 'POST orders/cancel': return json(toOrder(await cancel(id, str((await readJson<{ reason: string }>(req)).reason, 'Sabab', 200))))
        case 'GET topups/receipt': return await receipt(id)
        case 'POST topups/approve': await reviewTopup(id, true); return json({ ok: true })
        case 'POST topups/reject': await reviewTopup(id, false, str((await readJson<{ note: string }>(req)).note, 'Sabab', 200)); return json({ ok: true })
        case 'GET users/': return json(await userDetail(id))
        case 'PATCH users/': return json(await patchUser(id, req))
        case 'PATCH plans/': {
          const b = await readJson<{ price?: number; active?: boolean }>(req)
          await db.update(premiumPlans).set({
            price: int(b.price, 'Narx', 1, PRICE_MAX), active: b.active === true,
          }).where(eq(premiumPlans.months, id))
          return json({ ok: true })
        }
        case 'POST broadcasts/resume': {
          if (!await startBroadcast(req, id)) throw bad('Yuborish boshlanmadi')
          return json({ ok: true })
        }
      }
    }

    if (route === 'PATCH gifts' && rawId) {
      const b = await readJson<{ title: string; priceOverride: number | null; active: boolean }>(req)
      await db.update(gifts).set({
        title: str(b.title, 'Nomi', 40, true), active: b.active === true,
        priceOverride: b.priceOverride === null ? null : int(b.priceOverride, 'Narx', 1, PRICE_MAX),
      }).where(eq(gifts.id, rawId))
      return json({ ok: true })
    }
    if (route === 'POST gifts' && rawId === 'sync') return json(await syncGifts())
    if (route === 'POST bot' && rawId === 'connect') return json(await connectBot(req))
    if (route === 'POST bot' && rawId === 'admin-link') return json(await adminLink())
    if (route === 'POST bot' && rawId === 'forget-admins') { await saveSettings({ adminChats: [] }); return json(await botStatus()) }
    if (route === 'PATCH promos' && rawId) {
      const b = await readJson<{ active: boolean }>(req)
      await db.update(promoCodes).set({ active: b.active === true }).where(eq(promoCodes.code, rawId))
      return json({ ok: true })
    }

    if (!rawId) {
      switch (route) {
        case 'GET dashboard': return json(await dashboard())
        case 'GET orders': return json(await listOrders(url))
        case 'GET topups': return json(await listTopups(url))
        case 'GET users': return json(await listUsers(url))
        case 'GET catalog': return json(await listCatalog())
        case 'GET bot': return json(await botStatus())
        case 'PATCH settings': {
          const patch = readSettings(await readJson<Partial<Settings>>(req))
          const next = { ...await getSettings(), ...patch }
          if (next.starsMin > next.starsMax) throw bad('Eng kam Stars eng ko‘pidan katta bo‘lmasin')
          if (next.minTopup > next.maxTopup) throw bad('Eng kam to‘ldirish eng ko‘pidan katta bo‘lmasin')
          return json(publicSettings(await saveSettings(patch)))
        }
        case 'GET promos': return json(await db.select().from(promoCodes).orderBy(desc(promoCodes.createdAt)))
        case 'POST promos': return json(await createPromo(req), 201)
        case 'GET broadcasts': return json(await db.select().from(broadcasts).orderBy(desc(broadcasts.id)).limit(20))
        case 'POST broadcasts': return json(await createBroadcast(req), 201)
        case 'POST logout': logout(context); return json({ ok: true })
      }
    }
    throw new ApiError(404, 'Topilmadi')
  } catch (err) {
    return fail(err)
  }
}

export const config: Config = { path: '/api/admin/*' }
