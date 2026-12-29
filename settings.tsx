import { useState } from 'react'
import { CheckCircleIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { num } from '../../shared/format'
import type { BotStatus, Settings } from '../../shared/types'
import { api, useAction, useLoad } from '../ui/api'
import { ErrorNote, Field, NumberInput, Rows, Switch } from '../ui/kit'

export function SettingsPage() {
  const { data, error, reload } = useLoad('settings', () => api<{ settings: Settings }>('admin/catalog'))
  return (
    <div className="page">
      <h1>Sozlamalar</h1>
      <Bot />
      {data ? <Shop initial={data.settings} onSaved={reload} /> : error ? <ErrorNote>{error}</ErrorNote> : <Rows />}
    </div>
  )
}

const Check = ({ ok, children }: { ok: boolean; children: React.ReactNode }) =>
  <li className={ok ? 'ok' : ''}>{ok ? <CheckCircleIcon size={20} weight="fill" /> : <WarningCircleIcon size={20} weight="fill" />}<span>{children}</span></li>

function Bot() {
  const { data, error, reload } = useLoad('bot', () => api<BotStatus>('admin/bot'))
  const action = useAction()
  const [link, setLink] = useState('')
  return (
    <section className="panel stack">
      <h2>Telegram bot</h2>
      <ErrorNote>{error ?? action.error}</ErrorNote>
      {!data ? !error && <Rows n={2} /> : (
        <>
          <ul className="checks">
            <Check ok={data.tokenSet && !data.error}>{!data.tokenSet ? 'Bot tokeni o‘rnatilmagan' : data.error ? `Token ishlamadi: ${data.error}` : `@${data.username} tokeni ishlayapti`}</Check>
            <Check ok={data.connected && !data.webhookError}>{!data.connected ? 'Bot do‘konga ulanmagan' : data.webhookError ? `Telegram saytga ulana olmayapti: ${data.webhookError}` : 'Bot do‘konga ulangan'}</Check>
            <Check ok={(data.starBalance ?? 0) > 0}>Bot balansi: {data.starBalance === null ? 'noma’lum' : `${num(data.starBalance)} Stars`}. Premium va sovg‘alar shu balansdan yuboriladi.</Check>
            <Check ok={data.adminChats > 0}>{data.adminChats > 0 ? `${data.adminChats} ta operator bildirishnoma oladi` : 'Bildirishnoma oladigan operator yo‘q'}</Check>
          </ul>
          <div className="row wrap">
            <button type="button" className={`btn ${data.connected ? '' : 'primary'}`} disabled={!data.tokenSet || action.busy} onClick={() => action.run(async () => { await api('admin/bot/connect', { body: {} }); await reload() })}>{data.connected ? 'Qayta ulash' : 'Botni ulash'}</button>
            <button type="button" className="btn" disabled={!data.connected || action.busy} onClick={() => action.run(async () => setLink((await api<{ url: string }>('admin/bot/admin-link', { body: {} })).url))}>Operator qo‘shish</button>
            {data.adminChats > 0 && <button type="button" className="btn danger" disabled={action.busy} onClick={() => action.run(async () => { await api('admin/bot/forget-admins', { body: {} }); await reload() })}>Operatorlarni uzish</button>}
          </div>
          {link && <p>Operator Telegram’da shu havolani ochib, «Start» bossin: <a href={link} target="_blank" rel="noopener noreferrer">havolani ochish</a>. Havola 15 daqiqa va bir kishi uchun ishlaydi.</p>}
        </>
      )}
    </section>
  )
}

function Shop({ initial, onSaved }: { initial: Settings; onSaved: () => void }) {
  const [v, setV] = useState(initial)
  const [saved, setSaved] = useState(false)
  const action = useAction()
  const set = <K extends keyof Settings>(k: K, value: Settings[K]) => { setV({ ...v, [k]: value }); setSaved(false) }
  const amount = (k: 'minTopup' | 'maxTopup' | 'referralPercent') => (n: number | null) => set(k, n as number)
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); void action.run(async () => {
      const { botUsername: _b, starPrice: _p, giftStarPrice: _g, starsMin: _m, starsMax: _x, ...body } = v
      await api('admin/settings', { method: 'PATCH', body })
      setSaved(true)
      onSaved()
    }) }}>
      <div className="two-col">
        <section className="panel stack">
          <h2>To‘lov kartasi</h2>
          <Field label="Karta raqami"><input inputMode="numeric" autoComplete="off" value={v.cardNumber.replace(/(\d{4})(?=\d)/g, '$1 ')} onChange={(e) => set('cardNumber', e.target.value.replace(/\D/g, '').slice(0, 16))} placeholder="8600 0000 0000 0000" /></Field>
          <Field label="Karta egasi"><input value={v.cardHolder} maxLength={60} autoComplete="off" onChange={(e) => set('cardHolder', e.target.value)} /></Field>
          <Field label="Karta turi yoki bank"><input value={v.cardBank} maxLength={40} onChange={(e) => set('cardBank', e.target.value)} placeholder="Humo" /></Field>
          <div className="two-col tight">
            <Field label="Eng kam to‘ldirish"><NumberInput value={v.minTopup} onChange={amount('minTopup')} suffix="so‘m" /></Field>
            <Field label="Eng ko‘p"><NumberInput value={v.maxTopup} onChange={amount('maxTopup')} suffix="so‘m" /></Field>
          </div>
        </section>
        <section className="panel stack">
          <h2>Do‘kon</h2>
          <Field label="Nomi"><input value={v.shopName} maxLength={40} onChange={(e) => set('shopName', e.target.value)} /></Field>
          <Field label="Yordam uchun username"><input value={v.supportUsername} maxLength={80} autoCapitalize="none" onChange={(e) => set('supportUsername', e.target.value)} placeholder="@yordam" /></Field>
          <Field label="Referal bonusi" hint="Do‘stining har bir yetkazilgan xarididan. 0 bo‘lsa o‘chadi."><NumberInput value={v.referralPercent} onChange={amount('referralPercent')} suffix="%" /></Field>
          <div>
            <Switch label="Do‘kon ochiq" checked={v.open} onChange={(x) => set('open', x)} />
            <Switch label="Stars sotuvi" checked={v.starsOn} onChange={(x) => set('starsOn', x)} />
            <Switch label="Premium sotuvi" checked={v.premiumOn} onChange={(x) => set('premiumOn', x)} />
            <Switch label="Sovg‘a sotuvi" checked={v.giftsOn} onChange={(x) => set('giftsOn', x)} />
            <Switch label="Avtomatik yetkazish" hint="Premium va sovg‘alarni bot o‘zi yuboradi" checked={v.autoDeliver} onChange={(x) => set('autoDeliver', x)} />
          </div>
        </section>
      </div>
      <ErrorNote>{action.error}</ErrorNote>
      <div className="row"><button className="btn primary" disabled={action.busy}>{action.busy ? 'Saqlanmoqda…' : 'Saqlash'}</button>{saved && <span role="status" className="muted">Saqlandi</span>}</div>
    </form>
  )
}
