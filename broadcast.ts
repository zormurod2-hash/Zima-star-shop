import { derivedSecret } from './telegram.js'
import { siteUrl } from './http.js'

export const startBroadcast = (req: Request, id: number) =>
  fetch(`${siteUrl(req)}/api/internal/broadcast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Key': derivedSecret('internal') },
    body: JSON.stringify({ id }),
  }).then((r) => r.ok, () => false)
