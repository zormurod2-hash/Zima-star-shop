import type { Config } from '@netlify/functions'
import { desc, eq } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { orders } from '../../db/schema.js'
import { som } from '../../shared/format.js'
import { ApiError, siteUrl } from '../lib/http.js'
import { complete } from '../lib/orders.js'
import { getSettings, saveSettings } from '../lib/settings.js'
import { botToken, derivedSecret, esc, safeEqual, send, tg, type TgUser } from '../lib/telegram.js'
import { reviewTopup } from '../lib/topups.js'
import { upsertUser, type User } from '../lib/users.js'

interface Message { message_id: number; chat: { id: number; type: string }; from?: TgUser; text?: string; caption?: string }
interface Callback { id: string; from: TgUser; data?: string; message?: Message }
interface Update { message?: Message; callback_query?: Callback }

const STATUS = { pending: 'navbatda', processing: 'yuborilmoqda', completed: 'yetkazildi', cancelled: 'bekor qilindi' }

async function onMessage(message: Message, site: string) {
  if (message.chat.type !== 'private' || !message.from) return
  const chatId = message.chat.id
  const [command, payload = ''] = (message.text ?? '').trim().split(/\s+/)
  const user = await upsertUser(message.from, command === '/start' ? payload : '', true)
  const s = await getSettings()
  if (user.blocked) return

  const shop = [[{ text: 'Do‘konni ochish', web_app: { url: site } }]]

  if (command === '/start' && payload.startsWith('admin_')) {
    const valid = s.adminLinkCode && Date.now() < s.adminLinkExpires && safeEqual(payload.slice(6), s.adminLinkCode)
    if (!valid) return send(chatId, 'Havola eskirgan. Admin paneldan yangisini oling.')
    await saveSettings({ adminChats: [...new Set([...s.adminChats, chatId])], adminLinkCode: '', adminLinkExpires: 0 })
    return send(chatId, 'Ulandi. Yangi buyurtma va to‘lovlar shu yerga keladi.', [[{ text: 'Admin panel', url: `${site}/admin` }]])
  }

  switch (command) {
    case '/balans':
      return send(chatId, `Hisobingiz: <b>${som(user.balance)}</b>`, shop)
    case '/buyurtmalar':
      return send(chatId, await recentOrders(user), shop)
    case '/yordam':
      return send(chatId, [
        '<b>Qanday ishlaydi</b>',
        '1. Do‘konni oching va hisobingizni to‘ldiring.',
        '2. Stars, Premium yoki sovg‘ani tanlang.',
        '3. O‘zingizga yoki do‘stingizga yuboring.',
        ...(s.supportUsername ? ['', `Yordam: @${esc(s.supportUsername)}`] : []),
      ].join('\n'), shop)
    case '/admin':
      if (s.adminChats.includes(chatId)) return send(chatId, 'Boshqaruv paneli:', [[{ text: 'Admin panel', url: `${site}/admin` }]])
  }
  return send(chatId, [
    `Assalomu alaykum${user.firstName ? `, ${esc(user.firstName)}` : ''}!`,
    '',
    `<b>${esc(s.shopName)}</b> orqali Telegram Stars, Premium va sovg‘alarni so‘mda xarid qilasiz.`,
  ].join('\n'), shop)
}

async function recentOrders(user: User) {
  const rows = await db.select().from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.id)).limit(5)
  if (!rows.length) return 'Hali buyurtma bermagansiz.'
  return ['<b>So‘nggi buyurtmalar</b>', ...rows.map((o) => `#${o.id} ${esc(o.title)}, ${som(o.amount)}: ${STATUS[o.status]}`)].join('\n')
}

async function onCallback(cb: Callback) {
  const answer = (text: string) => tg('answerCallbackQuery', { callback_query_id: cb.id, text })
  const { adminChats } = await getSettings()
  if (!adminChats.includes(cb.from.id)) return answer('Ruxsat yo‘q')

  const [kind, action, rawId] = (cb.data ?? '').split(':')
  const id = Number(rawId)
  let outcome: string
  try {
    if (kind === 'topup') {
      await reviewTopup(id, action === 'approve')
      outcome = action === 'approve' ? 'Tasdiqlandi' : 'Rad etildi'
    } else if (kind === 'order' && action === 'done') {
      await complete(id, 'manual')
      outcome = 'Yetkazildi'
    } else return answer('Noma’lum amal')
  } catch (err) {
    if (!(err instanceof ApiError)) throw err
    outcome = err.message
  }
  await answer(outcome)
  if (cb.message) {
    await tg('editMessageReplyMarkup', {
      chat_id: cb.message.chat.id, message_id: cb.message.message_id,
      reply_markup: { inline_keyboard: [[{ text: outcome, callback_data: 'noop' }]] },
    })
  }
}

export default async (req: Request) => {
  const secret = req.headers.get('x-telegram-bot-api-secret-token') ?? ''
  if (!botToken() || !safeEqual(secret, derivedSecret('webhook'))) return new Response('Forbidden', { status: 403 })
  const update = await req.json() as Update
  if (update.callback_query) await onCallback(update.callback_query)
  else if (update.message) await onMessage(update.message, siteUrl(req))
  return new Response('ok')
}

export const config: Config = { path: '/api/telegram', method: 'POST' }
