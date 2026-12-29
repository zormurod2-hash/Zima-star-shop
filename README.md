# Uzbekistan Gift Bot

Telegram Stars, Premium va sovg‘alarni so‘mda sotish xizmati: Mini App do‘kon, bot va `/admin` paneli.

**Texnologiyalar:** React, Vite, TypeScript, Netlify Functions, Netlify Database (Postgres, Drizzle), Netlify Blobs (cheklar), Telegram Bot API.

## Lokal ishga tushirish

```bash
npm install
netlify dev --port 8889
# boshqa terminalda, server ishlab turganda:
env -u NETLIFY_DB_URL netlify db migrations apply
npm run typecheck
```

Muhit o‘zgaruvchilari:

- `TELEGRAM_BOT_TOKEN`: BotFather bergan token
- `ADMIN_PASSWORD`: `/admin` paroli
- `TELEGRAM_API_URL`: ixtiyoriy, sinov uchun soxta API manzili

Kod hali ishga tushirib sinalmagan. Qolgan ishlar: [PLAN.md](PLAN.md).
