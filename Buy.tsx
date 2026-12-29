import { useEffect, useState } from 'react'
import { CheckCircleIcon, ClockIcon, CrownSimpleIcon, GiftIcon, TagIcon } from '@phosphor-icons/react'
import { num, parseUsername, som } from '../../shared/format'
import type { Catalog, CreateOrder, Me, Order, Service } from '../../shared/types'
import { useAction } from '../ui/api'
import { Dialog, ErrorNote, Field, NumberInput, Star } from '../ui/kit'
import { haptic, inTelegram, shopApi } from './telegram'
import { BotLink } from './Shop'

const PACKS = [50, 100, 250, 500, 1000, 2500]

export function Buy({ catalog, me, active, onTopUp, onDone, onOrders }: {
  catalog: Catalog; me?: Me; active: boolean; onTopUp: (n: number) => void; onDone: () => void; onOrders: () => void
}) {
  const { settings: s, plans, gifts } = catalog
  const services = ([
    { id: 'stars', label: 'Stars', on: s.starsOn }, { id: 'premium', label: 'Premium', on: plans.length > 0 }, { id: 'gift', label: 'Sovg‘a', on: gifts.length > 0 },
  ] as { id: Service; label: string; on: boolean }[]).filter((x) => x.on)

  const [picked, setService] = useState<Service>('stars')
  const service = services.some((x) => x.id === picked) ? picked : services[0]?.id
  const [stars, setStars] = useState<number | null>(Math.max(100, s.starsMin))
  const [months, setMonths] = useState<number | null>(null)
  const [giftId, setGiftId] = useState<string | null>(null)
  const [forFriend, setForFriend] = useState(false)
  const [friend, setFriend] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [promoInput, setPromoInput] = useState('')
  const [promo, setPromo] = useState('')
  const [discount, setDiscount] = useState<{ key: string; amount: number; error?: string } | null>(null)
  const [review, setReview] = useState<CreateOrder | null>(null)

  const plan = plans.find((p) => p.months === months) ?? plans[0]
  const gift = gifts.find((g) => g.id === giftId)
  const starsValid = stars !== null && stars >= s.starsMin && stars <= s.starsMax
  const price = service === 'stars' ? (stars ?? 0) * s.starPrice : service === 'premium' ? plan?.price ?? 0 : gift?.price ?? 0
  const itemKey = `${service}:${service === 'stars' ? stars : service === 'premium' ? plan?.months : giftId}:${promo}`

  const item = (): CreateOrder => ({
    requestKey: crypto.randomUUID(), type: service, stars: stars ?? 0, months: plan?.months, giftId: giftId ?? '',
    recipient: forFriend ? friend : 'self', message, promoCode: promo,
  })

  // The server prices the promo code again for every change of item.
  const quotable = Boolean(promo) && (service === 'stars' ? starsValid : service === 'premium' ? Boolean(plan) : Boolean(gift))
  useEffect(() => {
    if (!quotable) return
    let stale = false
    const timer = setTimeout(() => {
      shopApi<{ discount: number }>('quote', item()).then(
        (q) => { if (!stale) setDiscount({ key: itemKey, amount: q.discount }) },
        (err: Error) => { if (!stale) setDiscount({ key: itemKey, amount: 0, error: err.message }) },
      )
    }, 250)
    return () => { stale = true; clearTimeout(timer) }
  }, [itemKey, quotable])

  const quoted = quotable && discount?.key === itemKey ? discount : null
  const total = price - (quoted?.amount ?? 0)

  function openReview() {
    setError('')
    if (service === 'stars' && !starsValid) return setError(`Stars soni ${num(s.starsMin)} dan ${num(s.starsMax)} gacha bo‘lsin.`)
    if (service === 'gift' && !gift) return setError('Avval sovg‘ani tanlang.')
    if (forFriend && !parseUsername(friend)) return setError('Do‘stingizning username’ini kiriting. Masalan: @dilnoza')
    if (!forFriend && service === 'stars' && me && !me.username) return setError('Stars olish uchun avval Telegram sozlamalarida username o‘rnating.')
    if (quoted?.error) return setError('Promokodni o‘chiring yoki boshqasini kiriting.')
    setReview(item())
  }

  if (!service) return <div className="pad"><p className="closed">Hozircha sotuvda hech narsa yo‘q.</p></div>
  const title = service === 'stars' ? `${num(stars ?? 0)} Stars` : service === 'premium' ? `Premium, ${plan.months} oy` : gift?.title ?? 'Sovg‘a tanlanmagan'

  return (
    <div className="pad buy">
      <div className="segments" role="tablist" aria-label="Xizmat turi">
        {services.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={service === x.id} onClick={() => { haptic('select'); setService(x.id); setError('') }}>
            {x.id === 'stars' ? <Star size={18} /> : x.id === 'premium' ? <CrownSimpleIcon size={19} weight="fill" /> : <GiftIcon size={19} weight="fill" />}{x.label}
          </button>
        ))}
      </div>

      {service === 'stars' && (
        <section className="stack" aria-label="Stars soni">
          <div className="packs">
            {PACKS.filter((n) => n >= s.starsMin && n <= s.starsMax).map((n) => (
              <button key={n} type="button" className="choice" aria-pressed={stars === n} onClick={() => { haptic('select'); setStars(n) }}>
                <b><Star size={17} />{num(n)}</b><span>{som(n * s.starPrice)}</span>
              </button>
            ))}
          </div>
          <Field label="Boshqa miqdor" hint={`${num(s.starsMin)} dan ${num(s.starsMax)} gacha. 1 Star ${som(s.starPrice)}.`}>
            <NumberInput value={stars} onChange={setStars} suffix="Stars" />
          </Field>
        </section>
      )}

      {service === 'premium' && (
        <section className="plans" aria-label="Premium muddati">
          {plans.map((p) => (
            <button key={p.months} type="button" className="choice plan" aria-pressed={plan.months === p.months} onClick={() => { haptic('select'); setMonths(p.months) }}>
              <b>{p.months} oy</b><span>oyiga {som(p.price / p.months)}</span><strong className="amount">{som(p.price)}</strong>
            </button>
          ))}
          <p className="muted small-text">Premium qabul qiluvchiga Telegram sovg‘asi sifatida keladi. Parol yoki SMS kod so‘ralmaydi.</p>
        </section>
      )}

      {service === 'gift' && (
        <section className="gifts" aria-label="Sovg‘alar">
          {gifts.map((g) => (
            <button key={g.id} type="button" className="choice gift" aria-pressed={giftId === g.id} onClick={() => { haptic('select'); setGiftId(g.id); setError('') }}>
              {g.hasImage ? <img src={`/api/shop/gift-image/${g.id}`} alt="" width={64} height={64} loading="lazy" /> : <i aria-hidden="true">{g.emoji}</i>}
              <b>{g.title}</b><span>{som(g.price)}</span>
              {g.limited && g.remaining !== null && <em>{num(g.remaining)} ta qoldi</em>}
            </button>
          ))}
        </section>
      )}

      <section className="stack">
        <h2>Kimga</h2>
        <div className="segments two">
          <button type="button" aria-pressed={!forFriend} onClick={() => setForFriend(false)}>O‘zimga</button>
          <button type="button" aria-pressed={forFriend} onClick={() => setForFriend(true)}>Do‘stimga</button>
        </div>
        {forFriend && (
          <Field label="Do‘stingizning username’i">
            <input value={friend} onChange={(e) => setFriend(e.target.value)} placeholder="@dilnoza" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={80} />
          </Field>
        )}
        {service !== 'stars' && (
          <Field label="Tabrik matni (ixtiyoriy)" hint={`${message.length} / 128`}>
            <textarea rows={2} maxLength={128} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Tug‘ilgan kuning bilan!" />
          </Field>
        )}
        {inTelegram && (promo ? (
          <div className="promo-on">
            <div className="between"><span className="row"><TagIcon size={18} weight="fill" /><b>{promo}</b></span>
              <button type="button" className="btn small" onClick={() => { setPromo(''); setPromoInput('') }}>O‘chirish</button></div>
            {quoted?.error ? <ErrorNote>{quoted.error}</ErrorNote> : quoted ? <span className="muted">Chegirma: {som(quoted.amount)}</span> : <span className="muted">{quotable ? 'Tekshirilmoqda…' : 'Mahsulot tanlangach hisoblanadi'}</span>}
          </div>
        ) : (
          <form className="promo" onSubmit={(e) => { e.preventDefault(); if (promoInput.trim()) setPromo(promoInput.trim().toUpperCase()) }}>
            <input aria-label="Promokod" placeholder="Promokod" value={promoInput} onChange={(e) => setPromoInput(e.target.value)} maxLength={24} autoCapitalize="characters" autoCorrect="off" />
            <button className="btn" disabled={!promoInput.trim()}>Qo‘llash</button>
          </form>
        ))}
        <ErrorNote>{error}</ErrorNote>
      </section>

      {active && (
        <div className="paybar">
          <div><span>{title}</span><strong className="amount">{som(total)}</strong></div>
          {inTelegram
            ? <button type="button" className="btn primary" disabled={!s.open || !me || (quotable && !quoted)} onClick={openReview}>Davom etish</button>
            : <BotLink bot={s.botUsername} />}
        </div>
      )}

      {review && me && (
        <Review order={review} title={title} total={total} discount={quoted?.amount ?? 0} me={me}
          onClose={() => setReview(null)} onTopUp={(n) => { setReview(null); onTopUp(n) }} onDone={onDone}
          onOrders={() => { setReview(null); onOrders() }} />
      )}
    </div>
  )
}

function Review({ order, title, total, discount, me, onClose, onTopUp, onDone, onOrders }: {
  order: CreateOrder; title: string; total: number; discount: number; me: Me
  onClose: () => void; onTopUp: (n: number) => void; onDone: () => void; onOrders: () => void
}) {
  const pay = useAction()
  const [done, setDone] = useState<Order | null>(null)
  const to = order.recipient === 'self' ? 'O‘zimga' : `@${parseUsername(order.recipient)}`
  const short = total - me.balance

  if (done) {
    const delivered = done.status === 'completed'
    return (
      <Dialog title={delivered ? 'Yetkazildi' : 'Buyurtma qabul qilindi'} onClose={onClose}>
        <div className="done">
          {delivered ? <CheckCircleIcon size={52} weight="fill" /> : <ClockIcon size={52} weight="fill" />}
          <p><b>#{done.id} {done.title}</b><br />{delivered ? 'Sovg‘a qabul qiluvchining Telegram hisobiga yuborildi.' : 'Operator buyurtmani bajaradi. Yetkazilganda bot sizga xabar beradi.'}</p>
        </div>
        <button type="button" className="btn wide" onClick={onOrders}>Buyurtmalarimni ko‘rish</button>
      </Dialog>
    )
  }

  return (
    <Dialog title="Tekshirib oling" onClose={onClose}>
      <dl className="facts">
        <div><dt>Mahsulot</dt><dd>{title}</dd></div>
        <div><dt>Kimga</dt><dd>{to}</dd></div>
        {order.message && order.type !== 'stars' && <div><dt>Tabrik</dt><dd>{order.message}</dd></div>}
        {discount > 0 && <div><dt>Chegirma</dt><dd>−{som(discount)}</dd></div>}
        <div><dt>Hisobingiz</dt><dd>{som(me.balance)}</dd></div>
        <div><dt>To‘lov</dt><dd className="amount big">{som(total)}</dd></div>
      </dl>
      <ErrorNote>{pay.error}</ErrorNote>
      {short > 0 ? (
        <>
          <p className="muted">Hisobingizda {som(short)} yetmayapti.</p>
          <button type="button" className="btn primary wide" onClick={() => onTopUp(short)}>Hisobni to‘ldirish</button>
        </>
      ) : (
        <button type="button" className="btn primary wide" disabled={pay.busy} onClick={async () => {
          const ok = await pay.run(async () => setDone(await shopApi<Order>('orders', order)))
          haptic(ok ? 'success' : 'error')
          onDone()
        }}>{pay.busy ? 'Yuborilmoqda…' : `${som(total)} to‘lash`}</button>
      )}
    </Dialog>
  )
}
