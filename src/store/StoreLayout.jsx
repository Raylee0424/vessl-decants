import { useEffect, useRef } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { Search, ShoppingBag } from 'lucide-react'
import CartDialog from './CartDialog.jsx'
import { filterUrl, usedFamilies, usedSeasons } from './filters.jsx'
import { CONTACT } from './Help.jsx'
import { StoreProvider, useStore } from './StoreContext.jsx'
import { ICON } from './ui.jsx'

const NAV = 'inline-flex min-h-11 items-center px-2 font-medium underline-offset-8 hover:underline'

const Wordmark = () => <Link to="/" className="wordmark" aria-label="Vessl Decants, home"><b>Vessl</b><span>Decants</span></Link>

function Announcement() {
  const { hasHelp } = useStore()
  return (
    <div className="on-dark bg-ink text-sm text-champagne">
      <div className="wrap flex min-h-11 items-center justify-between gap-4">
        <p>Order by request. No payment on this site. Buy two decants of one size, get a third half price.</p>
        {hasHelp && <Link to="/help" className="inline-flex min-h-11 items-center px-2 -mr-2 underline-offset-4 hover:underline">Help</Link>}
      </div>
    </div>
  )
}

function Header() {
  const { cart, fragrances, setCartOpen, setQuery } = useStore()
  const all = () => setQuery('')
  return (
    <header className="sticky top-0 z-30 border-b border-stone bg-white">
      <div className="wrap flex min-h-16 items-center justify-between gap-2 lg:min-h-20">
        <Wordmark />
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex xl:gap-4">
          <Link to={filterUrl()} onClick={all} className={NAV}>Shop all</Link>
          {usedFamilies(fragrances).map((x) => <Link key={x} to={filterUrl({ family: x })} onClick={all} className={NAV}>{x}</Link>)}
          <Link to="/#ordering" className={NAV}>How to order</Link>
        </nav>
        <div className="-mr-2 flex items-center">
          <Link to={filterUrl()} onClick={all} className={`${NAV} lg:hidden`}>Shop</Link>
          {fragrances.length > 0 && <Link to="/#search" className="icon-btn" aria-label="Search decants"><Search {...ICON} /></Link>}
          <button type="button" className="icon-btn relative" onClick={() => setCartOpen(true)} aria-label={`Cart, ${cart.count} ${cart.count === 1 ? 'item' : 'items'}`}>
            <ShoppingBag {...ICON} />
            {cart.count > 0 && <span key={cart.count} className="pop absolute right-0 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1 text-xs font-semibold tabular-nums text-white">{cart.count}</span>}
          </button>
        </div>
      </div>
    </header>
  )
}

function Shell() {
  const { pathname, hash, key, state } = useLocation()
  const { catalog } = useStore()
  const ready = Boolean(catalog.data)
  const main = useRef(null)
  const lastPath = useRef(pathname)
  const pending = useRef('')

  useEffect(() => {
    const before = history.scrollRestoration
    history.scrollRestoration = 'manual'
    return () => { history.scrollRestoration = before }
  }, [])

  useEffect(() => {
    // Changing a filter updates the address in place and must not move the page or the focus.
    const stay = state?.stay && lastPath.current === pathname && document.activeElement !== document.body
    if (stay) return
    const target = hash && document.getElementById(hash.slice(1))
    pending.current = ready ? '' : hash
    if (target) {
      target.scrollIntoView()
      target.focus({ preventScroll: true })
    } else {
      window.scrollTo(0, 0)
      if (lastPath.current !== pathname) main.current.focus({ preventScroll: true })
    }
    lastPath.current = pathname
  }, [pathname, hash, key])

  // The catalog can arrive after the jump and push its section down, so land on it once more.
  useEffect(() => {
    const id = pending.current.slice(1)
    if (!ready || !id) return
    pending.current = ''
    const target = document.getElementById(id)
    const active = document.activeElement
    if (!target || (active !== target && active !== document.body && active !== main.current)) return
    target.scrollIntoView()
    target.focus({ preventScroll: true })
  }, [ready])

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" onClick={(e) => { e.preventDefault(); main.current.focus() }} className="sr-only z-40 bg-white px-4 py-3 focus:not-sr-only focus:absolute">Skip to content</a>
      <Announcement />
      <Header />
      <main id="main" ref={main} tabIndex={-1} className="flex-1"><Outlet /></main>
      <Footer />
      <CartDialog />
    </div>
  )
}

function Column({ title, children }) {
  return <div><h2>{title}</h2><ul className="mt-2">{children}</ul></div>
}

function Footer() {
  const { contact, fragrances, hasHelp, setQuery } = useStore()
  const seasons = usedSeasons(fragrances)
  const contacts = CONTACT.map(([id, label, href]) => [id, label, contact[id], contact[id] && href(contact[id])]).filter(([, , , url]) => url)
  const shop = (label, filter) => <li key={label}><Link to={filterUrl(filter)} onClick={() => setQuery('')}>{label}</Link></li>
  return (
    <footer className="footer on-dark mt-20 lg:mt-28">
      <div className="wrap grid gap-x-10 gap-y-10 py-14 sm:grid-cols-2 lg:flex lg:justify-between lg:py-20">
        <div className="sm:col-span-2 lg:max-w-[24rem]">
          <div className="text-white"><Wordmark /></div>
          <p className="mt-4 max-w-[34ch] text-lg leading-relaxed">Fragrance decants in 2, 5 and 10 ml, by order request.</p>
        </div>
        <Column title="Shop">
          {shop('All decants', {})}
          {usedFamilies(fragrances).map((x) => shop(x, { family: x }))}
        </Column>
        {seasons.length > 0 && <Column title="Seasons">{seasons.map((x) => shop(x, { season: x }))}</Column>}
        <Column title="Ordering">
          <li><Link to="/#ordering">How to order</Link></li>
          {hasHelp && <li><Link to="/help">Help</Link></li>}
        </Column>
        {contacts.length > 0 && (
          <Column title="Contact">
            {contacts.map(([id, label, , url]) => <li key={id}><a href={url} rel="noreferrer">{label}</a></li>)}
          </Column>
        )}
      </div>
      <div className="border-t border-white/15"><p className="wrap py-5 text-sm">Payment and shipping are confirmed by the seller after you send an order request.</p></div>
    </footer>
  )
}

export default function StoreLayout() {
  return <StoreProvider><Shell /></StoreProvider>
}
