import { useEffect, useRef } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { ShoppingBag } from 'lucide-react'
import CartDialog from './CartDialog.jsx'
import { StoreProvider, useStore } from './StoreContext.jsx'
import { ICON } from './ui.jsx'

const NAV = 'inline-flex min-h-11 items-center rounded-sm px-2 font-medium underline-offset-4 hover:underline sm:px-3'

function Header() {
  const { cart, setCartOpen, hasHelp } = useStore()
  return (
    <header className="sticky top-0 z-30 bg-stone">
      <div className="wrap flex min-h-16 items-center justify-between gap-2">
        <Link to="/" className="inline-flex min-h-11 items-center whitespace-nowrap font-display text-lg font-bold tracking-tight sm:text-2xl">Vessl Decants</Link>
        <nav aria-label="Main" className="-mr-2 flex items-center sm:-mr-3">
          <Link to="/#catalog" className={NAV}>Shop</Link>
          {hasHelp && <Link to="/help" className={NAV}>Help</Link>}
          <button type="button" className={`${NAV} gap-2`} onClick={() => setCartOpen(true)} aria-label={`Cart, ${cart.count} ${cart.count === 1 ? 'item' : 'items'}`}>
            <ShoppingBag {...ICON} />
            <span className="hidden sm:inline">Cart</span>
            <span className="tabular-nums">{cart.count}</span>
          </button>
        </nav>
      </div>
    </header>
  )
}

function Shell() {
  const { pathname, hash, key } = useLocation()
  const main = useRef(null)
  const lastPath = useRef(pathname)

  useEffect(() => {
    const before = history.scrollRestoration
    history.scrollRestoration = 'manual'
    return () => { history.scrollRestoration = before }
  }, [])

  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1))
    if (target) {
      target.scrollIntoView()
      target.focus({ preventScroll: true })
    } else {
      window.scrollTo(0, 0)
      if (lastPath.current !== pathname) main.current.focus({ preventScroll: true })
    }
    lastPath.current = pathname
  }, [pathname, hash, key])

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" onClick={(e) => { e.preventDefault(); main.current.focus() }} className="sr-only z-40 bg-white px-4 py-3 focus:not-sr-only focus:absolute">Skip to content</a>
      <Header />
      <main id="main" ref={main} tabIndex={-1} className="flex-1"><Outlet /></main>
      <Footer />
      <CartDialog />
    </div>
  )
}

function Footer() {
  const { hasHelp } = useStore()
  return (
    <footer className="mt-20 bg-stone">
      <div className="wrap flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-8">
        <p className="font-display text-xl font-bold tracking-tight">Vessl Decants</p>
        <nav aria-label="Footer" className="-ml-2 flex sm:-ml-3">
          <Link to="/#catalog" className={NAV}>Shop</Link>
          {hasHelp && <Link to="/help" className={NAV}>Help</Link>}
        </nav>
      </div>
    </footer>
  )
}

export default function StoreLayout() {
  return <StoreProvider><Shell /></StoreProvider>
}
