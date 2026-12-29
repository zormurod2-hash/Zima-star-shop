import type { Config, Context } from '@netlify/functions'
import { login } from '../lib/admin-auth.js'
import { fail, json, readJson, str } from '../lib/http.js'

export default async (req: Request, context: Context) => {
  try {
    const { password } = await readJson<{ password: string }>(req)
    login(context, str(password, 'Parol', 200, true))
    return json({ ok: true })
  } catch (err) {
    return fail(err)
  }
}

export const config: Config = {
  path: '/api/admin-login',
  method: 'POST',
  rateLimit: { windowSize: 60, windowLimit: 8, aggregateBy: ['ip', 'domain'] },
}
