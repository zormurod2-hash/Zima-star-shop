import { api } from '../ui/api'

interface WebApp {
  initData: string
  colorScheme: 'light' | 'dark'
  ready(): void
  expand(): void
  isVersionAtLeast(v: string): boolean
  setHeaderColor(c: string): void
  setBackgroundColor(c: string): void
  openTelegramLink(url: string): void
  onEvent(name: string, fn: () => void): void
  HapticFeedback: { notificationOccurred(t: 'success' | 'error'): void; selectionChanged(): void }
}

const app = (window as unknown as { Telegram?: { WebApp?: WebApp } }).Telegram?.WebApp
/** Outside Telegram the script still loads, but there is no launch data. */
export const inTelegram = Boolean(app?.initData)

export function setupTelegram() {
  const media = matchMedia('(prefers-color-scheme: dark)')
  const paint = () => {
    const dark = inTelegram ? app!.colorScheme === 'dark' : media.matches
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    if (inTelegram && app!.isVersionAtLeast('6.9')) {
      const bg = dark ? '#0b1626' : '#e8eff0'
      app!.setHeaderColor(bg)
      app!.setBackgroundColor(bg)
    }
  }
  paint()
  media.addEventListener('change', paint)
  if (!inTelegram) return
  app!.onEvent('themeChanged', paint)
  app!.ready()
  app!.expand()
}

export function haptic(kind: 'success' | 'error' | 'select') {
  if (!inTelegram || !app!.isVersionAtLeast('6.1')) return
  if (kind === 'select') app!.HapticFeedback.selectionChanged()
  else app!.HapticFeedback.notificationOccurred(kind)
}

export function openTelegram(url: string) {
  if (inTelegram) app!.openTelegramLink(url)
  else window.open(url, '_blank', 'noopener')
}

export const shopApi = <T,>(path: string, body?: unknown) =>
  api<T>(`shop/${path}`, { body, headers: inTelegram ? { 'X-Telegram-Init-Data': app!.initData } : undefined })
