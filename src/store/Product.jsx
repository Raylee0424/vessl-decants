import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { Leaf, Snowflake, Sprout, Sun } from 'lucide-react'
import { CAPS, MAX_QTY, SIZES } from '../../shared/constants.js'
import { php } from '../lib/format.js'
import NotFound from './NotFound.jsx'
import { useStore } from './StoreContext.jsx'
import { ICON, LoadError, Photo, useTitle } from './ui.jsx'

const SEASON_ICON = { Spring: Sprout, Summer: Sun, Fall: Leaf, Winter: Snowflake }
const CAP_NAME = { gold: 'Gold', silver: 'Silver' }
const CAP_COLOR = { gold: '#CFA052', silver: '#C3C8CE' }
const TIERS = [
  ['top', 'Top', 'polygon(50% 0, 67% 100%, 33% 100%)', '#B9BEC5'],
  ['heart', 'Heart', 'polygon(33% 0, 67% 0, 83% 100%, 17% 100%)', '#8A939B'],
  ['base', 'Base', 'polygon(17% 0, 83% 0, 100% 100%, 0 100%)', '#59636C'],
]

function Notes({ notes }) {
  const tiers = TIERS.filter(([id]) => notes[id]?.length)
  if (!tiers.length) return null
  return (
    <section>
      <h2 className="text-2xl font-semibold">Notes</h2>
      <dl className="mt-4 grid gap-1">
        {tiers.map(([id, label, clip, color]) => (
          <div key={id} className="grid grid-cols-[72px_1fr] gap-5">
            <div aria-hidden="true" className="min-h-16" style={{ clipPath: clip, background: color }} />
            <div className="self-center py-2">
              <dt className="font-semibold">{label}</dt>
              <dd>{notes[id].join(', ')}</dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Score({ label, value }) {
  if (!value) return null
  return (
    <div>
      <dt className="font-semibold">{label}</dt>
      <dd className="mt-1 flex items-center gap-3">
        <span className="flex gap-1" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => <span key={n} className={`h-2 w-6 ${n <= value ? 'bg-ink' : 'bg-line'}`} />)}
        </span>
        <span>{value} of 5</span>
      </dd>
    </div>
  )
}

function Details({ f }) {
  const { cart, setCartOpen } = useStore()
  const sizes = SIZES.filter((s) => f.prices[s] != null)
  const [picked, setPicked] = useState(sizes[0])
  const [cap, setCap] = useState('gold')
  const [message, setMessage] = useState(null)
  useTitle(`${f.name} by ${f.brand}`)

  // A refresh can hide the chosen size.
  const size = sizes.includes(picked) ? picked : sizes[0]
  const price = f.prices[size]
  const canBuy = f.inStock && sizes.length > 0

  const add = () => {
    if (!canBuy) return
    const ok = cart.add({ id: f.id, size, cap })
    setMessage({ ok, text: ok ? `${size} ml with a ${cap} cap added to cart.` : `Your cart already has ${MAX_QTY} of this one, the most per order.` })
  }

  return (
    <div className="wrap pt-6 lg:pt-12">
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-16">
        <Photo fragrance={f} alt={`${f.brand} ${f.name}`} className="aspect-square lg:sticky lg:top-24 lg:self-start" />
        <div className="min-w-0">
          <h1 className="text-5xl font-semibold leading-none tracking-tight lg:text-6xl">{f.name}</h1>
          <p className="mt-3 text-lg text-slate">{f.brand}{f.concentration && `, ${f.concentration}`}</p>

          {sizes.length > 0 && (
            <fieldset className="mt-8">
              <legend className="mb-2 text-lg font-semibold">Size</legend>
              <div className="grid grid-cols-3 gap-3">
                {sizes.map((s) => (
                  <label key={s} className="choice px-3 py-3">
                    <input type="radio" name="size" value={s} checked={s === size} onChange={() => { setPicked(s); setMessage(null) }} />
                    <span className="block">{s} ml</span>
                    <span className="block font-display text-lg font-semibold tabular-nums">{php(f.prices[s])}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <fieldset className="mt-8">
            <legend className="mb-2 text-lg font-semibold">Cap</legend>
            <div className="grid grid-cols-[100px_minmax(0,14rem)] items-center gap-4 sm:gap-6">
              <div className="cap-photo" data-cap={cap}>
                <img src="/atomizers.png" width="800" height="800" alt={`Glass atomizer with ${cap} cap`} />
              </div>
              <div className="grid gap-3">
                {CAPS.map((c) => (
                  <label key={c} className="choice flex min-h-14 items-center gap-3 px-3 py-2">
                    <input type="radio" name="cap" value={c} checked={c === cap} onChange={() => { setCap(c); setMessage(null) }} />
                    <span aria-hidden="true" className="h-8 w-4 shrink-0 rounded-[1px] border border-slate" style={{ background: CAP_COLOR[c] }} />
                    <span className="font-medium">{CAP_NAME[c]}</span>
                  </label>
                ))}
              </div>
            </div>
          </fieldset>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            {canBuy && <p className="font-display text-4xl font-semibold tabular-nums">{php(price)}</p>}
            <button type="button" className="btn min-w-48 flex-1" disabled={!canBuy} onClick={add}>{canBuy ? 'Add to cart' : 'Sold out'}</button>
          </div>
          <div role="status">
            {message && (
              <p className={`mt-3 ${message.ok ? '' : 'text-danger'}`}>
                {message.text} <button type="button" className="link min-h-11" onClick={() => setCartOpen(true)}>View cart</button>
              </p>
            )}
          </div>

          <div className="mt-12 grid gap-10">
            {f.description && <p className="max-w-prose whitespace-pre-line leading-relaxed">{f.description}</p>}
            <Notes notes={f.notes} />
            {(f.longevity || f.sillage || f.seasons.length > 0 || f.family) && (
              <dl className="grid gap-6 sm:grid-cols-2">
                <Score label="Longevity" value={f.longevity} />
                <Score label="Sillage" value={f.sillage} />
                {f.seasons.length > 0 && (
                  <div>
                    <dt className="font-semibold">Seasons</dt>
                    <dd className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
                      {seasonsInOrder(f.seasons).map(([s, Icon]) => <span key={s} className="inline-flex items-center gap-2"><Icon {...ICON} />{s}</span>)}
                    </dd>
                  </div>
                )}
                {f.family && <div><dt className="font-semibold">Family</dt><dd className="mt-1">{f.family}</dd></div>}
              </dl>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

const seasonsInOrder = (seasons) => Object.entries(SEASON_ICON).filter(([s]) => seasons.includes(s))

export default function Product() {
  const { slug } = useParams()
  const { catalog, fragrances } = useStore()
  const f = fragrances.find((x) => x.slug === slug)
  if (f) return <Details key={f.id} f={f} />
  if (catalog.data) return <NotFound title="Fragrance not found" text="It may have been renamed or removed from the store." />
  return <Waiting catalog={catalog} />
}

function Waiting({ catalog }) {
  useTitle('Fragrance')
  return (
    <div className="wrap pt-8">
      {catalog.error ? <LoadError message={catalog.error} onRetry={catalog.reload} /> : (
        <div role="status">
          <span className="sr-only">Loading fragrance</span>
          <div className="grid gap-8 lg:grid-cols-2 lg:gap-16" aria-hidden="true">
            <div className="skeleton aspect-square" />
            <div><div className="skeleton h-14 w-3/4" /><div className="skeleton mt-4 h-6 w-1/3" /></div>
          </div>
        </div>
      )}
    </div>
  )
}
