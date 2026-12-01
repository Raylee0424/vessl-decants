import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Coins, FlaskConical, MapPin, MessageCircle, Search, Sparkles } from 'lucide-react'
import { BOTTLE_COLORS, COLOR_SIZE, FAMILIES, SEASONS, SIZES } from '../../shared/constants.js'
import { php } from '../lib/format.js'
import Hero from './Hero.jsx'
import { FILTER_ICON, filterUrl, usedFamilies, usedSeasons } from './filters.jsx'
import { useStore } from './StoreContext.jsx'
import { Bottle, ICON, LoadError, Photo, useTitle } from './ui.jsx'

function Shortcuts() {
  const { catalog, fragrances, setQuery } = useStore()
  if (!catalog.data) {
    if (catalog.error) return null
    return <div className="wrap shortcuts" aria-hidden="true"><ul>{[0, 1, 2, 3].map((n) => <li key={n}><span className="ph" /></li>)}</ul></div>
  }
  if (fragrances.length === 0) return null
  const items = [
    ['All decants', {}, Sparkles],
    ...usedFamilies(fragrances).map((x) => [x, { family: x }, FILTER_ICON[x]]),
    ...usedSeasons(fragrances).map((x) => [x, { season: x }, FILTER_ICON[x]]),
  ]
  return (
    <nav aria-label="Shop by family and season" className="wrap shortcuts">
      <ul>
        {items.map(([label, filter, Icon]) => (
          <li key={label}>
            <Link to={filterUrl(filter)} onClick={() => setQuery('')}>
              <Icon size={24} strokeWidth={1.4} aria-hidden="true" />
              <span>{label.split('/').map((part, i) => (i ? <span key={i}>/<wbr />{part}</span> : part))}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

const priceText = (f) => {
  if (!f.inStock) return 'Sold out'
  const prices = SIZES.map((s) => f.prices[s]).filter((p) => p != null)
  return prices.length ? `${prices.length > 1 ? 'From ' : ''}${php(Math.min(...prices))}` : ''
}
const cueText = (f) => (f.inStock ? 'Choose a size' : 'See details')
const byline = (f) => `${f.brand}${f.concentration && `, ${f.concentration}`}`

function TileLink({ f, size }) {
  return <Link to={`/fragrance/${f.slug}${size ? `?size=${size}` : ''}`} className="tile-link underline-offset-4 hover:underline">{f.name}</Link>
}

function Tile({ f, size, lazy = true }) {
  return (
    <li className="tile">
      <Photo fragrance={f} lazy={lazy} className="aspect-[4/5]" />
      <div className="flex flex-1 flex-col p-3 sm:p-5">
        <h3 className="text-xl leading-tight sm:text-2xl"><TileLink f={f} size={size} /></h3>
        <p className="mt-1 break-words text-sm text-slate sm:text-base">{byline(f)}</p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-4">
          <p className="text-lg font-semibold tabular-nums">{priceText(f)}</p>
          <span aria-hidden="true" className="tile-cue max-sm:w-full max-sm:px-1">{cueText(f)}</span>
        </div>
      </div>
    </li>
  )
}

// A catalog of one or two gets room to speak instead of a lonely card in a four column row.
function WideTile({ f, size }) {
  const notes = [...f.notes.top, ...f.notes.heart, ...f.notes.base, ...f.notes.general].slice(0, 5)
  const sizes = SIZES.filter((s) => f.prices[s] != null)
  return (
    <li className="tile sm:flex-row">
      <Photo fragrance={f} className="tile-fill relative aspect-[4/3] sm:aspect-auto sm:min-h-[30rem] sm:w-[46%] sm:shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col justify-center p-5 sm:p-8 lg:p-14">
        <h3 className="section-title"><TileLink f={f} size={size} /></h3>
        <p className="mt-2 text-lg text-slate">{byline(f)}</p>
        {notes.length > 0 && <p className="mt-5 max-w-[46ch] leading-relaxed">{notes.join(', ')}</p>}
        {f.inStock ? (
          <dl className="mt-7 flex flex-wrap gap-x-10 gap-y-4">
            {sizes.map((s) => <div key={s}><dt className="text-slate">{s} ml</dt><dd className="text-2xl font-semibold tabular-nums">{php(f.prices[s])}</dd></div>)}
          </dl>
        ) : <p className="mt-7 text-xl font-semibold">Sold out</p>}
        <span aria-hidden="true" className="tile-cue mt-8 self-start px-6!">{cueText(f)}</span>
      </div>
    </li>
  )
}

const GRID = 'grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4'
const PAIR = 'grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3'

function Catalog({ fragrances }) {
  const { catalog, query, setQuery } = useStore()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const pick = (name, list) => (list.includes(params.get(name)) ? params.get(name) : '')
  const filters = { family: pick('family', FAMILIES), season: pick('season', SEASONS), size: pick('size', SIZES.map(String)) }
  const set = (next) => navigate(filterUrl({ ...filters, ...next }), { replace: true, state: { stay: true } })

  if (!catalog.data) {
    if (catalog.error) return <LoadError message={catalog.error} onRetry={catalog.reload} />
    return (
      <>
        <p role="status" className="sr-only">Loading fragrances</p>
        <div className={`${GRID} mt-8`} aria-hidden="true">
          {[0, 1, 2, 3].map((n) => (
            <div key={n}>
              <div className="skeleton aspect-[4/5]" />
              <div className="skeleton mt-4 h-6 w-3/4" />
              <div className="skeleton mt-2 h-5 w-1/2" />
            </div>
          ))}
        </div>
      </>
    )
  }

  if (fragrances.length === 0) return <p className="mt-4 text-lg">There is nothing to order yet. Please check back.</p>

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const results = fragrances.filter((f) => {
    if (filters.family && f.family !== filters.family) return false
    if (filters.season && !f.seasons.includes(filters.season)) return false
    if (filters.size && f.prices[filters.size] == null) return false
    const text = [f.brand, f.name, ...f.notes.top, ...f.notes.heart, ...f.notes.base, ...f.notes.general, ...f.profile.accords.map((a) => a.name)].join(' ').toLowerCase()
    return words.every((w) => text.includes(w))
  })

  const select = (name, label, all, options, show = (x) => x) => (
    <div className="last:col-span-2 md:last:col-span-1">
      <label htmlFor={name} className="mb-1.5 block text-sm font-medium">{label}</label>
      <select id={name} className="field" value={filters[name]} onChange={(e) => set({ [name]: e.target.value })}>
        <option value="">{all}</option>
        {options.map((x) => <option key={x} value={x}>{show(x)}</option>)}
      </select>
    </div>
  )

  return (
    <>
      <form role="search" onSubmit={(e) => e.preventDefault()} className="mt-7 grid grid-cols-2 gap-x-3 gap-y-4 md:grid-cols-3 lg:grid-cols-[minmax(0,1fr)_repeat(3,12rem)]">
        <div className="col-span-2 md:col-span-3 lg:col-span-1">
          <label htmlFor="search" className="mb-1.5 block text-sm font-medium">Search by name, brand or note</label>
          <div className="relative">
            <Search {...ICON} className="pointer-events-none absolute left-3.5 top-3.5 text-slate" />
            <input id="search" type="search" className="field scroll-mt-40 pl-11!" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
        {select('family', 'Family', 'All families', FAMILIES)}
        {select('season', 'Season', 'All seasons', SEASONS)}
        {select('size', 'Size', 'All sizes', SIZES, (s) => `${s} ml`)}
      </form>
      <p role="status" className="mt-5 text-slate">{results.length} {results.length === 1 ? 'fragrance' : 'fragrances'}</p>
      {results.length === 0 ? (
        <div className="py-10">
          <p className="text-lg">No fragrance matches your search and filters.</p>
          <button type="button" className="btn btn-quiet mt-4" onClick={() => { setQuery(''); set({ family: '', season: '', size: '' }) }}>Clear search and filters</button>
        </div>
      ) : fragrances.length <= 2 ? (
        <ul className="mt-4 grid gap-5">{results.map((f) => <WideTile key={f.id} f={f} size={filters.size} />)}</ul>
      ) : (
        <ul className={`${fragrances.length === 3 ? PAIR : GRID} mt-4`}>{results.map((f) => <Tile key={f.id} f={f} size={filters.size} />)}</ul>
      )}
    </>
  )
}

function Featured({ list }) {
  return (
    <section aria-labelledby="featured-title" className="wrap pt-16 lg:pt-20">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h2 id="featured-title" className="section-title">Featured</h2>
        <Link to="/#catalog" className="link inline-flex min-h-11 items-center">View all decants</Link>
      </div>
      <ul className={`${list.length === 3 ? PAIR : GRID} mt-6`}>{list.map((f) => <Tile key={f.id} f={f} />)}</ul>
    </section>
  )
}

function Banners({ fragrances }) {
  const { setQuery } = useStore()
  const colors = fragrances.some((f) => f.prices[COLOR_SIZE] != null)
  const seasons = usedSeasons(fragrances)
  if (!colors && !seasons.length) return null
  return (
    <div className={`wrap grid gap-5 pt-16 lg:pt-20 ${colors && seasons.length ? 'md:grid-cols-2' : ''}`}>
      {colors && (
        <section className="banner banner-colors flex flex-col px-6 pt-8 sm:px-9 lg:px-12 lg:pt-12">
          <h2 className="section-title max-w-[11ch]">Four bottle colors at 10 ml</h2>
          <p className="mt-4 max-w-[16ch] text-lg leading-relaxed">Silver, gold, black or midnight fade.</p>
          <Link to={filterUrl({ size: COLOR_SIZE })} onClick={() => setQuery('')} className="btn mt-7 self-start">Shop 10 ml</Link>
          <div className="banner-row" aria-hidden="true">{BOTTLE_COLORS.map((c) => <Bottle key={c} color={c} loading="lazy" />)}</div>
        </section>
      )}
      {seasons.length > 0 && (
        <section className="banner banner-seasons on-dark flex flex-col p-6 sm:p-9 lg:p-12">
          <h2 className="section-title">Shop by season</h2>
          <p className="mt-4 max-w-[30ch] text-lg leading-relaxed text-haze">Start with the weather you will wear it in.</p>
          <ul className="mt-auto pt-8">
            {seasons.map((s) => {
              const Icon = FILTER_ICON[s]
              return <li key={s}><Link to={filterUrl({ season: s })} onClick={() => setQuery('')} className="season-link">{s}<Icon size={22} strokeWidth={1.4} aria-hidden="true" /></Link></li>
            })}
          </ul>
        </section>
      )}
    </div>
  )
}

const FACTS = [
  [FlaskConical, 'Choose a size', 'Decants come in 2, 5 and 10 ml. The 10 ml bottle comes in four colors.'],
  [MapPin, 'Delivery or meetup', 'Pick one when you check out.'],
  [Coins, 'No payment on this site', 'Checking out sends an order request.'],
  [MessageCircle, 'The seller confirms', 'They contact you about payment and shipping.'],
]

function Ordering() {
  return (
    <section id="ordering" tabIndex={-1} aria-labelledby="ordering-title" className="wrap scroll-mt-20 pt-16 outline-none lg:pt-20">
      <h2 id="ordering-title" className="section-title">How to order</h2>
      <ul className="mt-7 grid gap-x-8 gap-y-7 border-t border-line pt-8 sm:grid-cols-2 lg:grid-cols-4">
        {FACTS.map(([Icon, title, text]) => (
          <li key={title} className="flex gap-4">
            <Icon size={28} strokeWidth={1.3} aria-hidden="true" className="shrink-0 text-leaf" />
            <div>
              <p className="font-semibold">{title}</p>
              <p className="mt-1 leading-snug text-slate">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function Home() {
  const { catalog, fragrances } = useStore()
  const empty = Boolean(catalog.data) && fragrances.length === 0
  const featured = fragrances.filter((f) => f.featured).slice(0, 4)
  // A featured row only helps when it says something the catalog below does not.
  const showFeatured = featured.length >= 2 && fragrances.length > featured.length + 1
  useTitle('')

  const banners = <Banners fragrances={fragrances} />
  return (
    <>
      <Hero showBrowse={!empty} />
      <Shortcuts />
      {showFeatured && <><Featured list={featured} />{banners}</>}
      <section id="catalog" tabIndex={-1} aria-labelledby="catalog-title" className="wrap scroll-mt-16 pt-16 outline-none lg:pt-20">
        <h2 id="catalog-title" className="section-title">{empty ? 'Decants are coming soon' : showFeatured ? 'All decants' : 'Decants'}</h2>
        <Catalog fragrances={fragrances} />
      </section>
      {!showFeatured && banners}
      <Ordering />
    </>
  )
}
