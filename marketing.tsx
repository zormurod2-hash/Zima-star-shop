import { useState } from 'react'
import { num, som } from '../../shared/format'
import type { Broadcast, Promo } from '../../shared/types'
import { api, useAction, useLoad } from '../ui/api'
import { ErrorNote, Field, NumberInput, Rows, Switch, when } from '../ui/kit'

export function Promos() {
  const { data, error, reload } = useLoad('promos', () => api<Promo[]>('admin/promos'))
  const [code, setCode] = useState('')
  const [percent, setPercent] = useState<number | null>(5)
  const [maxUses, setMaxUses] = useState<number | null>(100)
  const [minAmount, setMinAmount] = useState<number | null>(null)
  const [expiresAt, setExpiresAt] = useState('')
  const create = useAction()
  const toggle = useAction()
  return (
    <div className="page">
      <h1>Promokodlar</h1>
      <div className="two-col side">
        <form className="panel stack" onSubmit={(e) => { e.preventDefault(); void create.run(async () => {
          await api('admin/promos', { body: { code, percent, maxUses, minAmount: minAmount ?? 0, expiresAt: expiresAt || null } })
          setCode('')
          await reload()
        }) }}>
          <h2>Yangi promokod</h2>
          <Field label="Kod"><input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="NAVRUZ" maxLength={24} autoCorrect="off" /></Field>
          <div className="two-col tight">
            <Field label="Chegirma"><NumberInput value={percent} onChange={setPercent} suffix="%" /></Field>
            <Field label="Necha kishiga"><NumberInput value={maxUses} onChange={setMaxUses} /></Field>
          </div>
          <Field label="Eng kam xarid (ixtiyoriy)"><NumberInput value={minAmount} onChange={setMinAmount} suffix="so‘m" /></Field>
          <Field label="Oxirgi kun (ixtiyoriy)"><input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} /></Field>
          <p className="muted small-text">Har bir mijoz kodni bir marta ishlata oladi.</p>
          <ErrorNote>{create.error}</ErrorNote>
          <button className="btn primary" disabled={create.busy}>Yaratish</button>
        </form>
        <section className="panel stack">
          <h2>Kodlar</h2>
          <ErrorNote>{error ?? toggle.error}</ErrorNote>
          {!data ? !error && <Rows /> : data.length === 0 ? <p className="muted">Hali promokod yo‘q.</p> : data.map((p) => (
            <Switch key={p.code} label={`${p.code}, −${p.percent}%`} checked={p.active}
              hint={[`${num(p.uses)} / ${num(p.maxUses)} ishlatilgan`, p.minAmount ? `${som(p.minAmount)} dan` : '', p.expiresAt ? `${when(p.expiresAt)} gacha` : ''].filter(Boolean).join(', ')}
              onChange={(active) => void toggle.run(async () => { await api(`admin/promos/${p.code}`, { method: 'PATCH', body: { active } }); await reload() })} />
          ))}
        </section>
      </div>
    </div>
  )
}

const STATE = { queued: ['To‘xtab qolgan', 'wait'], sending: ['Yuborilmoqda', 'wait'], done: ['Yakunlandi', 'good'] }

export function Broadcasts() {
  const { data, error, reload } = useLoad('broadcasts', () => api<Broadcast[]>('admin/broadcasts'), 5000)
  const [text, setText] = useState('')
  const [withButton, setWithButton] = useState(true)
  const [confirm, setConfirm] = useState(false)
  const action = useAction()
  return (
    <div className="page">
      <h1>Xabar yuborish</h1>
      <div className="two-col side">
        <form className="panel stack" onSubmit={async (e) => {
          e.preventDefault()
          if (!confirm) return setConfirm(true)
          const ok = await action.run(() => api('admin/broadcasts', { body: { text, withButton } }))
          if (ok) setText('')
          setConfirm(false)
          void reload()
        }}>
          <h2>Barcha mijozlarga</h2>
          <Field label="Xabar matni" hint={`${num(text.length)} / 3 500`}><textarea rows={8} required maxLength={3500} value={text} onChange={(e) => { setText(e.target.value); setConfirm(false) }} placeholder="Bugun Stars narxi arzonlashdi…" /></Field>
          <Switch label="«Do‘konni ochish» tugmasi" checked={withButton} onChange={setWithButton} />
          <ErrorNote>{action.error}</ErrorNote>
          {confirm && <p className="closed">Xabar botdagi barcha mijozlarga ketadi, keyin qaytarib bo‘lmaydi.</p>}
          <button className="btn primary" disabled={action.busy || !text.trim()}>{action.busy ? 'Yuborilmoqda…' : confirm ? 'Ha, hammaga yuborish' : 'Yuborish'}</button>
        </form>
        <section className="panel stack">
          <h2>Yuborilganlar</h2>
          <ErrorNote>{error}</ErrorNote>
          {!data ? !error && <Rows /> : data.length === 0 ? <p className="muted">Hali xabar yuborilmagan.</p> : (
            <ul className="mini">{data.map((b) => (
              <li key={b.id}>
                <span><span className="clamp">{b.text}</span><small>{when(b.createdAt)}. {num(b.sent)} / {num(b.total)} yetdi{b.failed > 0 && `, ${num(b.failed)} yetmadi`}</small></span>
                {b.status === 'queued' && Date.now() - +new Date(b.createdAt) > 20_000
                  ? <button type="button" className="btn small" onClick={() => action.run(async () => { await api(`admin/broadcasts/${b.id}/resume`, { body: {} }); await reload() })}>Davom ettirish</button>
                  : <span className={`status ${STATE[b.status][1]}`}>{b.status === 'queued' ? 'Navbatda' : STATE[b.status][0]}</span>}
              </li>
            ))}</ul>
          )}
        </section>
      </div>
    </div>
  )
}
