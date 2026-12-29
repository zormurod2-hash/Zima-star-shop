import { createHmac, timingSafeEqual } from 'node:crypto'

export const botToken = () => Netlify.env.get('TELEGRAM_BOT_TOKEN') ?? ''
const apiBase = () => Netlify.env.get('TELEGRAM_API_URL') ?? 'https://api.telegram.org'

export type TgResult<T> =
  | { ok: true; result: T }
  /** `unknown` means Telegram may have carried the call out: the reply was lost. */
  | { ok: false; error: string; status: number; retryAfter?: number; unknown: boolean }

export async function tg<T = unknown>(method: string, params: Record<string, unknown> | FormData = {}): Promise<TgResult<T>> {
  const token = botToken()
  if (!token) return { ok: false, error: 'Bot tokeni o‘rnatilmagan', status: 0, unknown: false }
  try {
    const form = params instanceof FormData
    const res = await fetch(`${apiBase()}/bot${token}/${method}`, {
      method: 'POST',
      headers: form ? undefined : { 'Content-Type': 'application/json' },
      body: form ? params : JSON.stringify(params),
      signal: AbortSignal.timeout(20_000),
    })
    const data = await res.json() as { ok: boolean; result: T; description?: string; parameters?: { retry_after?: number } }
    if (data.ok) return { ok: true, result: data.result }
    return { ok: false, error: data.description ?? `HTTP ${res.status}`, status: res.status, retryAfter: data.parameters?.retry_after, unknown: res.status >= 500 }
  } catch (err) {
    // The error text can contain the request URL, which includes the token.
    console.error(`Telegram ${method} did not answer: ${(err as Error).name}`)
    return { ok: false, error: 'Telegram javob bermadi', status: 0, unknown: true }
  }
}

export async function fetchTelegramFile(fileId: string): Promise<ArrayBuffer | null> {
  const file = await tg<{ file_path?: string }>('getFile', { file_id: fileId })
  if (!file.ok || !file.result.file_path) return null
  try {
    const res = await fetch(`${apiBase()}/file/bot${botToken()}/${file.result.file_path}`, { signal: AbortSignal.timeout(15_000) })
    return res.ok ? await res.arrayBuffer() : null
  } catch {
    return null
  }
}

export const derivedSecret = (purpose: string) => createHmac('sha256', botToken()).update(purpose).digest('hex')

export function safeEqual(a: string, b: string): boolean {
  const x = createHmac('sha256', 'cmp').update(a).digest()
  const y = createHmac('sha256', 'cmp').update(b).digest()
  return timingSafeEqual(x, y)
}

export interface TgUser { id: number; username?: string; first_name?: string; last_name?: string }

/** Verifies Mini App launch data as described at core.telegram.org/bots/webapps. */
export function verifyInitData(initData: string, maxAgeSeconds = 86_400): { user: TgUser; startParam: string } | null {
  if (!botToken() || !initData) return null
  const params = new URLSearchParams(initData)
  const hash = params.get('hash') ?? ''
  params.delete('hash')
  const check = [...params].map(([k, v]) => `${k}=${v}`).sort().join('\n')
  const key = createHmac('sha256', 'WebAppData').update(botToken()).digest()
  if (!safeEqual(createHmac('sha256', key).update(check).digest('hex'), hash)) return null
  if (Date.now() / 1000 - Number(params.get('auth_date')) > maxAgeSeconds) return null
  try {
    const user = JSON.parse(params.get('user') ?? '') as TgUser
    return Number.isSafeInteger(user.id) ? { user, startParam: params.get('start_param') ?? '' } : null
  } catch {
    return null
  }
}

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export const send = (chatId: number, text: string, keyboard?: unknown[][]) =>
  tg('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...(keyboard && { reply_markup: { inline_keyboard: keyboard } }),
  })
