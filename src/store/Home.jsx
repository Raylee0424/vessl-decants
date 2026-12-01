import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { FAMILIES, SEASONS, SIZES } from '../../shared/constants.js'
import { php } from '../lib/format.js'
import { NO_FILTERS, useStore } from './StoreContext.jsx'
import { ICON, LoadError, Photo, useTitle } from './ui.jsx'

function Hero({ showBrowse }) {
  return (
    <section className="overflow-hidden bg-stone">
      <div className="lg:grid lg:min-h-[38rem] lg:grid-cols-2">
        <div className="px-5 pb-6 pt-10 lg:self-center lg:py-16 lg:pl-[max(3rem,calc((100vw-80rem)/2+3rem))] lg:pr-0">
          <h1 className="max-w-[11ch] text-[clamp(3rem,6.4vw,6rem)] font-semibold leading-[.96] tracking-[-.035em]">Wear it before you buy the bottle.</h1>
          <p className="mt-6 max-w-[38ch] text-lg leading-relaxed">Fragrance decants in 2, 5 and 10 ml, in a glass atomizer. You choose the gold or silver cap.</p>
          {showBrowse && <Link to="/#catalog" className="btn mt-8">Browse decants</Link>}
        </div>
        <div className="flex justify-end lg:items-end">
          <img src="/atomizers.png" width="800" height="800" alt="Two square glass atomizers on pumice, one with a gold sprayer and one with a silver cap" className="hero-photo mx-auto aspect-square w-full max-w-[840px] lg:mx-0" />
        </div>
      </div>
    </section>
  )
}

function Tile({ f }) {
  const prices = SIZES.map((s) => f.prices[s]).filter((p) => p != null)
  return (
    <li>
      <Link to={`/fragrance/${f.slug}`} className="group block">
        <Photo fragrance={f} lazy className="aspect-[4/5]" />
        <h3 className="mt-4 text-xl font-semibold leading-tight underline-offset-4 group-hover:underline">{f.name}</h3>
        <p className="mt-0.5 text-slate">{f.brand}{f.concentration && `, ${f.concentration}`}</p>
        <p className="mt-2 font-display text-lg font-semibold tabular-nums">
          {f.inStock ? prices.length > 0 && `${prices.length > 1 ? 'From ' : ''}${php(Math.min(...prices))}` : 'Sold out'}
        </p>
      </Link>
    </li>
  )
}

const GRID = 'mt-10 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-14'

function Catalog() {
  const { catalog, fragrances, filters, setFilters } = useStore()
  const set = (name) => (e) => setFilters({ ...filters, [name]: e.target.value })

  if (!catalog.data) {
    if (catalog.error) return <LoadError message={catalog.error} onRetry={catalog.reload} />
    return (
      <>
        <p role="status" className="sr-only">Loading fragrances</p>
        <div className={GRID} aria-hidden="true">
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

  const words = filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const results = fragrances.filter((f) => {
    if (filters.family && f.family !== filters.family) return false
    if (filters.season && !f.seasons.includes(filters.season)) return false
    const text = [f.brand, f.name, ...f.notes.top, ...f.notes.heart, ...f.notes.base].join(' ').toLowerCase()
    return words.every((w) => text.includes(w))
  })

  return (
    <>
      <form role="search" onSubmit={(e) => e.preventDefault()} className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_14rem_14rem]">
        <div className="sm:col-span-2 lg:col-span-1">
          <label htmlFor="search" className="mb-1.5 block font-medium">Search by name, brand or note</label>
          <div className="relative">
            <Search {...ICON} className="pointer-events-none absolute left-3.5 top-3.5 text-slate" />
            <input id="search" type="search" className="field pl-11!" value={filters.query} onChange={set('query')} />
          </div>
        </div>
        <div>
          <label htmlFor="family" className="mb-1.5 block font-medium">Family</label>
          <select id="family" className="field" value={filters.family} onChange={set('family')}>
            <option value="">All families</option>
            {FAMILIES.map((x) => <option key={x}>{x}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="season" className="mb-1.5 block font-medium">Season</label>
          <select id="season" className="field" value={filters.season} onChange={set('season')}>
            <option value="">All seasons</option>
            {SEASONS.map((x) => <option key={x}>{x}</option>)}
          </select>
        </div>
      </form>
      <p role="status" className="mt-5 text-slate">{results.length} {results.length === 1 ? 'fragrance' : 'fragrances'}</p>
      {results.length > 0 ? (
        <ul className={GRID.replace('mt-10', 'mt-5')}>{results.map((f) => <Tile key={f.id} f={f} />)}</ul>
      ) : (
        <div className="py-10">
          <p className="text-lg">No fragrance matches your search and filters.</p>
          <button type="button" className="btn btn-quiet mt-4" onClick={() => setFilters(NO_FILTERS)}>Clear search and filters</button>
        </div>
      )}
    </>
  )
}

export default function Home() {
  const { catalog, fragrances } = useStore()
  const empty = Boolean(catalog.data) && fragrances.length === 0
  useTitle('')
  return (
    <>
      <Hero showBrowse={!empty} />
      <section id="catalog" tabIndex={-1} aria-labelledby="catalog-title" className="wrap scroll-mt-16 pt-14 outline-none lg:pt-20">
        <h2 id="catalog-title" className="text-4xl font-semibold tracking-tight">{empty ? 'Decants are coming soon' : 'Decants'}</h2>
        <Catalog />
      </section>
    </>
  )
}
