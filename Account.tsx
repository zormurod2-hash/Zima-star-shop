import { useEffect, useRef, useState } from 'react'
import { CreditCardIcon, ImageIcon, PaperPlaneTiltIcon, QuestionIcon } from '@phosphor-icons/react'
import { num, signed, som } from '../../shared/format'
import type { Catalog, Me } from '../../shared/types'
import { useAction } from '../ui/api'
import { CopyButton, ErrorNote, Field, NumberInput, Rows, Star, Status, when } from '../ui/kit'
import { haptic, inTelegram, openTelegram, shopApi } from './telegram'
import { BotLink, type History } from './Shop'

type PublicSettings = Catalog['settings']
interface Loaded { data?: History; error?: string; reload: () => void }

const Gate = ({ bot, children }: { bot: string; children: string }) => (
  <div className="empty"><Star size={44} /><p>{children}</p><BotLink bot={bot} /></div>
)

/** Phone photos can exceed the upload limit, so they are scaled down before sending. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file)
    const k = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * k)
    canvas.height = Math.round(bitmap.height * k)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no()), 'image/jpeg', .85))
  } catch {
    return file
  }
}

export function Wallet({ settings: s, me, history, needed, onDone }: { settings: PublicSettings; me?: Me; history: Loaded; needed: number | null; onDone: () => void }) {
  const start = needed === null ? null : Math.max(s.minTopup, Math.ceil(needed / 1000) * 1000)
  const [amount, setAmount] = useState<number | null>(start)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [sent, setSent] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const action = useAction()

  useEffect(() => {
    if (!file) return setPreview('')
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  if (!inTelegram) return <div className="pad"><Gate bot={s.botUsername}>Hisobni to‘ldirish uchun do‘konni Telegram ichida oching.</Gate></div>
  if (!me) return <div className="pad"><Rows /></div>

  const submit = () => action.run(async () => {
    if (amount === null || amount < s.minTopup || amount > s.maxTopup) throw new Error(`Summa ${som(s.minTopup)} dan ${som(s.maxTopup)} gacha bo‘lsin.`)
    if (!file) throw new Error('O‘tkazma chekining rasmini yuklang.')
    const form = new FormData()
    form.set('amount', String(amount))
    form.set('receipt', await shrink(file), 'chek.jpg')
    await shopApi('topups', form)
    haptic('success')
    setSent(true)
    setFile(null)
    setAmount(null)
    onDone()
  })

  const pending = history.data?.topups.filter((t) => t.status !== 'approved') ?? []
  return (
    <div className="pad stack wide-gap">
      <h1>Hisobni to‘ldirish</h1>
      {!me.card ? <p className="closed">To‘lov kartasi hali kiritilmagan. Birozdan so‘ng qaytib ko‘ring.</p> : sent ? (
        <div className="empty"><Star size={44} /><p><b>Chek yuborildi.</b><br />Operator tasdiqlagach, pul hisobingizga tushadi va bot xabar beradi.</p>
          <button type="button" className="btn" onClick={() => setSent(false)}>Yana to‘ldirish</button></div>
      ) : (
        <ol className="steps">
          <li>
            <h2>Summani yozing</h2>
            <NumberInput aria-label="Summa" value={amount} onChange={setAmount} suffix="so‘m" placeholder={num(s.minTopup)} />
            <div className="chips">{[20000, 50000, 100000, 250000].filter((n) => n >= s.minTopup && n <= s.maxTopup).map((n) => <button key={n} type="button" aria-pressed={amount === n} onClick={() => setAmount(n)}>{num(n)}</button>)}</div>
          </li>
          <li>
            <h2>Shu kartaga o‘tkazing</h2>
            <div className="bank-card">
              <span className="row"><CreditCardIcon size={20} />{me.card.bank || 'Karta'}</span>
              <strong className="amount">{me.card.number.replace(/(\d{4})(?=\d)/g, '$1 ')}</strong>
              <div className="between"><span>{me.card.holder}</span><CopyButton text={me.card.number} /></div>
            </div>
            <p className="muted small-text">Click, Payme yoki bank ilovangizdan o‘tkazishingiz mumkin.</p>
          </li>
          <li>
            <h2>Chek rasmini yuklang</h2>
            <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = '' }} />
            <button type="button" className="drop" onClick={() => input.current?.click()}>
              {preview ? <img src={preview} alt="Tanlangan chek" /> : <ImageIcon size={28} />}
              <span>{file ? 'Boshqa rasm tanlash' : 'Rasm tanlash'}</span>
            </button>
          </li>
          <li className="last">
            <ErrorNote>{action.error}</ErrorNote>
            <button type="button" className="btn primary wide" disabled={action.busy} onClick={submit}>{action.busy ? 'Yuborilmoqda…' : 'Tasdiqlashga yuborish'}</button>
          </li>
        </ol>
      )}

      {pending.length > 0 && (
        <section><h2>To‘lovlaringiz</h2>
          <ul className="list">{pending.map((t) => <li key={t.id}><div><b className="amount">{som(t.amount)}</b><span>{when(t.createdAt)}{t.note && `. ${t.note}`}</span></div><Status value={t.status} /></li>)}</ul>
        </section>
      )}
      <section><h2>Harakatlar</h2>
        {history.error && <ErrorNote>{history.error}</ErrorNote>}
        {!history.data ? !history.error && <Rows /> : history.data.transactions.length === 0 ? <p className="muted">Hisobingizda hali harakat yo‘q.</p> : (
          <ul className="list">{history.data.transactions.map((t) => (
            <li key={t.id}><div><b>{TX[t.type]}</b><span>{when(t.createdAt)}{t.note && `. ${t.note}`}</span></div><span className={`amount ${t.amount > 0 ? 'plus' : ''}`}>{signed(t.amount)}</span></li>
          ))}</ul>
        )}
      </section>
    </div>
  )
}

export const TX = { topup: 'Hisob to‘ldirildi', order: 'Xarid', refund: 'Pul qaytarildi', referral: 'Referal bonusi', adjust: 'Operator tuzatishi' }

export function Orders({ bot, history, onShop }: { bot: string; history: Loaded; onShop: () => void }) {
  if (!inTelegram) return <div className="pad"><Gate bot={bot}>Buyurtmalaringiz Telegram ichida ko‘rinadi.</Gate></div>
  return (
    <div className="pad stack wide-gap">
      <h1>Buyurtmalar</h1>
      {history.error && <ErrorNote>{history.error}</ErrorNote>}
      {!history.data ? !history.error && <Rows /> : history.data.orders.length === 0 ? (
        <div className="empty"><Star size={44} /><p>Hali buyurtma bermagansiz.</p><button type="button" className="btn primary" onClick={onShop}>Do‘konga o‘tish</button></div>
      ) : (
        <ul className="list">{history.data.orders.map((o) => (
          <li key={o.id}>
            <div><b>{o.title}</b><span>#{o.id}, {when(o.createdAt)}{o.recipientUsername && `. @${o.recipientUsername}`}</span></div>
            <div className="end"><span className="amount">{som(o.amount)}</span><Status value={o.status} customer /></div>
          </li>
        ))}</ul>
      )}
    </div>
  )
}

export function Account({ settings: s, me }: { settings: PublicSettings; me?: Me }) {
  if (!inTelegram) return <div className="pad"><Gate bot={s.botUsername}>Profilingiz Telegram ichida ochiladi.</Gate></div>
  if (!me) return <div className="pad"><Rows /></div>
  const link = `https://t.me/${s.botUsername}?start=ref_${me.id}`
  return (
    <div className="pad stack wide-gap">
      <div><h1>{me.firstName || 'Profil'}</h1><p className="muted">{me.username ? `@${me.username}` : 'Username o‘rnatilmagan'}, ID {me.telegramId}</p></div>
      {s.referralPercent > 0 && s.botUsername && (
        <section className="panel stack">
          <h2>Do‘stlarni taklif qiling</h2>
          <p>Havolangiz orqali kelgan do‘stingizning har bir xarididan {s.referralPercent}% hisobingizga tushadi.</p>
          <dl className="facts">
            <div><dt>Taklif qilinganlar</dt><dd>{num(me.referrals)}</dd></div>
            <div><dt>Bonus</dt><dd>{som(me.referralEarned)}</dd></div>
          </dl>
          <div className="row">
            <button type="button" className="btn primary" onClick={() => openTelegram(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Telegram Stars, Premium va sovg‘alar so‘mda')}`)}><PaperPlaneTiltIcon size={18} weight="fill" />Ulashish</button>
            <CopyButton text={link} label="Havola" />
          </div>
        </section>
      )}
      <section className="stack">
        <h2>Savollar</h2>
        <div className="faq">
          <details><summary>Buyurtma qancha vaqtda yetadi?</summary><p>Stars’ni operator qo‘lda yuboradi. Premium va sovg‘alar qabul qiluvchi botdan foydalangan bo‘lsa avtomatik ketadi, aks holda operator yuboradi.</p></details>
          <details><summary>Akkauntim paroli kerakmi?</summary><p>Yo‘q. Faqat username kerak. Parol yoki SMS kodni hech kimga bermang.</p></details>
          <details><summary>Buyurtma bekor bo‘lsa-chi?</summary><p>To‘lagan pulingiz shu zahoti hisobingizga qaytadi.</p></details>
        </div>
        {s.supportUsername && <button type="button" className="btn" onClick={() => openTelegram(`https://t.me/${s.supportUsername}`)}><QuestionIcon size={20} />Yordamga yozish</button>}
      </section>
    </div>
  )
}
