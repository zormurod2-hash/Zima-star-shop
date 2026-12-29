import { sql } from 'drizzle-orm'
import { bigint, boolean, check, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

const money = (name: string) => bigint(name, { mode: 'number' })
const at = (name: string) => timestamp(name, { withTimezone: true })

export const users = pgTable('users', {
  id: serial().primaryKey(),
  telegramId: bigint('telegram_id', { mode: 'number' }).notNull().unique(),
  username: text(),
  firstName: text('first_name').notNull().default(''),
  lastName: text('last_name'),
  balance: money('balance').notNull().default(0),
  referrerId: integer('referrer_id'),
  blocked: boolean().notNull().default(false),
  // Set when Telegram reports that the user stopped the bot, so broadcasts skip them.
  unreachable: boolean().notNull().default(false),
  createdAt: at('created_at').notNull().defaultNow(),
  lastSeenAt: at('last_seen_at').notNull().defaultNow(),
}, (t) => [
  check('users_balance_not_negative', sql`${t.balance} >= 0`),
  index('users_username_idx').on(sql`lower(${t.username})`),
  index('users_referrer_idx').on(t.referrerId),
])

export const settings = pgTable('settings', {
  id: integer().primaryKey(),
  data: jsonb().notNull().default({}),
})

export const premiumPlans = pgTable('premium_plans', {
  months: integer().primaryKey(),
  price: money('price').notNull(),
  starCost: integer('star_cost').notNull(),
  active: boolean().notNull().default(true),
})

export const gifts = pgTable('gifts', {
  // Telegram gift ids exceed Number.MAX_SAFE_INTEGER, so they stay strings.
  id: text().primaryKey(),
  title: text().notNull(),
  emoji: text().notNull().default(''),
  starCount: integer('star_count').notNull(),
  priceOverride: money('price_override'),
  active: boolean().notNull().default(true),
  available: boolean().notNull().default(true),
  limited: boolean().notNull().default(false),
  remaining: integer(),
  thumbFileId: text('thumb_file_id'),
  sort: integer().notNull().default(100),
})

export const orders = pgTable('orders', {
  id: serial().primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  requestKey: text('request_key').notNull(),
  type: text({ enum: ['stars', 'premium', 'gift'] }).notNull(),
  title: text().notNull(),
  quantity: integer().notNull(),
  giftId: text('gift_id'),
  recipientUsername: text('recipient_username'),
  recipientTelegramId: bigint('recipient_telegram_id', { mode: 'number' }),
  message: text(),
  amount: money('amount').notNull(),
  discount: money('discount').notNull().default(0),
  promoCode: text('promo_code'),
  status: text({ enum: ['pending', 'processing', 'completed', 'cancelled'] }).notNull().default('pending'),
  delivery: text({ enum: ['auto', 'manual'] }),
  error: text(),
  createdAt: at('created_at').notNull().defaultNow(),
  // When the last automatic delivery attempt started.
  attemptedAt: at('attempted_at'),
  closedAt: at('closed_at'),
}, (t) => [
  uniqueIndex('orders_request_key_idx').on(t.userId, t.requestKey),
  index('orders_status_idx').on(t.status, t.createdAt),
])

export const topups = pgTable('topups', {
  id: serial().primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  amount: money('amount').notNull(),
  receiptKey: text('receipt_key').notNull(),
  status: text({ enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
  note: text(),
  createdAt: at('created_at').notNull().defaultNow(),
  reviewedAt: at('reviewed_at'),
}, (t) => [
  index('topups_status_idx').on(t.status, t.createdAt),
  index('topups_user_idx').on(t.userId),
])

export const transactions = pgTable('transactions', {
  id: serial().primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  type: text({ enum: ['topup', 'order', 'refund', 'referral', 'adjust'] }).notNull(),
  amount: money('amount').notNull(),
  balanceAfter: money('balance_after').notNull(),
  orderId: integer('order_id').references(() => orders.id),
  topupId: integer('topup_id').references(() => topups.id),
  note: text(),
  createdAt: at('created_at').notNull().defaultNow(),
}, (t) => [
  // Nulls are distinct in Postgres, so manual adjustments are unaffected.
  uniqueIndex('transactions_order_once_idx').on(t.type, t.orderId),
  uniqueIndex('transactions_topup_once_idx').on(t.type, t.topupId),
  index('transactions_user_idx').on(t.userId, t.createdAt),
])

export const promoCodes = pgTable('promo_codes', {
  code: text().primaryKey(),
  percent: integer().notNull(),
  maxUses: integer('max_uses').notNull(),
  uses: integer().notNull().default(0),
  minAmount: money('min_amount').notNull().default(0),
  active: boolean().notNull().default(true),
  expiresAt: at('expires_at'),
  createdAt: at('created_at').notNull().defaultNow(),
}, (t) => [check('promo_percent_range', sql`${t.percent} between 1 and 90`)])

export const promoUses = pgTable('promo_uses', {
  code: text().notNull().references(() => promoCodes.code, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id),
  orderId: integer('order_id').notNull().references(() => orders.id),
}, (t) => [primaryKey({ columns: [t.code, t.userId] })])

export const broadcasts = pgTable('broadcasts', {
  id: serial().primaryKey(),
  text: text().notNull(),
  withButton: boolean('with_button').notNull().default(true),
  status: text({ enum: ['queued', 'sending', 'done'] }).notNull().default('queued'),
  total: integer().notNull().default(0),
  sent: integer().notNull().default(0),
  failed: integer().notNull().default(0),
  // Resume point: a retried run continues after the last user it reached.
  lastUserId: integer('last_user_id').notNull().default(0),
  createdAt: at('created_at').notNull().defaultNow(),
})
