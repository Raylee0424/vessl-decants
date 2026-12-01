import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Check, Leaf, Snowflake, Sprout, Sun } from 'lucide-react'
import { BOTTLE_COLORS, BOTTLE_COLOR_LABELS, COLOR_SIZE, MAX_QTY, SIZES } from '../../shared/constants.js'
import { php, sizeLabel } from '../lib/format.js'
import Profile from './Profile.jsx'
import NotFound from './NotFound.jsx'
import { filterUrl } from './filters.jsx'
import { useStore } from './StoreContext.jsx'
import { Bottle, ICON, LoadError, Photo, useTitle } from './ui.jsx'

const SEASON_ICON = { Spring: Sprout, Summer: Sun, Fall: Leaf, Winter: Snowflake }
const TIERS = [
  ['top', 'Top', 'polygon(50% 0, 67% 100%, 33% 100%)', '#C9C3DA'],
  ['heart', 'Heart', 'polygon(33% 0, 67% 0, 83% 100%, 17% 100%)', '#6F82AC'],
  ['base', 'Base', 'polygon(17% 0, 83% 0, 100% 100%, 0 100%)', '#1D3160'],
]

function Notes({ notes }) {
  const tiers = TIERS.filter(([id]) => notes[id]?.length)
  if (!tiers.length && !notes.general.length) return null
  return (
    <section>
      <h2 className="text-2xl">Notes</h2>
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
      {notes.general.length > 0 && <p className="mt-2 text-lg leading-relaxed">{notes.general.join(', ')}</p>}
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
        <span className="whitespace-nowrap">{value} of 5</span>
      </dd>
    </div>
  )
}

function ColorChoice({ color, onPick }) {
  return (
    <fieldset className="settle mt-8">
      <legend className="mb-2 text-lg font-semibold">Bottle color</legend>
      <div className="grid grid-cols-[minmax(0,4fr)_minmax(0,7fr)] gap-2 sm:gap-3">
        <div className="color-stage" aria-hidden="true">
          {BOTTLE_COLORS.map((c) => <Bottle key={c} color={c} data-on={c === color} />)}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          {BOTTLE_COLORS.map((c) => (
            <label key={c} className="choice color-choice">
              <input type="radio" name="color" value={c} checked={c === color} onChange={() => onPick(c)} />
              <Bottle color={c} />
              <span>{BOTTLE_COLOR_LABELS[c]}</span>
            </label>
          ))}
        </div>
      </div>
    </fieldset>
  )
}

function Details({ f }) {
  const { cart, setCartOpen } = useStore()
  const [params] = useSearchParams()
  const sizes = SIZES.filter((s) => f.prices[s] != null)
  const [picked, setPicked] = useState(Number(params.get('size')) || sizes[0])
  const [color, setColor] = useState(BOTTLE_COLORS[0])
  const [message, setMessage] = useState(null)
  const [added, setAdded] = useState(false)
  const timer = useRef(0)
  useTitle(`${f.name} by ${f.brand}`)
  useEffect(() => () => clearTimeout(timer.current), [])

  // A refresh can hide the chosen size.
  const size = sizes.includes(picked) ? picked : sizes[0]
  const price = f.prices[size]
  const canBuy = f.inStock && sizes.length > 0

  const add = () => {
    if (!canBuy) return
    const cap = size === COLOR_SIZE ? color : null
    const ok = cart.add({ id: f.id, size, cap })
    setMessage({ ok, text: ok ? `${sizeLabel(size, cap)} added to cart.` : `Your cart already has ${MAX_QTY} of this one, the most per order.` })
    clearTimeout(timer.current)
    setAdded(ok)
    if (ok) timer.current = setTimeout(() => setAdded(false), 1600)
  }

  const scored = (f.longevity && !f.profile.longevity) || (f.sillage && !f.profile.sillage) || (f.seasons.length > 0 && !f.profile.seasonLevels) || f.family

  return (
    <div className="wrap pt-4 lg:pt-6">
      <Link to={filterUrl()} className="link inline-flex min-h-11 items-center">All decants</Link>
      <div className="mt-2 grid gap-8 md:grid-cols-2 lg:gap-16">
        <Photo fragrance={f} alt={`${f.brand} ${f.name}`} className="aspect-square md:sticky md:top-24 md:self-start lg:aspect-[1/1.02]" />
        <div className="min-w-0 lg:py-6">
          <h1 className="page-title">{f.name}</h1>
          <p className="mt-3 text-lg text-slate">{f.brand}{f.concentration && `, ${f.concentration}`}</p>

          {sizes.length > 0 && (
            <fieldset className="mt-8">
              <legend className="mb-2 text-lg font-semibold">Size</legend>
              <div className="grid grid-cols-3 gap-3">
                {sizes.map((s) => (
                  <label key={s} className="choice px-3 py-3">
                    <input type="radio" name="size" value={s} checked={s === size} onChange={() => { setPicked(s); setMessage(null) }} />
                    <span className="block">{s} ml</span>
                    <span className="block text-lg font-semibold tabular-nums">{php(f.prices[s])}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {size === COLOR_SIZE && <ColorChoice color={color} onPick={(c) => { setColor(c); setMessage(null) }} />}

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            {canBuy && <p className="text-4xl font-semibold tabular-nums">{php(price)}</p>}
            <button type="button" className="btn min-w-48 flex-1" disabled={!canBuy} onClick={add}>
              {!canBuy ? 'Sold out' : added ? <span className="settle inline-flex items-center gap-2"><Check {...ICON} />Added to cart</span> : 'Add to cart'}
            </button>
          </div>
          <div role="status">
            {message && (
              <p className={`settle mt-3 ${message.ok ? '' : 'text-danger'}`}>
                {message.text} <button type="button" className="link min-h-11" onClick={() => setCartOpen(true)}>View cart</button>
              </p>
            )}
          </div>
          <p className="mt-3 text-sm text-slate">Buy two decants of one size, get a third half price. Any mix of fragrances{size === COLOR_SIZE ? ' and bottle colors' : ''}.</p>
          <p className="mt-6 border-t border-line pt-5 leading-relaxed text-slate">You do not pay here. Choose delivery or meetup at checkout, then the seller confirms payment and shipping.</p>
          {f.description && <p className="mt-6 max-w-prose whitespace-pre-line leading-relaxed">{f.description}</p>}
        </div>
      </div>

      <div className="mt-14 gap-x-16 border-t border-line pt-12 md:columns-2 lg:mt-20 [&>*]:mb-11 [&>*]:break-inside-avoid">
        <Notes notes={f.notes} />
        <Profile profile={f.profile} />
        {scored && (
          <dl className="grid gap-6 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
            <Score label="Longevity" value={f.profile.longevity ? null : f.longevity} />
            <Score label="Sillage" value={f.profile.sillage ? null : f.sillage} />
            {f.seasons.length > 0 && !f.profile.seasonLevels && (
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
