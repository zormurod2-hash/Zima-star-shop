import { createHmac, scryptSync } from 'node:crypto'
import type { Context } from '@netlify/functions'
import { ApiError } from './http.js'
import { safeEqual } from './telegram.js'

const COOKIE = 'admin_session'
const LIFETIME = 12 * 60 * 60

let cached: { password: string; key: Buffer } | null = null

/** The signing key comes from the password, so changing the password signs every session out. */
function key(): Buffer {
  const password = Netlify.env.get('ADMIN_PASSWORD')
  if (!password) throw new ApiError(503, 'Admin paroli hali o‘rnatilmagan')
  if (cached?.password !== password) cached = { password, key: scryptSync(password, 'admin-session-v1', 32) }
  return cached.key
}

const sign = (expires: number) => createHmac('sha256', key()).update(String(expires)).digest('hex')

export function login(context: Context, password: string) {
  key()
  if (!safeEqual(password, Netlify.env.get('ADMIN_PASSWORD')!)) throw new ApiError(401, 'Parol noto‘g‘ri')
  const expires = Math.floor(Date.now() / 1000) + LIFETIME
  context.cookies.set({
    name: COOKIE, value: `${expires}.${sign(expires)}`, path: '/api/admin',
    httpOnly: true, secure: true, sameSite: 'Strict', maxAge: LIFETIME,
  })
}

export const logout = (context: Context) => context.cookies.delete({ name: COOKIE, path: '/api/admin' })

export function requireAdmin(req: Request, context: Context) {
  const [expires, mac] = (context.cookies.get(COOKIE) ?? '').split('.')
  if (!expires || !mac || Number(expires) < Date.now() / 1000 || !safeEqual(mac, sign(Number(expires)))) {
    throw new ApiError(401, 'Qaytadan kiring', 'auth')
  }
  const origin = req.headers.get('origin')
  if (req.method !== 'GET' && origin && new URL(origin).host !== new URL(req.url).host) throw new ApiError(403, 'Ruxsat yo‘q')
}
