import { signed, som } from '../../shared/format.js'
import { getSettings } from './settings.js'
import { esc, send, tg } from './telegram.js'
import type { User } from './users.js'

export const who = (u: Pick<User, 'telegramId' | 'username' | 'firstName'>) =>
  u.username ? `@${esc(u.username)}` : `<a href="tg://user?id=${u.telegramId}">${esc(u.firstName || String(u.telegramId))}</a>`

export async function notifyAdmins(text: string, keyboard?: unknown[][]) {
  const { adminChats } = await getSettings()
  await Promise.all(adminChats.map((id) => send(id, text, keyboard)))
}

export async function notifyTopup(user: User, id: number, amount: number, receipt: Blob) {
  const { adminChats } = await getSettings()
  await Promise.all(adminChats.map((chatId) => {
    const form = new FormData()
    form.set('chat_id', String(chatId))
    form.set('photo', receipt, 'chek.jpg')
    form.set('parse_mode', 'HTML')
    form.set('caption', `<b>Hisob to‘ldirish #${id}</b>\n${who(user)}\nSumma: <b>${som(amount)}</b>`)
    form.set('reply_markup', JSON.stringify({
      inline_keyboard: [[
        { text: 'Tasdiqlash', callback_data: `topup:approve:${id}` },
        { text: 'Rad etish', callback_data: `topup:reject:${id}` },
      ]],
    }))
    return tg('sendPhoto', form)
  }))
}

export const balanceLine = (delta: number, balance: number) => `${signed(delta)}\nHisobingiz: <b>${som(balance)}</b>`
