import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import { php } from '../lib/format.js'
import { useStore } from './StoreContext.jsx'
import { CartLine, ICON, LoadError, PromoHints, PromoRows } from './ui.jsx'

export default function CartDialog() {
  const { cart, catalog, cartOpen, setCartOpen } = useStore()
  const { reload } = catalog
  const ref = useRef(null)
  const heading = useRef(null)
  const opener = useRef(null)
  const navigate = useNavigate()
  const ready = Boolean(catalog.data)

  useEffect(() => {
    const dialog = ref.current
    if (cartOpen && !dialog.open) {
      opener.current = document.activeElement
      dialog.showModal()
      heading.current.focus()
      reload()
    } else if (!cartOpen && dialog.open) dialog.close()
  }, [cartOpen, reload])

  const go = (to) => {
    opener.current = null
    ref.current.close()
    navigate(to)
  }

  // Removing or disabling the focused control would otherwise drop focus out of the dialog.
  const count = cart.lines.length
  useEffect(() => {
    if (ref.current.open && !ref.current.contains(document.activeElement)) heading.current.focus()
  }, [count, cart.blocked])

  return (
    <dialog
      ref={ref}
      className="cart-dialog"
      aria-labelledby="cart-title"
      onClose={() => { setCartOpen(false); opener.current?.isConnected && opener.current.focus() }}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
    >
      <div className="flex items-center justify-between border-b border-line bg-white px-5 py-4">
        <h2 id="cart-title" ref={heading} tabIndex={-1} className="text-3xl outline-none">Cart</h2>
        <button type="button" className="icon-btn" onClick={() => ref.current.close()} aria-label="Close cart"><X {...ICON} /></button>
      </div>

      {count === 0 ? (
        <div className="px-5 py-8">
          <p>Your cart is empty.</p>
          <button type="button" className="btn mt-5" onClick={() => go('/#catalog')}>Browse decants</button>
        </div>
      ) : !ready ? (
        <div className="px-5">
          {catalog.error ? <LoadError message={catalog.error} onRetry={reload} /> : <p role="status" className="py-8">Loading your cart</p>}
        </div>
      ) : (
        <>
          <ul className="flex-1 divide-y divide-line overflow-y-auto px-5">
            {cart.priced.map((line) => <CartLine key={line.key} line={line} cart={cart} />)}
          </ul>
          <PromoHints offer={cart.offer} className="px-5 pb-4" />
          <div className="border-t border-line bg-white px-5 py-5">
            {catalog.error && (
              <div role="alert" className="mb-4 text-sm text-danger">
                <p>Prices could not be refreshed. {catalog.error}</p>
                <button type="button" className="btn btn-quiet mt-2" onClick={reload}>Refresh prices</button>
              </div>
            )}
            <PromoRows offer={cart.offer} />
            <p className="mt-2 flex items-baseline justify-between gap-4">
              <span>Total before shipping</span>
              <span className="text-2xl font-semibold tabular-nums">{php(cart.total)}</span>
            </p>
            <button type="button" className="btn mt-4 w-full" disabled={cart.blocked} onClick={() => go('/checkout')}>Check out</button>
            {cart.blocked && <p role="alert" className="mt-3 text-sm text-danger">Remove the unavailable items before checking out.</p>}
          </div>
        </>
      )}
    </dialog>
  )
}
