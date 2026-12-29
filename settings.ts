import { eq, sql } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { settings } from '../../db/schema.js'
import type { Settings } from '../../shared/types.js'

/** Values only the server sees, stored next to the public settings. */
interface Internal {
  adminChats: number[]
  adminLinkCode: string
  adminLinkExpires: number
}

export const DEFAULTS: Settings & Internal = {
  shopName: 'Yulduzcha',
  botUsername: '',
  open: true,
  starsOn: true,
  premiumOn: true,
  giftsOn: true,
  starPrice: 230,
  starsMin: 50,
  starsMax: 10000,
  giftStarPrice: 260,
  cardNumber: '',
  cardHolder: '',
  cardBank: '',
  minTopup: 5000,
  maxTopup: 10000000,
  referralPercent: 1,
  supportUsername: '',
  autoDeliver: true,
  adminChats: [],
  adminLinkCode: '',
  adminLinkExpires: 0,
}

export type AllSettings = typeof DEFAULTS

export async function getSettings(): Promise<AllSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.id, 1))
  return { ...DEFAULTS, ...(row?.data as Partial<AllSettings> | undefined) }
}

export async function saveSettings(patch: Partial<AllSettings>): Promise<AllSettings> {
  const data = JSON.stringify(patch)
  await db.insert(settings).values({ id: 1, data: patch })
    .onConflictDoUpdate({ target: settings.id, set: { data: sql`${settings.data} || ${data}::jsonb` } })
  return getSettings()
}

export function publicSettings(s: AllSettings): Settings {
  const { adminChats: _a, adminLinkCode: _b, adminLinkExpires: _c, ...rest } = s
  return rest
}
