import { SIZES } from './constants.js'

// Always-on offer: buy two decants of one size, get the third half price.
// Units are grouped by size and sorted from highest to lowest price. Every third unit
// in that order costs half, rounded down to whole pesos. Sizes never mix, and fragrance
// or bottle color does not matter. Because each discounted unit is no dearer than the two
// before it, a size never loses more than one sixth of its subtotal.
//
// promo([{ size, price, qty }]) -> { subtotal, discount, total, bySize: { [size]: { discount, unitsToNext } } }
// unitsToNext is how many more units of that size earn the next discount, or null when that size has no units.
export const PROMO_EVERY = 3

export function promo(lines) {
  const groups = new Map(SIZES.map((s) => [s, []]))
  let subtotal = 0
  for (const l of Array.isArray(lines) ? lines : []) {
    if (!l || !Number.isInteger(l.price) || l.price < 0 || !Number.isInteger(l.qty) || l.qty < 1) continue
    subtotal += l.price * l.qty
    if (!groups.has(l.size)) groups.set(l.size, [])
    groups.get(l.size).push(l)
  }
  const bySize = {}
  let discount = 0
  for (const [size, group] of groups) {
    group.sort((a, b) => b.price - a.price)
    let before = 0
    let off = 0
    for (const l of group) {
      // Units at positions before+1 .. before+qty; those divisible by 3 are half price.
      const halves = Math.floor((before + l.qty) / PROMO_EVERY) - Math.floor(before / PROMO_EVERY)
      off += halves * Math.floor(l.price / 2)
      before += l.qty
    }
    discount += off
    bySize[size] = { discount: off, unitsToNext: before > 0 ? PROMO_EVERY - (before % PROMO_EVERY) : null }
  }
  return { subtotal, discount, total: subtotal - discount, bySize }
}

// Wording for the cart hint. The new unit may cost a different amount, so unless every
// price at that size is the same, say which unit is discounted.
export function promoHints(result, samePrice = () => false) {
  return SIZES.filter((s) => result.bySize[s]?.unitsToNext === 1).map((s) =>
    samePrice(s)
      ? `Add 1 more ${s} ml decant and it is half price`
      : `Add 1 more ${s} ml decant and the lowest priced of the three is half price`)
}

export const PROMO_OFFER = 'Buy two decants of one size, get a third half price.'
