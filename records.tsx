import { useDeferredValue, useState, type ReactNode } from 'react'
import { ArrowSquareOutIcon, MagnifyingGlassIcon } from '@phosphor-icons/react'
import { num, signed, som } from '../../shared/format'
import type { AdminOrder, AdminTopup, AdminUser, Tx, UserRef } from '../../shared/types'
import { api, useAction, useLoad } from '../ui/api'
import { CopyButton, Dialog, ErrorNote, Field, NumberInput, Rows, Star, Status, when } from '../ui/kit'
import { TX } from '../shop/Account'

interface Page<T> { items: T[]; more: boolean }

function useList<T>(resource: string, status: string, poll = 20_000) {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const query = useDeferredValue(q)
  const params = new URLSearchParams({ page: String(page), ...(status && { status }), ...(query && { q: query }) })
  const list = useLoad(`${resource}?${params}`, () => api<Page<T>>(`admin/${resource}?${params}`), poll)
  return { ...list, q, setQ: (v: string) => { setQ(v); setPage(0) }, page, setPage }
}

function ListPage<T>({ title, filters, status, setStatus, list, empty, placeholder, children }: {
  title: string; filters?: [string, string][]; status?: string; setStatus?: (s: string) => void
  list: ReturnType<typeof useList<T>>; empty: string; placeholder: string; children: (item: T) => ReactNode
}) {
  return (
    <div className="page">
      <h1>{title}</h1>
      <div className="toolbar">
        {filters && <div className="filters">{filters.map(([id, label]) => <button key={id} type="button" aria-pressed={status === id} onClick={() => { setStatus!(id); list.setPage(0) }}>{label}</button>)}</div>}
        <div className="search"><MagnifyingGlassIcon size={18} /><input type="search" aria-label="Qidirish" placeholder={placeholder} value={list.q} onChange={(e) => list.setQ(e.target.value)} /></div>
      </div>
      <ErrorNote>{list.error}</ErrorNote>
      {!list.data ? !list.error && <Rows n={6} /> : list.data.items.length === 0
        ? <div className="empty"><Star size={36} /><p>{list.q ? 'Hech narsa topilmadi.' : empty}</p></div>
        : <ul className="records">{list.data.items.map(children)}</ul>}
      {(list.page > 0 || list.data?.more) && (
        <div className="row pager">
          <button type="button" className="btn small" disabled={list.page === 0} onClick={() => list.setPage(list.page - 1)}>Oldingi</button>
          <span className="muted">{list.page + 1}-sahifa</span>
          <button type="button" className="btn small" disabled={!list.data?.more} onClick={() => list.setPage(list.page + 1)}>Keyingi</button>
        </div>
      )}
    </div>
  )
}

const Person = ({ user }: { user: UserRef }) => user.username
  ? <a href={`https://t.me/${user.username}`} target="_blank" rel="noopener noreferrer">@{user.username}</a>
  : <span>{user.firstName || 'Ismsiz'} (ID {user.telegramId})</span>

export function Orders({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState('open')
  const [openId, setOpen] = useState<number | null>(null)
  const list = useList<AdminOrder>('orders', status)
  const selected = list.data?.items.find((o) => o.id === openId)
  const changed = () => { setOpen(null); void list.reload(); onChange() }
  return (
    <>
      <ListPage title="Buyurtmalar" list={list} status={status} setStatus={setStatus} empty="Bu ro‘yxatda buyurtma yo‘q." placeholder="Raqam, username yoki ism"
        filters={[['open', 'Bajarilmagan'], ['completed', 'Yetkazilgan'], ['cancelled', 'Bekor qilingan'], ['', 'Hammasi']]}>
        {(o) => (
          <li key={o.id}>
            <div className="what"><b>{o.title}</b><span>#{o.id}, {when(o.createdAt)}</span></div>
            <div className="who"><span>Mijoz: <Person user={o.user} /></span><span>Kimga: {o.recipientUsername ? `@${o.recipientUsername}` : `ID ${o.recipientTelegramId}`}</span></div>
            <span className="amount">{som(o.amount)}</span><Status value={o.status} />
            <button type="button" className="btn small" onClick={() => setOpen(o.id)}>{o.status === 'pending' || o.status === 'processing' ? 'Bajarish' : 'Ko‘rish'}</button>
          </li>
        )}
      </ListPage>
      {selected && <OrderDialog key={selected.id} order={selected} onClose={() => setOpen(null)} onChange={changed} />}
    </>
  )
}

function OrderDialog({ order: o, onClose, onChange }: { order: AdminOrder; onClose: () => void; onChange: () => void }) {
  const action = useAction()
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const [result, setResult] = useState('')
  const open = o.status === 'pending' || o.status === 'processing'
  const act = (path: string, body: unknown = {}) => action.run(async () => {
    const next = await api<AdminOrder>(`admin/orders/${o.id}/${path}`, { body })
    if (path === 'deliver' && next.status !== 'completed') { setResult('Avtomatik yuborib bo‘lmadi. Sababini ro‘yxatdan qayta ochib ko‘ring yoki qo‘lda yuboring.'); return }
    onChange()
  })
  return (
    <Dialog title={`Buyurtma #${o.id}`} onClose={onClose}>
      <dl className="facts">
        <div><dt>Mahsulot</dt><dd>{o.title}</dd></div>
        <div><dt>Kimga</dt><dd>{o.recipientUsername ? <span className="row">@{o.recipientUsername}<CopyButton text={`@${o.recipientUsername}`} /></span> : `ID ${o.recipientTelegramId}`}</dd></div>
        <div><dt>Mijoz</dt><dd><Person user={o.user} /></dd></div>
        {o.message && <div><dt>Tabrik</dt><dd>{o.message}</dd></div>}
        <div><dt>To‘langan</dt><dd>{som(o.amount)}</dd></div>
        {o.promoCode && <div><dt>Promokod</dt><dd>{o.promoCode}, −{som(o.discount)}</dd></div>}
        <div><dt>Holat</dt><dd><Status value={o.status} /></dd></div>
        {o.delivery && <div><dt>Yetkazish</dt><dd>{o.delivery === 'auto' ? 'Avtomatik' : 'Qo‘lda'}</dd></div>}
        {o.closedAt && <div><dt>Yopilgan</dt><dd>{when(o.closedAt)}</dd></div>}
      </dl>
      {o.error && <p className="closed">{o.error}</p>}
      {result && <p className="closed">{result}</p>}
      <ErrorNote>{action.error}</ErrorNote>
      {open && !cancelling && (
        <div className="stack">
          {o.type !== 'gift' && <a className="btn wide" href={`https://fragment.com/${o.type === 'stars' ? 'stars' : 'premium/gift'}`} target="_blank" rel="noopener noreferrer"><ArrowSquareOutIcon size={18} />Fragment’da yuborish</a>}
          {o.type !== 'stars' && o.recipientTelegramId && <button type="button" className="btn wide" disabled={action.busy} onClick={() => act('deliver')}>{action.busy ? 'Yuborilmoqda…' : 'Bot orqali yuborish'}</button>}
          <button type="button" className="btn primary wide" disabled={action.busy} onClick={() => act('complete')}>Yetkazildi deb belgilash</button>
          <button type="button" className="btn danger wide" onClick={() => setCancelling(true)}>Bekor qilib, pulni qaytarish</button>
        </div>
      )}
      {open && cancelling && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void act('cancel', { reason }) }}>
          <Field label="Sabab" hint="Mijozga bot orqali yuboriladi."><input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Username topilmadi" /></Field>
          <button className="btn danger wide" disabled={action.busy}>{som(o.amount)} qaytarish</button>
          <button type="button" className="btn wide" onClick={() => setCancelling(false)}>Orqaga</button>
        </form>
      )}
    </Dialog>
  )
}

export function Topups({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState('pending')
  const [openId, setOpen] = useState<number | null>(null)
  const list = useList<AdminTopup>('topups', status)
  const selected = list.data?.items.find((t) => t.id === openId)
  return (
    <>
      <ListPage title="To‘lovlar" list={list} status={status} setStatus={setStatus} empty="Bu ro‘yxatda to‘lov yo‘q." placeholder="Raqam, username yoki ism"
        filters={[['pending', 'Kutilmoqda'], ['approved', 'Tasdiqlangan'], ['rejected', 'Rad etilgan'], ['', 'Hammasi']]}>
        {(t) => (
          <li key={t.id}>
            <div className="what"><b className="amount">{som(t.amount)}</b><span>#{t.id}, {when(t.createdAt)}</span></div>
            <div className="who"><Person user={t.user} />{t.note && <span>{t.note}</span>}</div>
            <span /><Status value={t.status} />
            <button type="button" className="btn small" onClick={() => setOpen(t.id)}>{t.status === 'pending' ? 'Tekshirish' : 'Chekni ko‘rish'}</button>
          </li>
        )}
      </ListPage>
      {selected && <TopupDialog key={selected.id} topup={selected} onClose={() => setOpen(null)} onChange={() => { setOpen(null); void list.reload(); onChange() }} />}
    </>
  )
}

function TopupDialog({ topup: t, onClose, onChange }: { topup: AdminTopup; onClose: () => void; onChange: () => void }) {
  const action = useAction()
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')
  const act = (path: string, body: unknown = {}) => action.run(async () => { await api(`admin/topups/${t.id}/${path}`, { body }); onChange() })
  const src = `/api/admin/topups/${t.id}/receipt`
  return (
    <Dialog title={`To‘lov #${t.id}`} onClose={onClose}>
      <a href={src} target="_blank" rel="noopener noreferrer" className="receipt"><img src={src} alt={`${som(t.amount)} o‘tkazma cheki`} /></a>
      <dl className="facts"><div><dt>Summa</dt><dd className="amount big">{som(t.amount)}</dd></div><div><dt>Mijoz</dt><dd><Person user={t.user} /></dd></div></dl>
      <ErrorNote>{action.error}</ErrorNote>
      {t.status === 'pending' && (rejecting ? (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void act('reject', { note }) }}>
          <Field label="Sabab" hint="Mijozga bot orqali yuboriladi."><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Chekdagi summa mos kelmadi" /></Field>
          <button className="btn danger wide" disabled={action.busy}>Rad etish</button>
          <button type="button" className="btn wide" onClick={() => setRejecting(false)}>Orqaga</button>
        </form>
      ) : (
        <div className="stack">
          <p className="muted small-text">Tasdiqlashdan oldin pul kartangizga tushganini bank ilovasida tekshiring.</p>
          <button type="button" className="btn primary wide" disabled={action.busy} onClick={() => act('approve')}>Tasdiqlash</button>
          <button type="button" className="btn danger wide" onClick={() => setRejecting(true)}>Rad etish</button>
        </div>
      ))}
    </Dialog>
  )
}

export function Users() {
  const [openId, setOpen] = useState<number | null>(null)
  const list = useList<AdminUser>('users', '', 60_000)
  const selected = list.data?.items.find((u) => u.id === openId)
  return (
    <>
      <ListPage title="Mijozlar" list={list} empty="Hali mijoz yo‘q. Ular botni ochishi bilan shu yerda chiqadi." placeholder="Username, ism yoki Telegram ID">
        {(u) => (
          <li key={u.id}>
            <div className="what"><b>{u.firstName || 'Ismsiz'}</b><Person user={u} /></div>
            <div className="who"><span>{num(u.orders)} ta xarid, {som(u.spent)}</span><span>Oxirgi tashrif: {when(u.lastSeenAt)}</span></div>
            <span className="amount">{som(u.balance)}</span>{u.blocked ? <span className="status bad">Bloklangan</span> : <span />}
            <button type="button" className="btn small" onClick={() => setOpen(u.id)}>Ochish</button>
          </li>
        )}
      </ListPage>
      {selected && <UserDialog key={selected.id} user={selected} onClose={() => setOpen(null)} onChange={list.reload} />}
    </>
  )
}

function UserDialog({ user: u, onClose, onChange }: { user: AdminUser; onClose: () => void; onChange: () => void }) {
  const action = useAction()
  const detail = useLoad(`user-${u.id}`, () => api<{ transactions: Tx[] }>(`admin/users/${u.id}`))
  const [amount, setAmount] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const patch = (body: unknown) => action.run(async () => {
    await api(`admin/users/${u.id}`, { method: 'PATCH', body })
    setAmount(null)
    setNote('')
    onChange()
    void detail.reload()
  })
  const ready = Boolean(amount && note.trim()) && !action.busy
  return (
    <Dialog title={u.firstName || 'Mijoz'} onClose={onClose}>
      <dl className="facts">
        <div><dt>Telegram</dt><dd><Person user={u} /></dd></div><div><dt>Telegram ID</dt><dd>{u.telegramId}</dd></div>
        <div><dt>Hisobi</dt><dd className="amount big">{som(u.balance)}</dd></div><div><dt>Qo‘shilgan</dt><dd>{when(u.createdAt)}</dd></div>
      </dl>
      <section className="stack">
        <h3>Hisobni tuzatish</h3>
        <NumberInput aria-label="Summa" value={amount} onChange={setAmount} suffix="so‘m" placeholder="10 000" />
        <input aria-label="Izoh" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Izoh, mijozga ko‘rinadi" />
        <div className="row"><button type="button" className="btn small" disabled={!ready} onClick={() => patch({ adjust: amount, note })}>Qo‘shish</button><button type="button" className="btn small danger" disabled={!ready} onClick={() => patch({ adjust: -amount!, note })}>Ayirish</button></div>
        <ErrorNote>{action.error}</ErrorNote>
      </section>
      <section><h3>Harakatlar</h3>
        {!detail.data ? <Rows n={2} /> : detail.data.transactions.length === 0 ? <p className="muted">Hali harakat yo‘q.</p> : <ul className="mini">{detail.data.transactions.map((t) => <li key={t.id}><span>{TX[t.type]}<small>{when(t.createdAt)}{t.note && `. ${t.note}`}</small></span><b className="amount">{signed(t.amount)}</b></li>)}</ul>}
      </section>
      <button type="button" className={`btn wide ${u.blocked ? '' : 'danger'}`} disabled={action.busy} onClick={() => patch({ blocked: !u.blocked })}>{u.blocked ? 'Blokdan chiqarish' : 'Bloklash'}</button>
    </Dialog>
  )
}
