import './admin.css'
import { useEffect, useState } from 'react'
import { ChartBarIcon, GearSixIcon, GiftIcon, MegaphoneIcon, ReceiptIcon, ShoppingBagIcon, SignOutIcon, TagIcon, UsersIcon } from '@phosphor-icons/react'
import type { Dashboard } from '../../shared/types'
import { api, ApiFailure, useAction, useLoad } from '../ui/api'
import { ErrorNote, Field, Rows, Star } from '../ui/kit'
import { Broadcasts, Promos } from './marketing'
import { Catalog } from './catalog'
import { Overview } from './overview'
import { Orders, Topups, Users } from './records'
import { SettingsPage } from './settings'

const SECTIONS = [
  { id: 'umumiy', label: 'Umumiy', Icon: ChartBarIcon },
  { id: 'buyurtmalar', label: 'Buyurtmalar', Icon: ShoppingBagIcon },
  { id: 'tolovlar', label: 'To‘lovlar', Icon: ReceiptIcon },
  { id: 'mijozlar', label: 'Mijozlar', Icon: UsersIcon },
  { id: 'narxlar', label: 'Narxlar', Icon: GiftIcon },
  { id: 'promokodlar', label: 'Promokodlar', Icon: TagIcon },
  { id: 'xabarlar', label: 'Xabar yuborish', Icon: MegaphoneIcon },
  { id: 'sozlamalar', label: 'Sozlamalar', Icon: GearSixIcon },
] as const
export type Section = (typeof SECTIONS)[number]['id']

const fromHash = (): Section => SECTIONS.find((s) => s.id === location.hash.slice(1))?.id ?? 'umumiy'

export default function Admin() {
  const [section, setSection] = useState<Section>(fromHash)
  const [signedIn, setSignedIn] = useState<boolean | null>(null)

  useEffect(() => {
    document.title = 'Boshqaruv paneli'
    document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    const onHash = () => { setSection(fromHash()); window.scrollTo(0, 0) }
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])

  // The overview doubles as the session check and feeds the badges in the menu.
  const stats = useLoad(signedIn === false ? null : 'stats', async () => {
    try {
      const data = await api<Dashboard>('admin/dashboard')
      setSignedIn(true)
      return data
    } catch (err) {
      if (err instanceof ApiFailure && (err.status === 401 || err.status === 503)) setSignedIn(false)
      throw err
    }
  }, 20_000)

  if (signedIn === false) return <Login onDone={() => setSignedIn(true)} />
  if (signedIn === null) return <main className="login">{stats.error ? <ErrorNote>{stats.error}</ErrorNote> : <Rows />}</main>

  const badge = (id: Section) => (id === 'buyurtmalar' ? stats.data?.pendingOrders : id === 'tolovlar' ? stats.data?.pendingTopups : 0) || 0
  const changed = () => void stats.reload()

  return (
    <div className="admin">
      <aside>
        <div className="brand"><Star size={24} />Boshqaruv</div>
        <nav aria-label="Bo‘limlar">
          {SECTIONS.map(({ id, label, Icon }) => (
            <a key={id} href={`#${id}`} aria-current={section === id ? 'page' : undefined}>
              <Icon size={20} weight={section === id ? 'fill' : 'regular'} />{label}{badge(id) > 0 && <b>{badge(id)}</b>}
            </a>
          ))}
        </nav>
        <button type="button" className="sign-out" onClick={async () => { await api('admin/logout', { body: {} }).catch(() => {}); setSignedIn(false) }}><SignOutIcon size={20} />Chiqish</button>
      </aside>
      <main>
        {section === 'umumiy' && <Overview data={stats.data} error={stats.error} />}
        {section === 'buyurtmalar' && <Orders onChange={changed} />}
        {section === 'tolovlar' && <Topups onChange={changed} />}
        {section === 'mijozlar' && <Users />}
        {section === 'narxlar' && <Catalog />}
        {section === 'promokodlar' && <Promos />}
        {section === 'xabarlar' && <Broadcasts />}
        {section === 'sozlamalar' && <SettingsPage />}
      </main>
    </div>
  )
}

function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const action = useAction()
  return (
    <main className="login">
      <form className="panel stack" onSubmit={(e) => { e.preventDefault(); void action.run(async () => { await api('admin-login', { body: { password } }); onDone() }) }}>
        <Star size={40} />
        <h1>Boshqaruv paneli</h1>
        <Field label="Parol"><input type="password" autoComplete="current-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <ErrorNote>{action.error}</ErrorNote>
        <button className="btn primary wide" disabled={action.busy}>{action.busy ? 'Tekshirilmoqda…' : 'Kirish'}</button>
      </form>
    </main>
  )
}
