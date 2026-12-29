import { and, eq, inArray, sql } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { gifts, orders, premiumPlans, promoCodes, promoUses, users } from '../../db/schema.js'
import { num, parseUsername, roundPrice, som } from '../../shared/format.js'
import type { CreateOrder, Order } from '../../shared/types.js'
import { ApiError, bad, int, str } from './http.js'
import { moveMoney } from './ledger.js'
import { balanceLine, notifyAdmins, who } from './notify.js'
import { getSettings, type AllSettings } from './settings.js'
import { esc, send, tg } from './telegram.js'
import { findByUsername, type User } from './users.js'

export type OrderRow = typeof orders.$inferSelect

export const giftPrice = (g: { starCount: number; priceOverride: number | null }, s: AllSettings) =>
  g.priceOverride ?? roundPrice(g.starCount * s.giftStarPrice)

export const toOrder = (o: OrderRow): Order => ({
  id: o.id, type: o.type, title: o.title, quantity: o.quantity,
  recipientUsername: o.recipientUsername, recipientTelegramId: o.recipientTelegramId,
  message: o.message, amount: o.amount, discount: o.discount, promoCode: o.promoCode,
  status: o.status, delivery: o.delivery,
  createdAt: o.createdAt.toISOString(), closedAt: o.closedAt?.toISOString() ?? null,
})

async function resolveItem(input: CreateOrder, s: AllSettings) {
  if (input.type === 'stars') {
    if (!s.starsOn) throw bad('Stars xizmati vaqtincha to‘xtatilgan')
    const quantity = int(input.stars, 'Stars soni', s.starsMin, s.starsMax)
    return { quantity, title: `${num(quantity)} Stars`, price: quantity * s.starPrice, giftId: null }
  }
  if (input.type === 'premium') {
    if (!s.premiumOn) throw bad('Premium xizmati vaqtincha to‘xtatilgan')
    const [plan] = await db.select().from(premiumPlans)
      .where(and(eq(premiumPlans.months, int(input.months, 'Muddat', 1, 12)), eq(premiumPlans.active, true)))
    if (!plan) throw bad('Bu muddat hozir sotuvda yo‘q')
    return { quantity: plan.months, title: `Premium, ${plan.months} oy`, price: plan.price, giftId: null }
  }
  if (input.type === 'gift') {
    if (!s.giftsOn) throw bad('Sovg‘a xizmati vaqtincha to‘xtatilgan')
    const [gift] = await db.select().from(gifts).where(eq(gifts.id, str(input.giftId, 'Sovg‘a', 40, true)))
    if (!gift?.active || !gift.available) throw bad('Bu sovg‘a hozir sotuvda yo‘q')
    return { quantity: 1, title: `Sovg‘a: ${gift.title}`, price: giftPrice(gift, s), giftId: gift.id }
  }
  throw bad('Xizmat turi noto‘g‘ri')
}

async function checkPromo(rawCode: string, userId: number, price: number) {
  const code = rawCode.toUpperCase()
  const [promo] = await db.select().from(promoCodes).where(eq(promoCodes.code, code))
  if (!promo || !promo.active) throw bad('Bunday promokod yo‘q', 'promo')
  if (promo.expiresAt && promo.expiresAt < new Date()) throw bad('Promokod muddati tugagan', 'promo')
  if (promo.uses >= promo.maxUses) throw bad('Promokod limiti tugagan', 'promo')
  if (price < promo.minAmount) throw bad(`Promokod ${som(promo.minAmount)} dan boshlab ishlaydi`, 'promo')
  const [used] = await db.select().from(promoUses).where(and(eq(promoUses.code, code), eq(promoUses.userId, userId)))
  if (used) throw bad('Siz bu promokodni ishlatgansiz', 'promo')
  return { code, discount: Math.floor(price * promo.percent / 100) }
}

/** Price as the customer will be charged; used for the promo preview and again when ordering. */
export async function quote(user: User, input: CreateOrder, s: AllSettings) {
  const item = await resolveItem(input, s)
  const code = str(input.promoCode, 'Promokod', 32)
  const promo = code ? await checkPromo(code, user.id, item.price) : null
  const discount = promo?.discount ?? 0
  return { ...item, promoCode: promo?.code ?? null, discount, amount: item.price - discount }
}

async function resolveRecipient(user: User, input: CreateOrder) {
  if (input.recipient === 'self') {
    if (input.type === 'stars' && !user.username) throw bad('Stars olish uchun avval Telegram sozlamalarida username o‘rnating')
    return { username: user.username, telegramId: user.telegramId }
  }
  const username = parseUsername(str(input.recipient, 'Qabul qiluvchi', 80, true))
  if (!username) throw bad('Username noto‘g‘ri. Masalan: @dilnoza', 'recipient')
  const known = await findByUsername(username)
  return { username, telegramId: known?.telegramId ?? null }
}

export async function createOrder(user: User, input: CreateOrder): Promise<OrderRow> {
  const requestKey = str(input.requestKey, 'So‘rov kaliti', 64, true)
  const repeat = and(eq(orders.userId, user.id), eq(orders.requestKey, requestKey))
  const [existing] = await db.select().from(orders).where(repeat)
  if (existing) return existing

  const s = await getSettings()
  if (!s.open) throw bad('Do‘kon vaqtincha yopiq. Birozdan so‘ng urinib ko‘ring.')
  const recipient = await resolveRecipient(user, input)
  const message = input.type === 'stars' ? '' : str(input.message, 'Xabar', 128)
  const q = await quote(user, input, s)

  let created: OrderRow
  try {
    created = await db.transaction(async (tx) => {
      const [order] = await tx.insert(orders).values({
        userId: user.id, requestKey, type: input.type, title: q.title, quantity: q.quantity, giftId: q.giftId,
        recipientUsername: recipient.username, recipientTelegramId: recipient.telegramId,
        message: message || null, amount: q.amount, discount: q.discount, promoCode: q.promoCode,
      }).returning()
      if (q.promoCode) {
        const [claimed] = await tx.update(promoCodes).set({ uses: sql`${promoCodes.uses} + 1` })
          .where(and(eq(promoCodes.code, q.promoCode), sql`${promoCodes.uses} < ${promoCodes.maxUses}`)).returning()
        if (!claimed) throw bad('Promokod limiti tugagan', 'promo')
        const [use] = await tx.insert(promoUses).values({ code: q.promoCode, userId: user.id, orderId: order.id })
          .onConflictDoNothing().returning()
        if (!use) throw bad('Siz bu promokodni ishlatgansiz', 'promo')
      }
      await moveMoney(tx, { userId: user.id, type: 'order', amount: -q.amount, orderId: order.id, note: q.title })
      return order
    })
  } catch (err) {
    if (err instanceof ApiError) throw err
    // A double tap can race past the first lookup; the unique key makes the second insert fail.
    const [winner] = await db.select().from(orders).where(repeat)
    if (winner) return winner
    throw err
  }

  const delivered = s.autoDeliver && canAutoDeliver(created) ? await deliver(created.id) : created
  if (delivered.status !== 'completed') await announce(delivered, user)
  return delivered
}

async function announce(o: OrderRow, user: User) {
  const lines = [
    `<b>Yangi buyurtma #${o.id}</b>`,
    `${esc(o.title)}, ${som(o.amount)}`,
    `Mijoz: ${who(user)}`,
    `Qabul qiluvchi: ${o.recipientUsername ? `@${esc(o.recipientUsername)}` : `ID ${o.recipientTelegramId}`}`,
    o.message && `Xabar: ${esc(o.message)}`,
    o.error && `Avtomatik yuborilmadi: ${esc(o.error)}`,
  ].filter(Boolean)
  await notifyAdmins(lines.join('\n'), [[{ text: 'Yetkazildi deb belgilash', callback_data: `order:done:${o.id}` }]])
}

/** Stars cannot be sent through the Bot API; gifts and Premium can when the recipient has used the bot. */
export const canAutoDeliver = (o: OrderRow) => o.type !== 'stars' && o.recipientTelegramId !== null

const UNKNOWN = 'Telegram javob bermadi, sovg‘a yetgan bo‘lishi mumkin. Avval qabul qiluvchidan tekshiring.'
const ATTEMPT_WINDOW = sql`now() - interval '2 minutes'`
/** Pending orders, plus attempts that ended without an answer. A send that is still running is left alone. */
const settled = sql`(${orders.status} = 'pending' or (${orders.status} = 'processing' and ${orders.attemptedAt} < ${ATTEMPT_WINDOW}))`

export async function deliver(id: number): Promise<OrderRow> {
  const [order] = await db.update(orders)
    .set({ status: 'processing', error: UNKNOWN, attemptedAt: new Date() })
    .where(and(eq(orders.id, id), settled)).returning()
  if (!order) throw new ApiError(409, 'Buyurtma allaqachon yopilgan yoki hozir yuborilmoqda')

  const release = async (error: string) => {
    const [row] = await db.update(orders).set({ status: 'pending', error }).where(eq(orders.id, id)).returning()
    return row
  }
  if (!canAutoDeliver(order)) return release('Qabul qiluvchi botdan foydalanmagan, qo‘lda yuboring')

  if (order.recipientUsername) {
    // Usernames change hands, so make sure this account still owns the one that was ordered for.
    const chat = await tg<{ username?: string }>('getChat', { chat_id: order.recipientTelegramId })
    if (!chat.ok) return release(chat.error)
    if (chat.result.username?.toLowerCase() !== order.recipientUsername.toLowerCase()) {
      return release('Qabul qiluvchining username’i o‘zgargan, qo‘lda yuboring')
    }
  }

  let result
  if (order.type === 'premium') {
    const [plan] = await db.select().from(premiumPlans).where(eq(premiumPlans.months, order.quantity))
    result = await tg('giftPremiumSubscription', {
      user_id: order.recipientTelegramId, month_count: order.quantity, star_count: plan.starCost, text: order.message ?? undefined,
    })
  } else {
    result = await tg('sendGift', { user_id: order.recipientTelegramId, gift_id: order.giftId, text: order.message ?? undefined })
  }
  if (result.ok) return complete(id, 'auto')
  if (result.unknown) return order
  return release(result.error)
}

export async function complete(id: number, delivery: 'auto' | 'manual'): Promise<OrderRow> {
  const done = await db.transaction(async (tx) => {
    const allowed = delivery === 'auto' ? eq(orders.status, 'processing') : settled
    const [order] = await tx.update(orders).set({ status: 'completed', delivery, error: null, closedAt: new Date() })
      .where(and(eq(orders.id, id), allowed)).returning()
    if (!order) throw new ApiError(409, 'Buyurtma allaqachon yopilgan yoki hozir yuborilmoqda')
    const [buyer] = await tx.select().from(users).where(eq(users.id, order.userId))
    const { referralPercent } = await getSettings()
    const bonus = buyer.referrerId ? Math.floor(order.amount * referralPercent / 100) : 0
    if (bonus > 0) {
      await moveMoney(tx, { userId: buyer.referrerId!, type: 'referral', amount: bonus, orderId: order.id, note: buyer.firstName || 'Do‘stingiz' })
    }
    return { order, buyer }
  })
  const to = done.order.recipientUsername ? `\nQabul qiluvchi: @${esc(done.order.recipientUsername)}` : ''
  await send(done.buyer.telegramId, `<b>Buyurtma #${id} yetkazildi</b>\n${esc(done.order.title)}${to}`)
  return done.order
}

export async function cancel(id: number, reason: string): Promise<OrderRow> {
  const r = await db.transaction(async (tx) => {
    const [order] = await tx.update(orders).set({ status: 'cancelled', error: reason || null, closedAt: new Date() })
      .where(and(eq(orders.id, id), settled)).returning()
    if (!order) throw new ApiError(409, 'Buyurtma allaqachon yopilgan yoki hozir yuborilmoqda')
    const balance = await moveMoney(tx, { userId: order.userId, type: 'refund', amount: order.amount, orderId: id, note: order.title })
    if (order.promoCode) {
      const freed = await tx.delete(promoUses).where(eq(promoUses.orderId, id)).returning()
      if (freed.length) await tx.update(promoCodes).set({ uses: sql`greatest(${promoCodes.uses} - 1, 0)` }).where(eq(promoCodes.code, order.promoCode))
    }
    const [buyer] = await tx.select().from(users).where(eq(users.id, order.userId))
    return { order, buyer, balance }
  })
  await send(r.buyer.telegramId, `<b>Buyurtma #${id} bekor qilindi</b>\n${esc(r.order.title)}${reason ? `\nSabab: ${esc(reason)}` : ''}\n\nPul qaytarildi: ${balanceLine(r.order.amount, r.balance)}`)
  return r.order
}

export const OPEN_STATUSES = inArray(orders.status, ['pending', 'processing'])
