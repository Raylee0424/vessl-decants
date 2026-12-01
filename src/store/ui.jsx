import { useEffect } from 'react'
import { Minus, Plus, Trash2 } from 'lucide-react'
import { MAX_QTY } from '../../shared/constants.js'
import { php, sizeLabel } from '../lib/format.js'

export const ICON = { size: 20, strokeWidth: 1.75, 'aria-hidden': true }

export function useTitle(title) {
  useEffect(() => { document.title = title ? `${title} | Vessl Decants` : 'Vessl Decants' }, [title])
}

export function LoadError({ message, onRetry }) {
  return (
    <div role="alert" className="py-8">
      <p className="max-w-prose">{message}</p>
      <button type="button" className="btn btn-quiet mt-4" onClick={onRetry}>Try again</button>
    </div>
  )
}

export function Photo({ fragrance, className = '', alt = '', lazy = false }) {
  return (
    <div className={`photo ${className}`}>
      {fragrance?.image && <img src={fragrance.image} alt={alt} loading={lazy ? 'lazy' : undefined} />}
    </div>
  )
}

// One matched bottle photo. Every file shares the same frame, scale and baseline.
export function Bottle({ color, alt = '', ...props }) {
  return <img src={`/bottles/${color}.webp`} width="280" height="900" alt={alt} draggable="false" {...props} />
}

// Subtotal and discount rows show only when the offer applies. Callers add the total row.
export function PromoRows({ offer }) {
  if (offer.discount <= 0) return null
  return (
    <>
      <p className="flex items-baseline justify-between gap-4 text-sm">
        <span>Subtotal</span>
        <span className="tabular-nums">{php(offer.subtotal)}</span>
      </p>
      <p className="mt-1 flex items-baseline justify-between gap-4 text-sm">
        <span>Third one half price</span>
        <span className="tabular-nums"><span className="sr-only">Minus </span>-{php(offer.discount)}</span>
      </p>
    </>
  )
}

export function PromoHints({ offer, className = '' }) {
  if (!offer.hints.length) return null
  return <div className={`text-sm text-slate ${className}`}>{offer.hints.map((h) => <p key={h} className="mt-2">{h}</p>)}</div>
}

export function CartLine({ line, cart }) {
  const { key, fragrance: f, size, cap, qty, price, problem } = line
  const name = f ? `${f.brand} ${f.name}` : 'Unlisted fragrance'
  const label = `${name}, ${sizeLabel(size, cap)}`
  return (
    <li className="flex gap-4 py-5">
      <Photo fragrance={f} className="h-24 w-20 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-xl leading-tight">{f ? f.name : 'Unlisted fragrance'}</h3>
            {f && <p className="text-sm text-slate">{f.brand}</p>}
          </div>
          {!problem && <p className="text-lg font-semibold tabular-nums">{php(price * qty)}</p>}
        </div>
        <p className="mt-1 text-sm text-slate">{sizeLabel(size, cap)}</p>
        {problem && <p className="mt-2 text-sm font-semibold text-danger">{problem}. Remove it to continue.</p>}
        <div className="mt-2 flex items-center justify-between">
          {problem ? (
            <button type="button" className="btn btn-quiet" onClick={() => cart.remove(key)} aria-label={`Remove ${label}`}>Remove</button>
          ) : (
            <>
              <div className="flex items-center" role="group" aria-label={`Quantity of ${label}`}>
                <button type="button" className="icon-btn" disabled={qty <= 1} onClick={() => cart.setQty(key, qty - 1)} aria-label={`One less ${label}`}><Minus {...ICON} /></button>
                <span className="w-8 text-center tabular-nums" aria-live="polite">{qty}</span>
                <button type="button" className="icon-btn" disabled={qty >= MAX_QTY} onClick={() => cart.setQty(key, qty + 1)} aria-label={`One more ${label}`}><Plus {...ICON} /></button>
              </div>
              <button type="button" className="icon-btn" onClick={() => cart.remove(key)} aria-label={`Remove ${label}`}><Trash2 {...ICON} /></button>
            </>
          )}
        </div>
      </div>
    </li>
  )
}
