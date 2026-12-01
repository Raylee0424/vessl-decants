import { promo, promoHints } from '../../shared/promo.js'
import { BOTTLE_COLORS, COLOR_SIZE, MAX_QTY, SIZES } from '../../shared/constants.js'

export const CART_KEY = 'vessl-cart'

// Only the 10 ml bottle comes in colors, so smaller sizes have no color in their key.
export const lineKey = (l) => (l.size === COLOR_SIZE ? `${l.id}-${l.size}-${l.cap}` : `${l.id}-${l.size}`)

// Anything that is not a valid line is dropped, so corrupt storage never breaks the page.
export function parseCart(text) {
  let raw
  try { raw = JSON.parse(text) } catch { return [] }
  if (!Array.isArray(raw)) return []
  const lines = new Map()
  for (const l of raw) {
    if (!l || !Number.isSafeInteger(l.id) || l.id < 1 || !SIZES.includes(l.size)) continue
    if (l.size === COLOR_SIZE && !BOTTLE_COLORS.includes(l.cap)) continue
    if (!Number.isInteger(l.qty) || l.qty < 1) continue
    const key = lineKey(l)
    const qty = Math.min(MAX_QTY, l.qty + (lines.get(key)?.qty || 0))
    lines.set(key, { id: l.id, size: l.size, cap: l.size === COLOR_SIZE ? l.cap : null, qty })
  }
  return [...lines.values()]
}

export function readCart() {
  try { return parseCart(localStorage.getItem(CART_KEY) ?? '[]') } catch { return [] }
}

export function writeCart(lines) {
  try { localStorage.setItem(CART_KEY, JSON.stringify(lines)) } catch { /* private mode or full: keep it in memory */ }
}

export function priceLine(line, fragrances) {
  const fragrance = fragrances.find((f) => f.id === line.id) || null
  const price = fragrance?.prices?.[line.size] ?? null
  let problem = null
  if (!fragrance) problem = 'No longer available'
  else if (!fragrance.inStock) problem = 'Sold out'
  else if (price === null) problem = `${line.size} ml is no longer available`
  return { ...line, key: lineKey(line), fragrance, price, problem }
}

export function newKey() {
  if (crypto.randomUUID) return crypto.randomUUID()
  // randomUUID is missing on plain http, such as a phone on the local network.
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// Offer figures for priced lines. Unavailable lines do not count.
// A hint may only say the new decant is half price when every price at that size is the same.
export function cartPromo(priced, fragrances) {
  const counted = priced.filter((l) => !l.problem)
  const result = promo(counted.map((l) => ({ size: l.size, price: l.price, qty: l.qty })))
  const samePrice = (size) => {
    const prices = new Set(counted.filter((l) => l.size === size).map((l) => l.price))
    for (const f of fragrances) if (f.inStock && f.prices?.[size] != null) prices.add(f.prices[size])
    return prices.size <= 1
  }
  return { ...result, hints: promoHints(result, samePrice) }
}
