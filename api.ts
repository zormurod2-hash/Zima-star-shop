import { useCallback, useEffect, useRef, useState } from 'react'

export class ApiFailure extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message) }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const form = options.body instanceof FormData
  const hasBody = options.body !== undefined
  let res: Response
  try {
    res = await fetch(`/api/${path}`, {
      method: options.method ?? (hasBody ? 'POST' : 'GET'),
      headers: { ...(hasBody && !form && { 'Content-Type': 'application/json' }), ...options.headers },
      body: form ? options.body as FormData : hasBody ? JSON.stringify(options.body) : undefined,
    })
  } catch {
    throw new ApiFailure('Internet aloqasi yo‘q. Ulanishni tekshirib, qayta urinib ko‘ring.', 0)
  }
  const data = await res.json().catch(() => null) as (T & { error?: string; code?: string }) | null
  if (!res.ok) {
    throw new ApiFailure(data?.error ?? (res.status === 429 ? 'Juda ko‘p urinish. Bir daqiqadan so‘ng qayta urining.' : 'Server javob bermadi. Qayta urinib ko‘ring.'), res.status, data?.code)
  }
  return data as T
}

/** Loads data when `key` changes, and again every `poll` ms while the page is visible. */
export function useLoad<T>(key: string | null, load: () => Promise<T>, poll = 0) {
  const [state, setState] = useState<{ key: string | null; data?: T; error?: string }>({ key: null })
  const latest = useRef({ key, load })
  latest.current = { key, load }

  const reload = useCallback(async () => {
    const { key: asked, load: run } = latest.current
    if (asked === null) return
    try {
      const data = await run()
      if (latest.current.key === asked) setState({ key: asked, data })
    } catch (err) {
      if (latest.current.key === asked) setState((s) => ({ key: asked, data: s.key === asked ? s.data : undefined, error: (err as Error).message }))
    }
  }, [])

  useEffect(() => { void reload() }, [key, reload])
  useEffect(() => {
    if (!poll) return
    const tick = () => { if (!document.hidden) void reload() }
    const timer = setInterval(tick, poll)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [poll, reload])

  const current = state.key === key
  return { data: current ? state.data : undefined, error: current ? state.error : undefined, reload }
}

/** Runs one action at a time and keeps its error for display. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)
  const run = async (action: () => Promise<unknown>) => {
    if (running.current) return false
    running.current = true
    setBusy(true)
    setError('')
    try {
      await action()
      return true
    } catch (err) {
      setError((err as Error).message)
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  return { busy, error, run, setError }
}
