export type Service = 'stars' | 'premium' | 'gift'
export type OrderStatus = 'pending' | 'processing' | 'completed' | 'cancelled'
export type TopupStatus = 'pending' | 'approved' | 'rejected'
export type TxType = 'topup' | 'order' | 'refund' | 'referral' | 'adjust'

export interface Settings {
  shopName: string
  botUsername: string
  open: boolean
  starsOn: boolean
  premiumOn: boolean
  giftsOn: boolean
  starPrice: number
  starsMin: number
  starsMax: number
  giftStarPrice: number
  cardNumber: string
  cardHolder: string
  cardBank: string
  minTopup: number
  maxTopup: number
  referralPercent: number
  supportUsername: string
  autoDeliver: boolean
}

export interface PremiumPlan { months: number; price: number; starCost: number; active: boolean }
export interface ShopGift { id: string; title: string; emoji: string; starCount: number; price: number; limited: boolean; remaining: number | null; hasImage: boolean }
export interface AdminGift extends ShopGift { priceOverride: number | null; active: boolean; available: boolean }

export interface Catalog {
  settings: Omit<Settings, 'autoDeliver' | 'cardNumber' | 'cardHolder' | 'cardBank'>
  plans: PremiumPlan[]
  gifts: ShopGift[]
}

export interface Me {
  id: number
  telegramId: number
  username: string | null
  firstName: string
  balance: number
  card: { number: string; holder: string; bank: string } | null
  referrals: number
  referralEarned: number
}

export interface Order {
  id: number; type: Service; title: string; quantity: number
  recipientUsername: string | null; recipientTelegramId: number | null
  message: string | null; amount: number; discount: number; promoCode: string | null
  status: OrderStatus; delivery: 'auto' | 'manual' | null
  createdAt: string; closedAt: string | null
}
export interface Topup { id: number; amount: number; status: TopupStatus; note: string | null; createdAt: string }
export interface Tx { id: number; type: TxType; amount: number; balanceAfter: number; note: string | null; createdAt: string }

export interface UserRef { id: number; telegramId: number; username: string | null; firstName: string }
export interface AdminOrder extends Order { error: string | null; user: UserRef }
export interface AdminTopup extends Topup { user: UserRef }
export interface AdminUser extends UserRef { balance: number; blocked: boolean; createdAt: string; lastSeenAt: string; orders: number; spent: number }
export interface Promo { code: string; percent: number; maxUses: number; uses: number; minAmount: number; active: boolean; expiresAt: string | null }
export interface Broadcast { id: number; text: string; withButton: boolean; status: 'queued' | 'sending' | 'done'; total: number; sent: number; failed: number; createdAt: string }

export interface Dashboard {
  today: { revenue: number; orders: number; users: number }
  month: { revenue: number; orders: number }
  users: number
  balances: number
  pendingOrders: number
  pendingTopups: number
  days: { day: string; revenue: number; orders: number }[]
  services: { type: Service; revenue: number; orders: number }[]
}

export interface BotStatus {
  tokenSet: boolean
  connected: boolean
  username: string | null
  starBalance: number | null
  webhookError: string | null
  adminChats: number
  error: string | null
}

export interface CreateOrder {
  requestKey: string
  type: Service
  stars?: number
  months?: number
  giftId?: string
  recipient: 'self' | string
  message?: string
  promoCode?: string
}
