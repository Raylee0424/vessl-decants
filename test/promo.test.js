import test from 'node:test'
import assert from 'node:assert/strict'
import { promo } from '../shared/promo.js'

const L = (size, price, qty = 1) => ({ size, price, qty })

test('0 to 7 units of one size', () => {
  const expected = [0, 0, 0, 50, 50, 50, 100, 100]
  const next = [null, 2, 1, 3, 2, 1, 3, 2]
  for (let n = 0; n <= 7; n++) {
    const r = promo(n ? [L(2, 100, n)] : [])
    assert.equal(r.subtotal, 100 * n, `n=${n}`)
    assert.equal(r.discount, expected[n], `n=${n}`)
    assert.equal(r.total, 100 * n - expected[n])
    assert.equal(r.bySize[2].discount, expected[n])
    assert.equal(r.bySize[2].unitsToNext, next[n], `n=${n}`)
  }
})

test('6 units give 2 discounts', () => assert.equal(promo([L(5, 200, 6)]).discount, 200))

test('mixed prices: highest first, every third is half', () => {
  // sorted 900 700 500 400 300 200 -> 500/2 and 200/2
  const r = promo([L(10, 300), L(10, 900), L(10, 500), L(10, 200), L(10, 700), L(10, 400)])
  assert.equal(r.discount, 250 + 100)
  // lines with qty give the same answer as expanded units
  assert.deepEqual(promo([L(10, 900), L(10, 700), L(10, 500), L(10, 400), L(10, 300), L(10, 200)]), r)
  assert.equal(promo([L(2, 300, 2), L(2, 100, 1)]).discount, 50)
  assert.equal(promo([L(2, 300, 1), L(2, 100, 2)]).discount, 50)
})

test('sizes never mix', () => {
  const r = promo([L(2, 100, 2), L(5, 100, 2), L(10, 100, 2)])
  assert.equal(r.discount, 0)
  assert.deepEqual(r.bySize[5], { discount: 0, unitsToNext: 1 })
  const m = promo([L(2, 100, 3), L(5, 400, 2), L(5, 60), L(10, 1000)])
  assert.equal(m.bySize[2].discount, 50)
  assert.equal(m.bySize[5].discount, 30)
  assert.equal(m.bySize[10].discount, 0)
  assert.equal(m.bySize[10].unitsToNext, 2)
  assert.equal(m.discount, 80)
})

test('empty size has no unitsToNext, odd prices round down', () => {
  const r = promo([L(2, 101, 3), L(5, 1, 3)])
  assert.equal(r.bySize[10].unitsToNext, null)
  assert.equal(r.bySize[10].discount, 0)
  assert.equal(r.bySize[2].discount, 50)
  assert.equal(r.bySize[5].discount, 0)
  assert.equal(r.discount, 50)
  assert.deepEqual(Object.keys(promo([]).bySize), ['2', '5', '10'])
})

test('discount never exceeds one sixth of a size subtotal', () => {
  let seed = 7
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n }
  for (let i = 0; i < 2000; i++) {
    const lines = Array.from({ length: 1 + rnd(8) }, () => L([2, 5, 10][rnd(3)], 1 + rnd(3000), 1 + rnd(10)))
    const r = promo(lines)
    for (const s of [2, 5, 10]) {
      const sub = lines.filter((l) => l.size === s).reduce((a, l) => a + l.price * l.qty, 0)
      assert.ok(r.bySize[s].discount * 6 <= sub, `size ${s}`)
    }
    assert.equal(r.total, r.subtotal - r.discount)
    assert.ok(Number.isInteger(r.discount) && r.discount >= 0)
  }
})
