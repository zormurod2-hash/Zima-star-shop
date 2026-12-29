export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message) }
}

export const bad = (message: string, code?: string) => new ApiError(400, message, code)

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } })

export function fail(err: unknown): Response {
  if (err instanceof ApiError) return json({ error: err.message, code: err.code }, err.status)
  console.error(err)
  return json({ error: 'Serverda xatolik yuz berdi. Birozdan so‘ng qayta urinib ko‘ring.' }, 500)
}

export async function readJson<T>(req: Request): Promise<T> {
  if (!req.headers.get('content-type')?.includes('application/json')) throw bad('So‘rov formati noto‘g‘ri')
  try {
    const body = await req.json()
    if (body === null || typeof body !== 'object') throw 0
    return body as T
  } catch {
    throw bad('So‘rov formati noto‘g‘ri')
  }
}

export function int(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw bad(`${label}: butun son kiriting`)
  if (value < min || value > max) throw bad(`${label}: ${min} dan ${max} gacha bo‘lishi kerak`)
  return value
}

export function str(value: unknown, label: string, max: number, required = false): string {
  if (value === undefined || value === null) value = ''
  if (typeof value !== 'string') throw bad(`${label}: matn kiriting`)
  const text = value.trim()
  if (required && !text) throw bad(`${label}: to‘ldirilishi shart`)
  if (text.length > max) throw bad(`${label}: ${max} belgidan oshmasin`)
  return text
}

/** The https origin Telegram should call: the live site in production, otherwise the host being used now. */
export function siteUrl(req: Request): string {
  const live = Netlify.context?.deploy?.context === 'production' ? Netlify.env.get('URL') : undefined
  return (live ?? new URL(req.url).origin).replace(/^http:\/\/(?!localhost)/, 'https://')
}
