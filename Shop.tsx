import './shop.css'
import { useEffect, useState } from 'react'
import { ClockCounterClockwiseIcon, StorefrontIcon, TelegramLogoIcon, UserIcon, WalletIcon } from '@phosphor-icons/react'
import { som } from '../../shared/format'
import type { Catalog, Me, Order, Topup, Tx } from '../../shared/types'
import { useLoad } from '../ui/api'
import { ErrorNote, Rows, Star } from '../ui/kit'
import { Account, Orders, Wallet } from './Account'
import { Buy } from './Buy'
import { haptic, inTelegram, openTelegram, setupTelegram, shopApi } from './telegram'

export interface History { orders: Order[]; topups: Topup[]; transactions: Tx[] }
export type Tab = 'shop' | 'wallet' | 'orders' | 'account'

const TABS = [
  { id: 'shop', label: 'Do‘kon', Icon: StorefrontIcon },
  { id: 'wallet', label: 'Hisob', Icon: WalletIcon },
  { id: 'orders', label: 'Buyurtmalar', Icon: ClockCounterClockwiseIcon },
  { id: 'account', label: 'Profil', Icon: UserIcon },
] as const

export function BotLink({ bot, wide }: { bot: string; wide?: boolean }) {
  if (!bot) return <p className="muted">Bot tez orada ishga tushadi.</p>
  return (
    <button type="button" className={`btn primary ${wide ? 'wide' : ''}`} onClick={() => openTelegram(`https://t.me/${bot}?start=web`)}>
      <TelegramLogoIcon size={20} weight="fill" />Telegram’da ochish
    </button>
  )
}

export default function Shop() {
  const [tab, setTab] = useState<Tab>('shop')
  const [needed, setNeeded] = useState<number | null>(null)
  const catalog = useLoad('catalog', () => shopApi<Catalog>('catalog'), 120_000)
  const me = useLoad(inTelegram ? 'me' : null, () => shopApi<Me>('me'), 20_000)
  const history = useLoad(inTelegram && tab !== 'shop' ? 'history' : null, () => shopApi<History>('history'), 20_000)

  useEffect(setupTelegram, [])
  const shopName = catalog.data?.settings.shopName
  useEffect(() => { if (shopName) document.title = `${shopName}: Telegram Stars, Premium va sovg‘alar so‘mda` }, [shopName])

  const go = (next: Tab) => { haptic('select'); setTab(next); window.scrollTo(0, 0) }
  const refresh = () => { void me.reload(); void history.reload() }
  const topUp = (amount: number | null) => { setNeeded(amount); go('wallet') }

  if (!catalog.data) {
    return (
      <main className="shop-loading">
        {catalog.error ? <><ErrorNote>{catalog.error}</ErrorNote><button className="btn" onClick={catalog.reload}>Qayta urinish</button></> : <Rows n={5} />}
      </main>
    )
  }
  const { settings } = catalog.data

  return (
    <div className={`shop ${inTelegram ? '' : 'on-web'}`}>
      <header className="hero">
        <div className="brand"><Star size={26} />{settings.shopName}</div>
        {inTelegram ? (
          <div className="between hero-balance">
            <div>
              <span>Hisobingiz</span>
              <strong className="amount">{me.data ? som(me.data.balance) : '…'}</strong>
            </div>
            <button type="button" className="btn primary small" onClick={() => topUp(null)}>To‘ldirish</button>
          </div>
        ) : (
          <div className="hero-intro">
            <h1>Stars, Premium va sovg‘alar so‘mda</h1>
            <p>O‘zingizga oling yoki do‘stingizga yuboring. Xarid Telegram ichida rasmiylashtiriladi.</p>
            <BotLink bot={settings.botUsername} />
          </div>
        )}
      </header>

      <div className="app">
        <main>
          {me.error && <div className="pad"><ErrorNote>{me.error}</ErrorNote></div>}
          {!settings.open && <div className="pad"><p className="closed">Do‘kon vaqtincha yopiq. Buyurtmalar tez orada qayta ochiladi.</p></div>}
          {/* The purchase form stays mounted so a trip to the wallet does not lose the selection. */}
          <div hidden={tab !== 'shop'}><Buy catalog={catalog.data} me={me.data} active={tab === 'shop'} onTopUp={topUp} onDone={refresh} onOrders={() => go('orders')} /></div>
          {tab === 'wallet' && <Wallet settings={settings} me={me.data} history={history} needed={needed} onDone={refresh} />}
          {tab === 'orders' && <Orders bot={settings.botUsername} history={history} onShop={() => go('shop')} />}
          {tab === 'account' && <Account settings={settings} me={me.data} />}
        </main>
        <nav className="tabs" aria-label="Bo‘limlar">
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => (id === 'wallet' ? topUp(null) : go(id))}>
              <Icon size={24} weight={tab === id ? 'fill' : 'regular'} />{label}
            </button>
          ))}
        </nav>
      </div>
    </div>
  )
}
