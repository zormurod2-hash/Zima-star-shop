import { randomUUID } from 'node:crypto'
import { getStore } from '@netlify/blobs'
import { and, eq, sql } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { topups, users } from '../../db/schema.js'
import { som } from '../../shared/format.js'
import { ApiError, bad, int } from './http.js'
import { moveMoney } from './ledger.js'
import { balanceLine, notifyTopup } from './notify.js'
import { getSettings } from './settings.js'
import { esc, send } from './telegram.js'
import type { User } from './users.js'

export const receipts = () => getStore({ name: 'receipts', consistency: 'strong' })

const MAX_BYTES = 4 * 1024 * 1024
const MAX_PENDING = 3

export function imageType(bytes: Uint8Array): string | null {
  const starts = (sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b)
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (starts([0x89, 0x50, 0x4e, 0x47])) return 'image/png'
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp'
  return null
}

export async function createTopup(user: User, form: FormData) {
  const s = await getSettings()
  if (!s.open) throw bad('Do‘kon vaqtincha yopiq')
  if (!s.cardNumber) throw bad('To‘lov kartasi hali kiritilmagan')
  const amount = int(Number(form.get('amount')), 'Summa', s.minTopup, s.maxTopup)
  const file = form.get('receipt')
  if (!(file instanceof Blob) || !file.size) throw bad('Chek rasmini yuklang')
  if (file.size > MAX_BYTES) throw bad('Rasm hajmi 4 MB dan oshmasin')
  const buffer = await file.arrayBuffer()
  const type = imageType(new Uint8Array(buffer))
  if (!type) throw bad('Chek JPG, PNG yoki WEBP rasm bo‘lishi kerak')

  const receiptKey = randomUUID()
  await receipts().set(receiptKey, buffer)
  const topup = await db.transaction(async (tx) => {
    // Locking the account serialises simultaneous uploads so the pending limit holds.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update')
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(topups)
      .where(and(eq(topups.userId, user.id), eq(topups.status, 'pending')))
    if (n >= MAX_PENDING) throw bad('Avvalgi to‘lovlaringiz tekshirilmoqda. Javobni kuting.')
    const [row] = await tx.insert(topups).values({ userId: user.id, amount, receiptKey }).returning()
    return row
  }).catch(async (err) => {
    await receipts().delete(receiptKey)
    throw err
  })
  await notifyTopup(user, topup.id, amount, new Blob([buffer], { type }))
  return topup
}

export async function reviewTopup(id: number, approve: boolean, note = '') {
  const r = await db.transaction(async (tx) => {
    const [topup] = await tx.update(topups)
      .set({ status: approve ? 'approved' : 'rejected', note: note || null, reviewedAt: new Date() })
      .where(and(eq(topups.id, id), eq(topups.status, 'pending'))).returning()
    if (!topup) throw new ApiError(409, 'Bu to‘lov allaqachon ko‘rib chiqilgan')
    const balance = approve ? await moveMoney(tx, { userId: topup.userId, type: 'topup', amount: topup.amount, topupId: id }) : 0
    const [user] = await tx.select().from(users).where(eq(users.id, topup.userId))
    return { topup, user, balance }
  })
  await send(r.user.telegramId, approve
    ? `<b>Hisobingiz to‘ldirildi</b>\n${balanceLine(r.topup.amount, r.balance)}`
    : `<b>To‘lov #${id} tasdiqlanmadi</b>\nSumma: ${som(r.topup.amount)}${note ? `\nSabab: ${esc(note)}` : ''}`)
  return r.topup
}
