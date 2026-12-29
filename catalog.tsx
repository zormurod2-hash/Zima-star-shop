import { useState } from 'react'
import { ArrowsClockwiseIcon } from '@phosphor-icons/react'
import { num, som } from '../../shared/format'
import type { AdminGift, PremiumPlan, Settings } from '../../shared/types'
import { api, useAction, useLoad } from '../ui/api'
import { ErrorNote, Field, NumberInput, Rows, Switch } from '../ui/kit'

interface Data { settings: Settings; plans: PremiumPlan[]; gifts: AdminGift[] }

export function Catalog() {
  const { data, error, reload } = useLoad('catalog', () => api<Data>('admin/catalog'))
  const sync = useAction()
  const [synced, setSynced] = useState('')
  if (!data) return error ? <ErrorNote>{error}</ErrorNote> : <Rows n={6} />
  return (
    <div className="page">
      <h1>Narxlar</h1>
      <div className="two-col">
        <StarPrices key={JSON.stringify(data.settings)} s={data.settings} onSaved={reload} />
        <section className="panel stack">
          <h2>Premium</h2>
          {data.plans.map((p) => <Plan key={`${p.months}-${p.price}-${p.active}`} plan={p} onSaved={reload} />)}
          <p className="muted small-text">Bot orqali yuborilganda bot balansidan 3 oy uchun 1 000, 6 oy uchun 1 500, 12 oy uchun 2 500 Stars yechiladi.</p>
        </section>
      </div>
      <section className="panel stack">
        <div className="between wrap">
          <div><h2>Sovg‘alar</h2><p className="muted small-text">Narx bo‘sh qolsa, Stars narxidan hisoblanadi.</p></div>
          <button type="button" className="btn" disabled={sync.busy} onClick={() => sync.run(async () => {
            const r = await api<{ count: number }>('admin/gifts/sync', { body: {} })
            setSynced(`Telegram’dan ${r.count} ta sovg‘a olindi.`)
            await reload()
          })}><ArrowsClockwiseIcon size={18} />{sync.busy ? 'Yangilanmoqda…' : 'Telegram’dan yangilash'}</button>
        </div>
        <ErrorNote>{sync.error}</ErrorNote>
        {synced && <p className="muted">{synced}</p>}
        <div className="gift-rows">{data.gifts.map((g) => <Gift key={`${g.id}-${g.title}-${g.priceOverride}-${g.active}`} gift={g} onSaved={reload} />)}</div>
      </section>
    </div>
  )
}

function StarPrices({ s, onSaved }: { s: Settings; onSaved: () => void }) {
  const [v, setV] = useState({ starPrice: s.starPrice as number | null, giftStarPrice: s.giftStarPrice as number | null, starsMin: s.starsMin as number | null, starsMax: s.starsMax as number | null })
  const action = useAction()
  const set = (k: keyof typeof v) => (n: number | null) => setV({ ...v, [k]: n })
  return (
    <form className="panel stack" onSubmit={(e) => { e.preventDefault(); void action.run(async () => { await api('admin/settings', { method: 'PATCH', body: v }); onSaved() }) }}>
      <h2>Stars</h2>
      <Field label="1 Star narxi" hint={`100 Stars mijozga ${som((v.starPrice ?? 0) * 100)}`}><NumberInput value={v.starPrice} onChange={set('starPrice')} suffix="so‘m" /></Field>
      <div className="two-col tight">
        <Field label="Eng kam"><NumberInput value={v.starsMin} onChange={set('starsMin')} /></Field>
        <Field label="Eng ko‘p"><NumberInput value={v.starsMax} onChange={set('starsMax')} /></Field>
      </div>
      <Field label="Sovg‘alar uchun 1 Star narxi" hint={`15 Stars’lik sovg‘a ${som(Math.ceil((v.giftStarPrice ?? 0) * 15 / 100) * 100)}`}><NumberInput value={v.giftStarPrice} onChange={set('giftStarPrice')} suffix="so‘m" /></Field>
      <ErrorNote>{action.error}</ErrorNote>
      <button className="btn primary" disabled={action.busy}>Saqlash</button>
    </form>
  )
}

function Plan({ plan, onSaved }: { plan: PremiumPlan; onSaved: () => void }) {
  const [price, setPrice] = useState<number | null>(plan.price)
  const action = useAction()
  const save = (active: boolean) => action.run(async () => { await api(`admin/plans/${plan.months}`, { method: 'PATCH', body: { price, active } }); onSaved() })
  return (
    <form className="plan-row" onSubmit={(e) => { e.preventDefault(); void save(plan.active) }}>
      <Switch label={`${plan.months} oy`} checked={plan.active} onChange={(a) => void save(a)} />
      <div className="row"><NumberInput aria-label={`${plan.months} oylik narx`} value={price} onChange={setPrice} suffix="so‘m" /><button className="btn" disabled={action.busy || price === plan.price}>Saqlash</button></div>
      <ErrorNote>{action.error}</ErrorNote>
    </form>
  )
}

function Gift({ gift: g, onSaved }: { gift: AdminGift; onSaved: () => void }) {
  const [title, setTitle] = useState(g.title)
  const [price, setPrice] = useState(g.priceOverride)
  const action = useAction()
  const save = (active: boolean) => action.run(async () => { await api(`admin/gifts/${g.id}`, { method: 'PATCH', body: { title, priceOverride: price, active } }); onSaved() })
  const dirty = title !== g.title || price !== g.priceOverride
  return (
    <form className={g.available ? '' : 'gone'} onSubmit={(e) => { e.preventDefault(); void save(g.active) }}>
      {g.hasImage ? <img src={`/api/shop/gift-image/${g.id}`} alt="" width={40} height={40} loading="lazy" /> : <i aria-hidden="true">{g.emoji}</i>}
      <input aria-label="Nomi" value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} />
      <span className="muted">{num(g.starCount)} Stars{!g.available && <><br />Telegram’da yo‘q</>}{g.available && g.limited && g.remaining !== null && <><br />{num(g.remaining)} ta qoldi</>}</span>
      <NumberInput aria-label="Narxi" value={price} onChange={setPrice} placeholder={num(g.price)} suffix="so‘m" />
      <button className="btn small" disabled={!dirty || action.busy}>Saqlash</button>
      <input type="checkbox" role="switch" className="switch" aria-label={`${g.title} sotuvda`} checked={g.active} onChange={(e) => void save(e.target.checked)} />
      <ErrorNote>{action.error}</ErrorNote>
    </form>
  )
}
