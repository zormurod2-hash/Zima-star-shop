import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CheckIcon, CopyIcon, WarningCircleIcon, XIcon } from '@phosphor-icons/react'
import type { OrderStatus, TopupStatus } from '../../shared/types'

export const Star = ({ size = 20 }: { size?: number }) => (
  <svg className="star" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <polygon points="23.00,12.00 19.78,15.22 19.78,19.78 15.22,19.78 12.00,23.00 8.78,19.78 4.22,19.78 4.22,15.22 1.00,12.00 4.22,8.78 4.22,4.22 8.78,4.22 12.00,1.00 15.22,4.22 19.78,4.22 19.78,8.78" />
  </svg>
)

export const ErrorNote = ({ children }: { children: ReactNode }) =>
  children ? <p className="error-note" role="alert"><WarningCircleIcon size={18} weight="fill" />{children}</p> : null

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="field"><span className="field-label">{label}</span>{children}{hint && <span className="field-hint">{hint}</span>}</label>
}

/** Whole-number input that groups thousands while typing. */
export function NumberInput({ value, onChange, suffix, ...rest }: {
  value: number | null; onChange: (n: number | null) => void; suffix?: string; id?: string; placeholder?: string; 'aria-label'?: string
}) {
  return (
    <span className="number-input">
      <input
        {...rest} inputMode="numeric" autoComplete="off"
        value={value === null ? '' : String(value).replace(/\B(?=(\d{3})+$)/g, ' ')}
        onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 10); onChange(d ? Number(d) : null) }}
      />
      {suffix && <span>{suffix}</span>}
    </span>
  )
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="switch-row">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="dialog" aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close() }}>
      <div className="dialog-body">
        <header><h2>{title}</h2><button type="button" className="icon-btn" aria-label="Yopish" onClick={() => ref.current?.close()}><XIcon size={20} /></button></header>
        {children}
      </div>
    </dialog>
  )
}

export function CopyButton({ text, label = 'Nusxalash' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  return (
    <button type="button" className="btn small" onClick={async () => {
      try { await navigator.clipboard.writeText(text) } catch { return }
      setDone(true)
      setTimeout(() => setDone(false), 1600)
    }}>
      {done ? <CheckIcon size={16} weight="bold" /> : <CopyIcon size={16} />}{done ? 'Nusxalandi' : label}
    </button>
  )
}

const LABELS: Record<OrderStatus | TopupStatus, [string, string]> = {
  pending: ['Kutilmoqda', 'wait'], processing: ['Tekshirish kerak', 'wait'], completed: ['Yetkazildi', 'good'],
  cancelled: ['Bekor qilindi', 'bad'], approved: ['Tasdiqlandi', 'good'], rejected: ['Rad etildi', 'bad'],
}
export const Status = ({ value, customer }: { value: OrderStatus | TopupStatus; customer?: boolean }) =>
  <span className={`status ${LABELS[value][1]}`}>{customer && value === 'processing' ? 'Yuborilmoqda' : LABELS[value][0]}</span>

const MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek']
/** 29-dek, 21:15 in Tashkent time. Browsers rarely ship Uzbek month names, so they are spelled out here. */
export function when(iso: string) {
  const d = new Date(+new Date(iso) + 5 * 3_600_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`
}
export const dayLabel = (day: string) => `${Number(day.slice(8))}-${MONTHS[Number(day.slice(5, 7)) - 1]}`

export const Rows = ({ n = 4 }: { n?: number }) => <div className="skeleton-rows" aria-label="Yuklanmoqda">{Array.from({ length: n }, (_, i) => <span key={i} />)}</div>
