# Project guide

Read `PLAN.md` first: the code type-checks but has not been exercised at runtime.

## Layout
- `src/shop`: customer Mini App at `/`. `src/admin`: panel at `/admin`. `src/ui`: shared components, fetch helpers, base CSS.
- `netlify/functions`: `shop`, `admin`, `admin-login`, `telegram` (webhook), `broadcast` (background).
- `netlify/lib`: business logic. `shared`: types and formatting used by both sides.
- `db/schema.ts`: schema. Generate migrations with `npx drizzle-kit generate --name <name>`; never edit an applied one.

## Rules
- Balances change only through `moveMoney` in `netlify/lib/ledger.ts`, inside a transaction, so each change has a ledger row.
- Orders are idempotent per user and `requestKey`. Unique ledger indexes prevent double credits and refunds.
- An order in `processing` means Telegram's answer was lost and the gift may have arrived. Check before retrying.
- Stars cannot be sent through the Bot API, so they are delivered manually. Premium and gifts are sent only to recipients known to the bot.
- Telegram gift ids are strings: they exceed JavaScript's safe integers.
- Customers are authenticated by signed Mini App launch data; admins by a password and a signed cookie.
- Webhook and internal secrets derive from the bot token. After changing the token, reconnect the bot in settings.
- UI text is Uzbek (Latin). Money is whole so‘m. Dates use Tashkent time.
