export const som = (n: number) => `${String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+$)/g, '\u00a0')}\u00a0so‘m`
export const num = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0')
export const signed = (n: number) => `${n < 0 ? '\u2212' : '+'}${som(n)}`

/** Accepts @name, name or a t.me link. Returns null when it is not a valid Telegram username. */
export function parseUsername(raw: string): string | null {
  const name = raw.trim().replace(/^(https?:\/\/)?(t\.me|telegram\.me)\//i, '').replace(/^@/, '').replace(/\/$/, '')
  return /^[a-z][a-z0-9_]{3,31}$/i.test(name) ? name : null
}

export const roundPrice = (n: number) => Math.ceil(n / 100) * 100
