import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { MAX_QTY } from '../../shared/constants.js'
import { api } from '../lib/api.js'
import { CART_KEY, lineKey, parseCart, priceLine, readCart, writeCart } from './cart.js'

const Store = createContext(null)
export const useStore = () => useContext(Store)
export const NO_FILTERS = { query: '', family: '', season: '' }

function useResource(path) {
  const [state, setState] = useState({ data: null, error: '', loading: true })
  const latest = useRef(0)
  const reload = useCallback(async () => {
    const run = ++latest.current
    setState((s) => ({ ...s, loading: true, error: '' }))
    try {
      const data = await api(path)
      if (run === latest.current) setState({ data, error: '', loading: false })
      return true
    } catch (err) {
      // Earlier data stays on screen when only a refresh failed.
      if (run === latest.current) setState((s) => ({ ...s, error: err.message, loading: false }))
      return false
    }
  }, [path])
  useEffect(() => { reload() }, [reload])
  return { ...state, reload }
}

export function StoreProvider({ children }) {
  const catalog = useResource('/fragrances')
  const settings = useResource('/settings')
  const [lines, setLines] = useState(readCart)
  const [cartOpen, setCartOpen] = useState(false)
  const [filters, setFilters] = useState(NO_FILTERS)

  useEffect(() => {
    const sync = (e) => { if (e.key === CART_KEY || e.key === null) setLines(parseCart(e.newValue ?? '[]')) }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  const fragrances = useMemo(
    () => [...(catalog.data?.fragrances || [])].sort((a, b) => Number(b.featured) - Number(a.featured)),
    [catalog.data]
  )

  const change = (next) => { setLines(next); writeCart(next) }
  const setQty = (key, qty) =>
    change(lines.map((l) => (lineKey(l) === key ? { ...l, qty: Math.max(1, Math.min(MAX_QTY, qty)) } : l)))
  const remove = (key) => change(lines.filter((l) => lineKey(l) !== key))
  const clear = () => change([])
  const add = (line) => {
    const key = lineKey(line)
    const held = lines.find((l) => lineKey(l) === key)
    if (held && held.qty >= MAX_QTY) return false
    change(held ? lines.map((l) => (l === held ? { ...l, qty: l.qty + 1 } : l)) : [...lines, { ...line, qty: 1 }])
    return true
  }

  // Lines are only priced or flagged once the catalog has really loaded.
  const priced = catalog.data ? lines.map((l) => priceLine(l, fragrances)) : []
  const cart = {
    lines, priced, setQty, remove, clear, add,
    count: lines.reduce((n, l) => n + l.qty, 0),
    total: priced.reduce((sum, l) => sum + (l.problem ? 0 : l.price * l.qty), 0),
    blocked: priced.some((l) => l.problem),
  }

  const contact = settings.data?.contact || {}
  const faq = (settings.data?.faq || []).filter((x) => x.q && x.a)
  const hasHelp = faq.length > 0 || Object.values(contact).some(Boolean)

  return (
    <Store.Provider value={{ catalog, settings, fragrances, cart, cartOpen, setCartOpen, filters, setFilters, contact, faq, hasHelp }}>
      {children}
    </Store.Provider>
  )
}
