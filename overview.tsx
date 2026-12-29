import { useState } from 'react'
import { num, som } from '../../shared/format'
import type { Dashboard } from '../../shared/types'
import { dayLabel, ErrorNote, Rows } from '../ui/kit'

const SERVICE = { stars: 'Stars', premium: 'Premium', gift: 'Sovg‘alar' }

/** Round axis top: 1, 2 or 5 times a power of ten. */
function niceMax(n: number) {
  if (n <= 0) return 0
  const p = 10 ** Math.floor(Math.log10(n))
  return [1, 2, 5, 10].map((k) => k * p).find((v) => v >= n)!
}
const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)} mln` : n >= 1000 ? `${+(n / 1000).toFixed(1)} ming` : String(n))

export function Overview({ data, error }: { data?: Dashboard; error?: string }) {
  if (!data) return error ? <ErrorNote>{error}</ErrorNote> : <Rows n={5} />
  const total = data.month.revenue
  return (
    <div className="page">
      <h1>Umumiy</h1>
      {(data.pendingOrders > 0 || data.pendingTopups > 0) && (
        <div className="todo">
          {data.pendingTopups > 0 && <a href="#tolovlar"><b>{num(data.pendingTopups)}</b> ta to‘lov tasdiq kutmoqda</a>}
          {data.pendingOrders > 0 && <a href="#buyurtmalar"><b>{num(data.pendingOrders)}</b> ta buyurtma bajarilishi kerak</a>}
        </div>
      )}
      <dl className="stats">
        <div className="lead"><dt>Bugungi savdo</dt><dd>{som(data.today.revenue)}</dd><small>{num(data.today.orders)} ta buyurtma</small></div>
        <div><dt>30 kunlik savdo</dt><dd>{som(total)}</dd><small>{num(data.month.orders)} ta buyurtma</small></div>
        <div><dt>Mijozlar</dt><dd>{num(data.users)}</dd><small>bugun +{num(data.today.users)}</small></div>
        <div><dt>Mijozlar hisobida</dt><dd>{som(data.balances)}</dd><small>sarflanmagan pul</small></div>
      </dl>
      <Revenue days={data.days} />
      <section className="panel">
        <h2>Xizmatlar, 30 kun</h2>
        {data.services.length === 0 ? <p className="muted">Hali savdo yo‘q.</p> : (
          <table><thead><tr><th>Xizmat</th><th>Buyurtma</th><th>Savdo</th><th>Ulush</th></tr></thead>
            <tbody>{[...data.services].sort((a, b) => b.revenue - a.revenue).map((s) => (
              <tr key={s.type}><td>{SERVICE[s.type]}</td><td>{num(s.orders)}</td><td>{som(s.revenue)}</td><td>{total ? Math.round(s.revenue / total * 100) : 0}%</td></tr>
            ))}</tbody></table>
        )}
      </section>
    </div>
  )
}

function Revenue({ days }: { days: Dashboard['days'] }) {
  const [on, setOn] = useState<number | null>(null)
  const max = niceMax(Math.max(...days.map((d) => d.revenue)))
  const shown = on === null ? null : days[on]
  return (
    <section className="panel">
      <div className="between chart-head">
        <h2>Savdo, 14 kun</h2>
        <span className="muted" aria-live="polite">{shown && <>{dayLabel(shown.day)}: <b>{som(shown.revenue)}</b>, {num(shown.orders)} ta</>}</span>
      </div>
      {max === 0 ? <p className="muted">Birinchi savdodan so‘ng diagramma shu yerda chiqadi.</p> : (
        <div className="chart" onMouseLeave={() => setOn(null)}>
          {[1, .5, 0].map((k) => <span key={k} className="grid" style={{ bottom: `calc(24px + (100% - 24px) * ${k} * .92)` }}><i>{short(max * k)}</i></span>)}
          <div className="bars">
            {days.map((d, i) => (
              <button key={d.day} type="button" aria-label={`${dayLabel(d.day)}: ${som(d.revenue)}, ${d.orders} ta buyurtma`} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} onClick={() => setOn(i)}>
                <span className="track"><span className="bar" style={{ height: `${d.revenue / max * 92}%` }} /></span>
                <small className={i % 2 ? '' : 'alt'}>{dayLabel(d.day)}</small>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
