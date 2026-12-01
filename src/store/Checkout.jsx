import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { api } from '../lib/api.js'
import { php } from '../lib/format.js'
import { cartPromo, newKey } from './cart.js'
import { useStore } from './StoreContext.jsx'
import { CartLine, ICON, LoadError, PromoHints, PromoRows, useTitle } from './ui.jsx'

const EMPTY = { name: '', mobile: '', email: '', method: 'delivery', address: '', meetupPlace: '', note: '' }
const FIELDS = ['name', 'mobile', 'email', 'method', 'address', 'meetupPlace', 'note']

// Kept outside the component so leaving and returning to checkout cannot turn a retry into a second order.
// The key and a digest of the order, never the details themselves, survive a reload in this tab.
const SAVED = 'vessl-order-attempt'
const attempt = { key: null, digest: null, order: null }
try {
  const saved = JSON.parse(sessionStorage.getItem(SAVED))
  if (typeof saved?.key === 'string' && typeof saved?.digest === 'string') Object.assign(attempt, saved)
} catch { /* storage is blocked or holds something unreadable */ }

async function digestOf(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}

function setAttempt(key, digest) {
  Object.assign(attempt, { key, digest })
  try {
    if (key) sessionStorage.setItem(SAVED, JSON.stringify({ key, digest }))
    else sessionStorage.removeItem(SAVED)
  } catch { /* the in-memory copy still covers this visit */ }
}

function check(form) {
  const errors = {}
  if (!form.name.trim()) errors.name = 'Enter your name.'
  if (!form.mobile.trim()) errors.mobile = 'Enter a mobile number the seller can reach.'
  if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = 'Enter a full email address, or leave this blank.'
  if (form.method === 'delivery' && !form.address.trim()) errors.address = 'Enter the delivery address.'
  if (form.method === 'meetup' && !form.meetupPlace.trim()) errors.meetupPlace = 'Enter where you would like to meet.'
  return errors
}

function Field({ id, label, error, hint, as: Tag = 'input', ...props }) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">{label}</label>
      {hint && <p id={`${id}-hint`} className="mb-1.5 text-sm text-slate">{hint}</p>}
      <Tag id={id} name={id} className="field" aria-invalid={Boolean(error)} aria-describedby={describedBy} {...props} />
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-danger">{error}</p>}
    </div>
  )
}

function Done({ order }) {
  const heading = useRef(null)
  useTitle('Order request sent')
  useEffect(() => { attempt.order = null; window.scrollTo(0, 0); heading.current.focus({ preventScroll: true }) }, [])
  return (
    <div className="wrap py-16 lg:py-24">
      <h1 ref={heading} tabIndex={-1} className="page-title">Order request sent</h1>
      <dl className="mt-8 grid max-w-md gap-4">
        <div><dt className="text-slate">Reference</dt><dd className="font-display text-3xl">{order.reference}</dd></div>
        {order.discount > 0 && (
          <>
            <div><dt className="text-slate">Subtotal</dt><dd className="text-xl tabular-nums">{php(order.subtotal)}</dd></div>
            <div><dt className="text-slate">Third one half price</dt><dd className="text-xl tabular-nums"><span className="sr-only">Minus </span>-{php(order.discount)}</dd></div>
          </>
        )}
        <div><dt className="text-slate">Total before shipping</dt><dd className="text-3xl font-semibold tabular-nums">{php(order.total)}</dd></div>
      </dl>
      <p className="mt-8 max-w-prose text-lg">The seller will contact you to confirm payment and shipping. Keep your reference until then.</p>
      <Link to="/#catalog" className="btn mt-8">Browse decants</Link>
    </div>
  )
}

export default function Checkout() {
  const [order, setOrder] = useState(attempt.order)
  return order ? <Done order={order} /> : <OrderForm onDone={setOrder} />
}

function OrderForm({ onDone }) {
  const { cart, catalog } = useStore()
  const { reload } = catalog
  const navigate = useNavigate()
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState('')
  const [rejected, setRejected] = useState([])
  const [sending, setSending] = useState(false)
  const busy = useRef(false)
  const formRef = useRef(null)
  const alertRef = useRef(null)
  const alive = useRef(true)
  useTitle('Check out')

  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { reload() }, [reload])
  useEffect(() => { if (failure) alertRef.current?.focus() }, [failure])

  const lines = cart.priced.map((l) =>
    !l.problem && rejected.includes(`${l.id}-${l.size}`) ? { ...l, problem: 'No longer available' } : l
  )
  const blocked = lines.some((l) => l.problem)
  const offer = cartPromo(lines, catalog.data?.fragrances || [])
  const stale = Boolean(catalog.error) || catalog.loading

  const set = (e) => {
    const { name, value } = e.target
    setForm((f) => ({ ...f, [name]: value }))
    setErrors(({ [name]: _, ...rest }) => rest)
  }

  const showErrors = (found) => {
    setErrors(found)
    const first = FIELDS.find((id) => found[id])
    // Wait for the fields to render their errors before moving focus.
    setTimeout(() => formRef.current?.elements.namedItem(first)?.focus?.(), 0)
  }

  const submit = async (e) => {
    e.preventDefault()
    if (busy.current || blocked || stale) return
    setFailure('')
    const found = check(form)
    if (Object.keys(found).length) return showErrors(found)
    setErrors({})

    const payload = {
      name: form.name.trim(),
      mobile: form.mobile.trim(),
      ...(form.email.trim() && { email: form.email.trim() }),
      method: form.method,
      ...(form.method === 'delivery' ? { address: form.address.trim() } : { meetupPlace: form.meetupPlace.trim() }),
      ...(form.note.trim() && { note: form.note.trim() }),
      items: lines.map((l) => ({ fragranceId: l.id, size: l.size, cap: l.cap, qty: l.qty })),
    }
    const text = JSON.stringify(payload)

    busy.current = true
    setSending(true)
    try {
      // Web Crypto hashing needs HTTPS or localhost; elsewhere the text is kept in memory only.
      const digest = crypto.subtle ? await digestOf(text) : null
      const id = digest ?? text
      if (attempt.digest !== id) {
        if (digest) setAttempt(newKey(), digest)
        else Object.assign(attempt, { key: newKey(), digest: text })
      }
      const result = await api('/orders', { method: 'POST', body: { key: attempt.key, ...payload } })
      setAttempt(null, null)
      cart.clear()
      // If the customer left while it was sending, bring them back so the reference is not lost.
      attempt.order = result
      if (alive.current) onDone(result)
      else navigate('/checkout')
      return
    } catch (err) {
      const unavailable = err.data?.unavailable
      if (err.status === 409 && !unavailable) setAttempt(null, null)
      if (unavailable) {
        const refreshed = await reload()
        if (!alive.current) return
        setRejected(refreshed ? [] : unavailable.map((u) => `${u.fragranceId}-${u.size}`))
      }
      const known = Object.fromEntries(Object.entries(err.fields || {}).filter(([id]) => FIELDS.includes(id) && id !== 'method'))
      if (Object.keys(known).length) showErrors(known)
      else setFailure(err.fields?.items || err.message)
    } finally {
      busy.current = false
      if (alive.current) setSending(false)
    }
  }

  return (
    <div className="wrap py-12 lg:py-16">
      <h1 className="page-title">Check out</h1>
      {cart.lines.length === 0 ? (
        <>
          <p className="mt-6 text-lg">Your cart is empty.</p>
          <Link to="/#catalog" className="btn mt-6">Browse decants</Link>
        </>
      ) : !catalog.data ? (
        catalog.error ? <LoadError message={catalog.error} onRetry={reload} /> : <p role="status" className="mt-6">Loading your order</p>
      ) : (
        <div className="mt-8 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-20">
          <form ref={formRef} onSubmit={submit} noValidate className="order-2 lg:order-1">
            <p className="max-w-prose text-lg">This sends an order request. You do not pay here. The seller will contact you to confirm payment and shipping.</p>
            <div className="mt-8 grid max-w-xl gap-6">
              <Field id="name" label="Name" autoComplete="name" required value={form.name} onChange={set} error={errors.name} maxLength={100} />
              <Field id="mobile" label="Mobile number" type="tel" autoComplete="tel" required value={form.mobile} onChange={set} error={errors.mobile} />
              <Field id="email" label="Email (optional)" type="email" autoComplete="email" value={form.email} onChange={set} error={errors.email} />
              <fieldset>
                <legend className="mb-1.5 font-medium">How you will get it</legend>
                <div className="grid grid-cols-2 gap-3">
                  {[['delivery', 'Delivery'], ['meetup', 'Meetup']].map(([value, label]) => (
                    <label key={value} className="choice flex min-h-12 items-center px-4 font-medium">
                      <input type="radio" name="method" value={value} checked={form.method === value} onChange={set} />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              {form.method === 'delivery'
                ? <Field key="address" id="address" label="Delivery address" hint="Include the barangay, city, province and postal code." as="textarea" rows={3} autoComplete="street-address" required value={form.address} onChange={set} error={errors.address} />
                : <Field key="meetup" id="meetupPlace" label="Preferred meetup place" required value={form.meetupPlace} onChange={set} error={errors.meetupPlace} />}
              <Field id="note" label="Note to the seller (optional)" as="textarea" rows={3} value={form.note} onChange={set} error={errors.note} />

              <div>
                {failure && <p ref={alertRef} tabIndex={-1} role="alert" className="mb-4 font-medium text-danger">{failure}</p>}
                {blocked && <p role="alert" className="mb-4 font-medium text-danger">Remove the unavailable items before sending your order.</p>}
                {catalog.error && (
                  <div role="alert" className="mb-4 text-danger">
                    <p>Prices could not be refreshed. {catalog.error}</p>
                    <button type="button" className="btn btn-quiet mt-2" onClick={reload}>Refresh prices</button>
                  </div>
                )}
                <button type="submit" className="btn w-full" disabled={sending || blocked || stale}>
                  {sending ? <><Loader2 {...ICON} className="spin" />Sending order request</> : 'Send order request'}
                </button>
              </div>
            </div>
          </form>

          <section aria-labelledby="summary" className="order-1 self-start bg-white p-5 sm:p-7 lg:sticky lg:top-24 lg:order-2">
            <h2 id="summary" className="text-2xl">Your order</h2>
            <fieldset disabled={sending} className="min-w-0">
              <ul className="mt-2 divide-y divide-line">{lines.map((l) => <CartLine key={l.key} line={l} cart={cart} />)}</ul>
            </fieldset>
            <div className="border-t border-line pt-5">
              <PromoRows offer={offer} />
              <p className="mt-2 flex items-baseline justify-between gap-4">
                <span>Total before shipping</span>
                <span className="text-2xl font-semibold tabular-nums">{php(offer.total)}</span>
              </p>
              <PromoHints offer={offer} />
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
