import test, { describe, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { hashPassword, setPassword, verifyPassword } from '../server/auth.js'
import { BOTTLE_COLORS } from '../shared/constants.js'
import { PASSWORD, loggedIn, makeFragrance, orderBody, png, start, uuid } from './helpers.js'

describe('routing, headers and errors', () => {
  let t
  before(async () => {
    t = await start()
    fs.mkdirSync(path.join(t.dir, 'dist/assets'), { recursive: true })
  })
  after(() => t.close())

  test('unknown /api paths return JSON 404, never index.html', async () => {
    for (const p of ['/api/nope', '/api/', '/api', '/API/nope', '/api/fragrances/1/extra']) {
      const r = await t.req('GET', p)
      assert.equal(r.status, 404, p)
      assert.match(r.headers.get('content-type'), /application\/json/)
      assert.equal(typeof r.data.error, 'string')
    }
    const post = await t.req('POST', '/api/nope', { json: {} })
    assert.equal(post.status, 404)
    assert.equal(typeof post.data.error, 'string')
  })

  test('security headers, CSP allows self-hosted fonts and blob images', async () => {
    const r = await t.req('GET', '/api/fragrances')
    const csp = r.headers.get('content-security-policy')
    assert.match(csp, /default-src 'self'/)
    assert.match(csp, /img-src [^;]*blob:/)
    assert.match(csp, /font-src 'self'/)
    assert.match(csp, /script-src 'self'(;|$)/)
    assert.match(csp, /frame-ancestors 'none'/)
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(r.headers.get('x-powered-by'), null)
    assert.equal(r.headers.get('cache-control'), 'no-store')
  })

  test('malformed and oversized JSON', async () => {
    const bad = await t.req('POST', '/api/orders', { rawJson: '{nope' })
    assert.equal(bad.status, 400)
    assert.equal(typeof bad.data.error, 'string')
    const big = await t.req('POST', '/api/orders', { rawJson: JSON.stringify({ note: 'x'.repeat(200_000) }) })
    assert.equal(big.status, 413)
    const arr = await t.req('POST', '/api/orders', { json: [1] })
    assert.equal(arr.status, 400)
  })

  test('SPA fallback serves index.html only for app paths', async () => {
    const dist = path.join(t.dir, 'dist')
    fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>spa</title>')
    fs.writeFileSync(path.join(dist, 'assets/a.js'), 'console.log(1)')
    const t2 = await start({ distDir: dist })
    try {
      for (const p of ['/', '/fragrance/some-slug', '/checkout', '/admin/orders']) {
        const r = await t2.req('GET', p)
        assert.equal(r.status, 200, p)
        assert.match(r.text, /<title>spa<\/title>/)
      }
      assert.equal((await t2.req('GET', '/assets/a.js')).status, 200)
      for (const p of ['/assets/missing.js', '/favicon.ico', '/uploads/missing.webp', '/uploads/', '/UPLOADS/x']) {
        const r = await t2.req('GET', p)
        assert.equal(r.status, 404, p)
        assert.doesNotMatch(r.text, /<title>spa/, p)
      }
      const api = await t2.req('GET', '/api/missing')
      assert.equal(api.status, 404)
      assert.deepEqual(Object.keys(api.data), ['error'])
      assert.equal((await t2.req('POST', '/checkout', { json: {} })).status, 404)
    } finally { await t2.close() }
  })
})

describe('admin auth', () => {
  let t
  before(async () => { t = await start() })
  after(() => t.close())

  test('every admin route refuses without a session', async () => {
    const routes = [
      ['GET', '/api/admin/fragrances'], ['GET', '/api/admin/fragrances/1'], ['POST', '/api/admin/fragrances', { json: {} }],
      ['PUT', '/api/admin/fragrances/1', { json: {} }], ['PATCH', '/api/admin/fragrances/1', { json: { inStock: false } }],
      ['DELETE', '/api/admin/fragrances/1'], ['PUT', '/api/admin/fragrances/1/image', { raw: Buffer.from('x') }],
      ['DELETE', '/api/admin/fragrances/1/image'], ['GET', '/api/admin/orders'], ['PATCH', '/api/admin/orders/1', { json: { status: 'confirmed' } }],
      ['PUT', '/api/admin/settings', { json: {} }], ['GET', '/api/admin/anything'],
    ]
    for (const [m, p, o] of routes) {
      const r = await t.req(m, p, { ...o, cookie: '' })
      assert.equal(r.status, 401, `${m} ${p}`)
      assert.equal(typeof r.data.error, 'string')
    }
    const forged = await t.req('GET', '/api/admin/fragrances', { cookie: 'vd_session=forged' })
    assert.equal(forged.status, 401)
  })

  test('session reports configured and authenticated', async () => {
    const fresh = await start({ password: false })
    try {
      const s = await fresh.req('GET', '/api/admin/session')
      assert.deepEqual(s.data, { authenticated: false, configured: false })
      const l = await fresh.login('whatever password')
      assert.equal(l.status, 401)
    } finally { await fresh.close() }
    const s = await t.req('GET', '/api/admin/session')
    assert.deepEqual(s.data, { authenticated: false, configured: true })
  })

  test('wrong password refused, right one sets a hardened cookie, http allowed outside production', async () => {
    assert.equal((await t.login('wrong password here')).status, 401)
    assert.equal((await t.login('')).status, 401)
    assert.equal((await t.req('POST', '/api/admin/login', { json: { password: 12345 } })).status, 401)
    const r = await t.login()
    assert.equal(r.status, 200)
    const c = r.headers.get('set-cookie')
    assert.match(c, /HttpOnly/)
    assert.match(c, /SameSite=Strict/)
    assert.match(c, /Path=\//)
    assert.doesNotMatch(c, /Secure/)
    assert.equal((await t.req('GET', '/api/admin/session')).data.authenticated, true)
    assert.equal((await t.req('GET', '/api/admin/fragrances')).status, 200)
  })

  test('the session token is stored hashed', () => {
    const token = t.cookie.split('=')[1]
    const rows = t.db.prepare('SELECT token_hash FROM sessions').all()
    assert.ok(rows.length >= 1)
    for (const r of rows) assert.notEqual(r.token_hash, token)
  })

  test('logout revokes the session on the server', async () => {
    const cookie = t.cookie
    const out = await t.req('POST', '/api/admin/logout')
    assert.equal(out.status, 200)
    assert.match(out.headers.get('set-cookie'), /Max-Age=0/)
    const again = await t.req('GET', '/api/admin/fragrances', { cookie })
    assert.equal(again.status, 401)
    t.cookie = ''
  })

  test('changing the password revokes all sessions', async () => {
    await t.login()
    const old = t.cookie
    assert.equal((await t.req('GET', '/api/admin/session', { cookie: old })).data.authenticated, true)
    await setPassword(t.db, 'a brand new passphrase')
    assert.equal((await t.req('GET', '/api/admin/session', { cookie: old })).data.authenticated, false)
    assert.equal((await t.login(PASSWORD)).status, 401)
    assert.equal((await t.login('a brand new passphrase')).status, 200)
  })

  test('expired sessions are refused', async () => {
    t.db.prepare('UPDATE sessions SET expires_at = ?').run(Date.now() - 1000)
    assert.equal((await t.req('GET', '/api/admin/fragrances')).status, 401)
  })

  test('password rules and scrypt compare', async () => {
    await assert.rejects(setPassword(t.db, 'short'), /at least 12/)
    const h = await hashPassword('twelve chars!!')
    assert.match(h, /^scrypt\$/)
    assert.equal(await verifyPassword('twelve chars!!', h), true)
    assert.equal(await verifyPassword('twelve chars!?', h), false)
    assert.equal(await verifyPassword('anything', null), false)
    assert.equal(await verifyPassword('anything', 'scrypt$bad'), false)
    assert.equal(await verifyPassword('anything', 'scrypt$32768$8$1$AAAA$AAAA'), false)
    const src = fs.readFileSync(new URL('../server/auth.js', import.meta.url), 'utf8')
    assert.match(src, /timingSafeEqual/)
  })
})

describe('origin checks', () => {
  test('writes need a matching Origin; reads do not', async () => {
    const t = await loggedIn()
    try {
      const body = { json: { inStock: true } }
      assert.equal((await t.req('POST', '/api/admin/fragrances', { json: { brand: 'A', name: 'B' }, origin: null })).status, 403)
      assert.equal((await t.req('POST', '/api/admin/fragrances', { json: { brand: 'A', name: 'B' }, origin: 'https://evil.example' })).status, 403)
      assert.equal((await t.req('POST', '/api/admin/fragrances', { json: { brand: 'A', name: 'B' }, origin: 'null' })).status, 403)
      assert.equal((await t.req('POST', '/api/admin/logout', { origin: 'https://evil.example' })).status, 403)
      assert.equal((await t.req('POST', '/api/admin/login', { json: { password: PASSWORD }, origin: 'https://evil.example' })).status, 403)
      assert.equal((await t.req('POST', '/api/admin/login', { json: { password: PASSWORD }, origin: null })).status, 403)
      assert.equal((await t.req('GET', '/api/admin/fragrances')).status, 200)
      const f = await t.req('POST', '/api/admin/fragrances', { json: { brand: 'A', name: 'B' } })
      assert.equal(f.status, 201)
      const id = f.data.fragrance.id
      assert.equal((await t.req('PATCH', `/api/admin/fragrances/${id}`, { ...body, origin: 'http://evil.example' })).status, 403)
      assert.equal((await t.req('DELETE', `/api/admin/fragrances/${id}`, { origin: 'http://evil.example' })).status, 403)
      assert.equal((await t.req('PUT', '/api/admin/settings', { json: {}, origin: null })).status, 403)
      assert.equal((await t.req('PATCH', '/api/admin/orders/1', { json: { status: 'new' }, origin: null })).status, 403)
      assert.equal((await t.req('PUT', `/api/admin/fragrances/${id}/image`, { raw: await png(), origin: 'http://evil.example' })).status, 403)
      assert.equal((await t.req('PATCH', `/api/admin/fragrances/${id}`, { ...body, origin: 'http://localhost:5173' })).status, 200)
      // Origin check runs before the session check.
      assert.equal((await t.req('POST', '/api/admin/fragrances', { json: {}, origin: 'http://evil.example', cookie: '' })).status, 403)
    } finally { await t.close() }
  })

  test('PUBLIC_ORIGIN replaces the allowed list', async () => {
    const t = await start({ publicOrigin: 'https://shop.example' })
    try {
      assert.equal((await t.login(PASSWORD, { origin: t.base })).status, 403)
      assert.equal((await t.login(PASSWORD, { origin: 'http://localhost:5173' })).status, 403)
      assert.equal((await t.login(PASSWORD, { origin: 'https://shop.example' })).status, 200)
    } finally { await t.close() }
  })

  test('production does not allow the Vite dev origin', async () => {
    const t = await start({ production: true, trustProxy: 1 })
    try {
      const h = { 'x-forwarded-proto': 'https' }
      assert.equal((await t.login(PASSWORD, { origin: 'http://localhost:5173', headers: h })).status, 403)
      assert.equal((await t.login(PASSWORD, { origin: `https://127.0.0.1:${t.port}`, headers: { ...h, host: undefined } })).status, 200)
    } finally { await t.close() }
  })
})

describe('production cookie and proxy trust', () => {
  test('login over plain http is refused in production; headers are not trusted without TRUST_PROXY', async () => {
    const t = await start({ production: true })
    try {
      assert.equal((await t.login()).status, 403)
      assert.equal((await t.login(PASSWORD, { headers: { 'x-forwarded-proto': 'https' } })).status, 403)
    } finally { await t.close() }
  })

  test('with a trusted proxy and https the cookie is Secure', async () => {
    const t = await start({ production: true, trustProxy: 1 })
    try {
      const r = await t.req('POST', '/api/admin/login', {
        json: { password: PASSWORD }, headers: { 'x-forwarded-proto': 'https' }, origin: `https://127.0.0.1:${t.port}`,
      })
      assert.equal(r.status, 200)
      assert.match(r.headers.get('set-cookie'), /; Secure/)
      assert.match(r.headers.get('set-cookie'), /HttpOnly/)
      assert.match(r.headers.get('set-cookie'), /SameSite=Strict/)
      const api = await t.req('GET', '/api/fragrances', { headers: { 'x-forwarded-proto': 'https' } })
      assert.match(api.headers.get('strict-transport-security'), /max-age/)
    } finally { await t.close() }
  })
})

describe('rate limits and proxy headers', () => {
  test('login lockout cannot be dodged with X-Forwarded-For when proxy is not trusted', async () => {
    const t = await start({ limits: { loginMax: 3, ordersMax: 1000 } })
    try {
      for (let i = 0; i < 3; i++) {
        const r = await t.login('bad password ' + i, { headers: { 'x-forwarded-for': `10.0.0.${i}` } })
        assert.equal(r.status, 401)
      }
      const blocked = await t.login('bad again', { headers: { 'x-forwarded-for': '10.9.9.9' } })
      assert.equal(blocked.status, 429)
      assert.ok(Number(blocked.headers.get('retry-after')) > 0)
      // Even the right password is refused while locked out.
      assert.equal((await t.login(PASSWORD, { headers: { 'x-forwarded-for': '10.8.8.8' } })).status, 429)
    } finally { await t.close() }
  })

  test('parallel guesses cannot slip past the login limit', async () => {
    const t = await start({ limits: { loginMax: 3, ordersMax: 1000 } })
    try {
      const results = await Promise.all(Array.from({ length: 10 }, (_, i) => t.login('bad password ' + i)))
      assert.equal(results.filter((r) => r.status === 401).length, 3)
      assert.equal(results.filter((r) => r.status === 429).length, 7)
    } finally { await t.close() }
  })

  test('a successful login resets the failure count', async () => {
    const t = await start({ limits: { loginMax: 3, ordersMax: 1000 } })
    try {
      await t.login('bad one'); await t.login('bad two')
      assert.equal((await t.login()).status, 200)
      await t.login('bad one'); await t.login('bad two')
      assert.equal((await t.login('bad three')).status, 401)
    } finally { await t.close() }
  })

  test('with TRUST_PROXY the forwarded address is the bucket key', async () => {
    const t = await start({ trustProxy: 1, limits: { loginMax: 2, ordersMax: 1000 } })
    try {
      const h = (ip) => ({ 'x-forwarded-for': ip })
      await t.login('bad one', { headers: h('1.1.1.1') }); await t.login('bad two', { headers: h('1.1.1.1') })
      assert.equal((await t.login('bad three', { headers: h('1.1.1.1') })).status, 429)
      assert.equal((await t.login('bad one', { headers: h('2.2.2.2') })).status, 401)
    } finally { await t.close() }
  })

  test('order limit counts per connection and ignores spoofed headers', async () => {
    const t = await loggedIn({ limits: { ordersMax: 2, loginMax: 50 } })
    try {
      const f = await makeFragrance(t)
      const items = [{ fragranceId: f.id, size: 2, cap: null, qty: 1 }]
      assert.equal((await t.req('POST', '/api/orders', { json: orderBody(items), headers: { 'x-forwarded-for': '5.5.5.1' } })).status, 201)
      assert.equal((await t.req('POST', '/api/orders', { json: orderBody(items), headers: { 'x-forwarded-for': '5.5.5.2' } })).status, 201)
      const r = await t.req('POST', '/api/orders', { json: orderBody(items), headers: { 'x-forwarded-for': '5.5.5.3' } })
      assert.equal(r.status, 429)
      assert.ok(r.headers.get('retry-after'))
    } finally { await t.close() }
  })
})

describe('fragrances', () => {
  let t
  before(async () => { t = await loggedIn() })
  after(() => t.close())

  test('create, validate, slug', async () => {
    const a = await t.req('POST', '/api/admin/fragrances', { json: { brand: 'Maison Francis Kurkdjian', name: 'Baccarat Rouge 540', prices: { 2: '250', 5: 500 } } })
    assert.equal(a.status, 201)
    const f = a.data.fragrance
    assert.equal(f.slug, 'maison-francis-kurkdjian-baccarat-rouge-540')
    assert.equal(f.published, false)
    assert.equal(f.inStock, true)
    assert.deepEqual(f.prices, { 2: 250, 5: 500, 10: null })
    assert.equal(typeof f.id, 'number')
    assert.ok(f.createdAt && f.updatedAt)
    const b = await t.req('POST', '/api/admin/fragrances', { json: { brand: 'Maison Francis Kurkdjian', name: 'Baccarat Rouge 540' } })
    assert.equal(b.data.fragrance.slug, f.slug + '-2')
    const c = await t.req('POST', '/api/admin/fragrances', { json: { brand: 'Hermès', name: 'Terre d\'Hermès' } })
    assert.equal(c.data.fragrance.slug, 'hermes-terre-d-hermes')
  })

  test('slug stays stable when the name changes', async () => {
    const a = await t.req('POST', '/api/admin/fragrances', { json: { brand: 'Stable', name: 'One' } })
    const id = a.data.fragrance.id
    const u = await t.req('PUT', `/api/admin/fragrances/${id}`, { json: { brand: 'Stable', name: 'Renamed' } })
    assert.equal(u.status, 200)
    assert.equal(u.data.fragrance.name, 'Renamed')
    assert.equal(u.data.fragrance.slug, a.data.fragrance.slug)
  })

  test('validation errors name the field and enforce length caps', async () => {
    const cases = [
      [{ name: 'x' }, 'brand'], [{ brand: 'x' }, 'name'], [{ brand: 'x'.repeat(101), name: 'y' }, 'brand'],
      [{ brand: 'x', name: 'y'.repeat(101) }, 'name'], [{ brand: 'x', name: 'y', description: 'd'.repeat(2001) }, 'description'],
      [{ brand: 'x', name: 'y', concentration: 'Cologne' }, 'concentration'], [{ brand: 'x', name: 'y', family: 'Spicy' }, 'family'],
      [{ brand: 'x', name: 'y', seasons: ['Monsoon'] }, 'seasons'], [{ brand: 'x', name: 'y', longevity: 6 }, 'longevity'],
      [{ brand: 'x', name: 'y', sillage: 0 }, 'sillage'], [{ brand: 'x', name: 'y', prices: { 2: 0 } }, 'prices'],
      [{ brand: 'x', name: 'y', prices: { 5: 1000001 } }, 'prices'], [{ brand: 'x', name: 'y', prices: { 5: 12.5 } }, 'prices'],
      [{ brand: 'x', name: 'y', prices: { 10: 'abc' } }, 'prices'], [{ brand: 'x', name: 'y', prices: { 10: -5 } }, 'prices'],
      [{ brand: 'x', name: 'y', notes: { top: ['n'.repeat(61)] } }, 'notes'], [{ brand: 'x', name: 'y', notes: { top: Array(13).fill('a') } }, 'notes'],
      [{ brand: 'x', name: 'y', fragranticaUrl: 'https://evil.example/perfume/A/B-1.html' }, 'fragranticaUrl'],
      [{ brand: 5, name: 'y' }, 'brand'], [{ brand: '   ', name: 'y' }, 'brand'], [{ brand: 'x', name: 'y', inStock: 'yes' }, 'inStock'],
    ]
    for (const [json, field] of cases) {
      const r = await t.req('POST', '/api/admin/fragrances', { json })
      assert.equal(r.status, 400, JSON.stringify(json))
      assert.ok(r.data.fields?.[field], `${field} in ${JSON.stringify(r.data)}`)
      assert.equal(typeof r.data.error, 'string')
    }
    assert.equal((await t.req('POST', '/api/admin/fragrances', { json: { brand: 'x'.repeat(100), name: 'y'.repeat(100) } })).status, 201)
  })

  test('fragranticaUrl is normalised', async () => {
    const r = await t.req('POST', '/api/admin/fragrances', { json: { brand: 'Dior', name: 'Sauvage', fragranticaUrl: 'https://fragrantica.com/perfume/Dior/Sauvage-31861.html?x=1' } })
    assert.equal(r.data.fragrance.fragranticaUrl, 'https://www.fragrantica.com/perfume/Dior/Sauvage-31861.html')
  })

  test('publish needs an image and a price', async () => {
    const d = await makeFragrance(t, { brand: 'Pub', name: 'Rules', prices: {} }, { publish: false })
    let r = await t.req('PATCH', `/api/admin/fragrances/${d.id}`, { json: { published: true } })
    assert.equal(r.status, 400)
    await t.req('PUT', `/api/admin/fragrances/${d.id}/image`, { raw: await png(), type: 'image/png' })
    r = await t.req('PATCH', `/api/admin/fragrances/${d.id}`, { json: { published: true } })
    assert.equal(r.status, 400)
    assert.match(r.data.error, /price/i)
    const noImage = await makeFragrance(t, { brand: 'Pub', name: 'NoImage', prices: { 2: 100 } }, { publish: false })
    r = await t.req('PATCH', `/api/admin/fragrances/${noImage.id}`, { json: { published: true } })
    assert.equal(r.status, 400)
    assert.match(r.data.error, /image/i)
    r = await t.req('PUT', `/api/admin/fragrances/${noImage.id}`, { json: { brand: 'Pub', name: 'NoImage', prices: { 2: 100 }, published: true } })
    assert.equal(r.status, 400)
    r = await t.req('POST', '/api/admin/fragrances', { json: { brand: 'Pub', name: 'Direct', prices: { 2: 100 }, published: true } })
    assert.equal(r.status, 400)
    r = await t.req('PUT', `/api/admin/fragrances/${d.id}`, { json: { brand: 'Pub', name: 'Rules', prices: { 5: 400 }, published: true } })
    assert.equal(r.status, 200)
    assert.equal(r.data.fragrance.published, true)
  })

  test('an edit cannot remove the last price of a published item', async () => {
    const f = await makeFragrance(t, { brand: 'Last', name: 'Price', prices: { 5: 500 } })
    for (const prices of [{}, { 5: null }, { 5: '' }]) {
      const r = await t.req('PUT', `/api/admin/fragrances/${f.id}`, { json: { brand: 'Last', name: 'Price', prices } })
      assert.equal(r.status, 400, JSON.stringify(prices))
    }
    const keep = await t.req('PUT', `/api/admin/fragrances/${f.id}`, { json: { brand: 'Last', name: 'Price', prices: { 10: 900 } } })
    assert.equal(keep.status, 200)
    assert.deepEqual(keep.data.fragrance.prices, { 2: null, 5: null, 10: 900 })
    // Unpublishing first allows clearing prices.
    await t.req('PATCH', `/api/admin/fragrances/${f.id}`, { json: { published: false } })
    assert.equal((await t.req('PUT', `/api/admin/fragrances/${f.id}`, { json: { brand: 'Last', name: 'Price', prices: {} } })).status, 200)
  })

  test('PUT keeps toggles it does not mention; PATCH validates', async () => {
    const f = await makeFragrance(t, { brand: 'Tog', name: 'Gle', featured: true })
    const u = await t.req('PUT', `/api/admin/fragrances/${f.id}`, { json: { brand: 'Tog', name: 'Gle', prices: { 2: 100 } } })
    assert.equal(u.data.fragrance.published, true)
    assert.equal(u.data.fragrance.featured, true)
    assert.equal((await t.req('PATCH', `/api/admin/fragrances/${f.id}`, { json: {} })).status, 400)
    assert.equal((await t.req('PATCH', `/api/admin/fragrances/${f.id}`, { json: { inStock: 'no' } })).status, 400)
    const p = await t.req('PATCH', `/api/admin/fragrances/${f.id}`, { json: { inStock: false, featured: false } })
    assert.equal(p.data.fragrance.inStock, false)
    assert.equal(p.data.fragrance.featured, false)
  })

  test('404s for missing or malformed ids', async () => {
    for (const m of ['GET', 'DELETE']) {
      assert.equal((await t.req(m, '/api/admin/fragrances/999999')).status, 404)
      assert.equal((await t.req(m, '/api/admin/fragrances/abc')).status, 404)
    }
    assert.equal((await t.req('PATCH', '/api/admin/fragrances/999999', { json: { inStock: true } })).status, 404)
    assert.equal((await t.req('PUT', '/api/admin/fragrances/999999', { json: { brand: 'a', name: 'b' } })).status, 404)
    assert.equal((await t.req('PUT', '/api/admin/fragrances/999999/image', { raw: await png() })).status, 404)
  })

  test('draft items are not public; public JSON has no admin fields', async () => {
    const draft = await makeFragrance(t, { brand: 'Secret', name: 'Draft' }, { publish: false })
    const pub = await makeFragrance(t, { brand: 'Open', name: 'Shelf', featured: true })
    const hidden = await makeFragrance(t, { brand: 'Was', name: 'Public' })
    await t.req('PATCH', `/api/admin/fragrances/${hidden.id}`, { json: { published: false } })
    const r = await t.req('GET', '/api/fragrances', { cookie: '' })
    assert.equal(r.status, 200)
    const ids = r.data.fragrances.map((f) => f.id)
    assert.ok(ids.includes(pub.id))
    assert.ok(!ids.includes(draft.id))
    assert.ok(!ids.includes(hidden.id))
    assert.ok(!r.text.includes('Secret'))
    for (const f of r.data.fragrances) {
      for (const k of ['published', 'createdAt', 'updatedAt', 'fragranticaUrl']) assert.ok(!(k in f), k)
      assert.deepEqual(Object.keys(f.prices), ['2', '5', '10'])
      assert.match(f.image, /^\/uploads\/[a-f0-9]{32}\.webp$/)
    }
    assert.equal(r.data.fragrances[0].featured, true, 'featured first')
    // Also not public with an admin session attached.
    const withCookie = await t.req('GET', '/api/fragrances')
    assert.ok(!withCookie.data.fragrances.some((f) => f.id === draft.id))
  })

  test('delete removes the fragrance and its image file', async () => {
    const f = await makeFragrance(t, { brand: 'Del', name: 'Ete' })
    const file = path.join(t.dataDir, 'uploads', path.basename(f.image))
    assert.ok(fs.existsSync(file))
    assert.equal((await t.req('DELETE', `/api/admin/fragrances/${f.id}`)).status, 200)
    assert.equal(fs.existsSync(file), false)
    assert.equal((await t.req('GET', `/api/admin/fragrances/${f.id}`)).status, 404)
  })
})

describe('images', () => {
  let t
  before(async () => { t = await loggedIn() })
  after(() => t.close())
  const up = (id, raw, type) => t.req('PUT', `/api/admin/fragrances/${id}/image`, { raw, type })

  test('accepts JPEG, PNG, WebP and AVIF, stores WebP up to 1200 px', async () => {
    const f = await makeFragrance(t, {}, { publish: false })
    for (const fmt of ['jpeg', 'png', 'webp', 'avif']) {
      const r = await up(f.id, await png(2000, 1000, fmt), `image/${fmt}`)
      assert.equal(r.status, 200, fmt + ' ' + r.text)
      assert.match(r.data.fragrance.image, /^\/uploads\/[a-f0-9]{32}\.webp$/)
      const served = await fetch(t.base + r.data.fragrance.image)
      assert.equal(served.status, 200)
      assert.equal(served.headers.get('content-type'), 'image/webp')
      assert.equal(served.headers.get('x-content-type-options'), 'nosniff')
      const meta = await sharp(Buffer.from(await served.arrayBuffer())).metadata()
      assert.equal(meta.format, 'webp')
      assert.equal(meta.width, 1200)
      assert.equal(meta.height, 600)
    }
    const small = await up(f.id, await png(100, 80), 'image/png')
    const meta = await sharp(Buffer.from(await (await fetch(t.base + small.data.fragrance.image)).arrayBuffer())).metadata()
    assert.equal(meta.width, 100, 'no upscaling')
  })

  test('the type comes from the bytes, not the header or extension', async () => {
    const f = await makeFragrance(t, {}, { publish: false })
    assert.equal((await up(f.id, await png(), 'text/plain')).status, 200)
  })

  test('rejects SVG, GIF, text, HTML, empty and corrupt uploads', async () => {
    const f = await makeFragrance(t, {}, { publish: false })
    const gif = await sharp(await png(), {}).gif().toBuffer()
    const tiff = await sharp(await png()).tiff().toBuffer()
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script><rect width="10" height="10"/></svg>')
    const dir = path.join(t.dataDir, 'uploads')
    const filesBefore = fs.readdirSync(dir).length
    const cases = { svg, gif, tiff, text: Buffer.from('hello'), html: Buffer.from('<html><script>1</script>'),
      corrupt: (await png()).subarray(0, 40) }
    for (const [name, buf] of Object.entries(cases)) {
      const r = await up(f.id, buf, name === 'svg' ? 'image/svg+xml' : 'image/png')
      assert.equal(r.status, 415, name)
      assert.equal(typeof r.data.error, 'string')
    }
    assert.equal((await up(f.id, Buffer.alloc(0), 'image/png')).status, 400)
    assert.equal(fs.readdirSync(dir).length, filesBefore, 'nothing stored for rejected uploads')
    const after = (await t.req('GET', `/api/admin/fragrances/${f.id}`)).data.fragrance
    assert.equal(after.image, null)
  })

  test('rejects files over 8 MB and decompression bombs', async () => {
    const f = await makeFragrance(t, {}, { publish: false })
    const r = await up(f.id, Buffer.alloc(8 * 1024 * 1024 + 1024, 1), 'image/png')
    assert.equal(r.status, 413)
    const bomb = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: 'white' } }).png({ compressionLevel: 9 }).toBuffer()
    assert.ok(bomb.length < 8 * 1024 * 1024)
    assert.equal((await up(f.id, bomb, 'image/png')).status, 415)
  })

  test('replacing deletes the old file; removing an image works only when unpublished', async () => {
    const f = await makeFragrance(t, { brand: 'Swap', name: 'Img' })
    const oldFile = path.join(t.dataDir, 'uploads', path.basename(f.image))
    const r = await up(f.id, await png(50, 50), 'image/png')
    assert.equal(r.status, 200)
    assert.notEqual(r.data.fragrance.image, f.image)
    assert.equal(fs.existsSync(oldFile), false)
    assert.ok(fs.existsSync(path.join(t.dataDir, 'uploads', path.basename(r.data.fragrance.image))))
    assert.equal((await t.req('DELETE', `/api/admin/fragrances/${f.id}/image`)).status, 400)
    await t.req('PATCH', `/api/admin/fragrances/${f.id}`, { json: { published: false } })
    const d = await t.req('DELETE', `/api/admin/fragrances/${f.id}/image`)
    assert.equal(d.status, 200)
    assert.equal(d.data.fragrance.image, null)
  })

  test('filenames are random and unique', async () => {
    const f = await makeFragrance(t, {}, { publish: false })
    const names = new Set()
    for (let i = 0; i < 5; i++) names.add((await up(f.id, await png(), 'image/png')).data.fragrance.image)
    assert.equal(names.size, 5)
  })
})

describe('orders', () => {
  let t, f, g
  before(async () => {
    t = await loggedIn()
    f = await makeFragrance(t, { brand: 'Dior', name: 'Sauvage', prices: { 2: 300, 5: 650, 10: null } })
    g = await makeFragrance(t, { brand: 'Creed', name: 'Aventus', prices: { 2: 500, 5: 1100, 10: 2000 } })
  })
  after(() => t.close())
  const line = (fr, size = 2, cap = null, qty = 1) => ({ fragranceId: fr.id, size, cap, qty })
  const order = (items, over) => t.req('POST', '/api/orders', { json: orderBody(items, over), cookie: '' })

  test('server prices the order and never echoes personal details', async () => {
    const body = orderBody([line(f, 2, null, 2), line(g, 10, 'midnight', 1)], { email: 'ana@example.com', note: 'Thanks' })
    // Client-supplied prices and totals are ignored.
    body.items[0].price = 1
    body.total = 1
    const r = await t.req('POST', '/api/orders', { json: body, cookie: '' })
    assert.equal(r.status, 201)
    assert.deepEqual(Object.keys(r.data).sort(), ['discount', 'reference', 'subtotal', 'total'])
    assert.equal(r.data.total, 300 * 2 + 2000)
    assert.ok(!r.text.includes('Ana') && !r.text.includes('0917') && !r.text.includes('example.com'))
    const list = await t.req('GET', '/api/admin/orders')
    const o = list.data.orders.find((x) => x.reference === r.data.reference)
    assert.equal(o.total, 2600)
    assert.equal(o.status, 'new')
    assert.equal(o.name, 'Ana Cruz')
    assert.equal(o.method, 'meetup')
    assert.equal(o.meetupPlace, 'Ayala MRT')
    assert.deepEqual(o.items, [
      { name: 'Sauvage', brand: 'Dior', size: 2, cap: null, qty: 2, price: 300 },
      { name: 'Aventus', brand: 'Creed', size: 10, cap: 'midnight', qty: 1, price: 2000 },
    ])
  })

  test('delivery needs an address, meetup needs a place', async () => {
    let r = await order([line(f)], { method: 'delivery', address: undefined, meetupPlace: undefined })
    assert.equal(r.status, 400)
    assert.ok(r.data.fields.address)
    r = await order([line(f)], { method: 'meetup', meetupPlace: '' })
    assert.equal(r.status, 400)
    assert.ok(r.data.fields.meetupPlace)
    r = await order([line(f)], { method: 'delivery', address: '12 Rizal St, Makati', meetupPlace: undefined })
    assert.equal(r.status, 201)
    r = await order([line(f)], { method: 'courier' })
    assert.ok(r.data.fields.method)
  })

  test('validation and length caps', async () => {
    const bad = [
      [{ key: 'nope' }, 'key'], [{ name: '' }, 'name'], [{ name: 'n'.repeat(101) }, 'name'], [{ mobile: 'abc' }, 'mobile'],
      [{ mobile: '123' }, 'mobile'], [{ email: 'not-an-email' }, 'email'], [{ email: 'a'.repeat(120) + '@b.co' }, 'email'],
      [{ meetupPlace: 'p'.repeat(201) }, 'meetupPlace'], [{ note: 'n'.repeat(501) }, 'note'], [{ items: [] }, 'items'],
      [{ items: [line(f, 3)] }, 'items'], [{ items: [line(g, 10, 'bronze')] }, 'items'], [{ items: [line(f, 2, null, 11)] }, 'items'],
      [{ items: [line(f, 2, null, 0)] }, 'items'], [{ items: [line(f, 2, null, 1.5)] }, 'items'],
      [{ items: [{ ...line(f), fragranceId: '1' }] }, 'items'], [{ items: [line(f, 2, null, 6), line(f, 2, null, 6)] }, 'items'],
      // Color rule: required for 10 ml, refused for 2 and 5 ml.
      [{ items: [line(g, 10, null)] }, 'items'], [{ items: [{ fragranceId: g.id, size: 10, qty: 1 }] }, 'items'], [{ items: [line(g, 10, 'blue')] }, 'items'],
      [{ items: [line(f, 2, 'gold')] }, 'items'], [{ items: [line(f, 5, 'silver')] }, 'items'], [{ items: [line(f, 5, 'black')] }, 'items'],
      [{ items: [line(f, 2, '')] }, 'items'],
      [{ items: 'x' }, 'items'], [{ items: Array(31).fill(line(f)) }, 'items'],
    ]
    for (const [over, field] of bad) {
      const r = await t.req('POST', '/api/orders', { json: orderBody([line(f)], over), cookie: '' })
      assert.equal(r.status, 400, JSON.stringify(over).slice(0, 80))
      assert.ok(r.data.fields?.[field], `${field}: ${r.text.slice(0, 120)}`)
    }
    const maxed = await order([line(f)], { name: 'n'.repeat(100), note: 'n'.repeat(500), meetupPlace: 'p'.repeat(200) })
    assert.equal(maxed.status, 201)
  })

  test('duplicate lines merge', async () => {
    const r = await order([line(f, 2, null, 1), line(f, 2, null, 2), { fragranceId: f.id, size: 2, qty: 1 }])
    assert.equal(r.status, 201)
    assert.equal(r.data.subtotal, 1200)
    assert.equal(r.data.total, 1050)
    const merged = (await t.req('GET', '/api/admin/orders')).data.orders.find((x) => x.reference === r.data.reference)
    assert.deepEqual(merged.items.map((i) => [i.size, i.cap, i.qty]), [[2, null, 4]])
    // Different colors of 10 ml stay separate lines, the same color merges.
    const c = await order([line(g, 10, 'gold', 1), line(g, 10, 'black', 1), line(g, 10, 'gold', 2), line(g, 10, 'silver', 1)])
    assert.equal(c.status, 201)
    const co = (await t.req('GET', '/api/admin/orders')).data.orders.find((x) => x.reference === c.data.reference)
    assert.deepEqual(co.items.map((i) => [i.cap, i.qty]), [['black', 1], ['gold', 3], ['silver', 1]])
    assert.equal((await order([line(g, 10, 'gold', 6), line(g, 10, 'gold', 5)])).status, 400)
  })

  test('every bottle color is accepted for 10 ml and stored', async () => {
    for (const color of BOTTLE_COLORS) {
      const r = await order([line(g, 10, color)])
      assert.equal(r.status, 201, color)
      const o = (await t.req('GET', '/api/admin/orders')).data.orders.find((x) => x.reference === r.data.reference)
      assert.equal(o.items[0].cap, color)
    }
  })

  test('sold-out, unpublished, unpriced and missing lines are refused with the line list', async () => {
    const sold = await makeFragrance(t, { brand: 'Sold', name: 'Out', prices: { 2: 100, 5: 200 } })
    await t.req('PATCH', `/api/admin/fragrances/${sold.id}`, { json: { inStock: false } })
    const draft = await makeFragrance(t, { brand: 'Dr', name: 'Aft', prices: { 2: 100 } })
    await t.req('PATCH', `/api/admin/fragrances/${draft.id}`, { json: { published: false } })
    const before = (await t.req('GET', '/api/admin/orders')).data.orders.length

    let r = await order([line(sold)])
    assert.equal(r.status, 409)
    assert.deepEqual(r.data.unavailable, [{ fragranceId: sold.id, size: 2 }])
    assert.equal(typeof r.data.error, 'string')
    r = await order([line(draft)])
    assert.equal(r.status, 409)
    r = await order([line(f, 10, 'gold')])
    assert.equal(r.status, 409)
    assert.deepEqual(r.data.unavailable, [{ fragranceId: f.id, size: 10 }])
    r = await order([{ fragranceId: 999999, size: 2, cap: null, qty: 1 }])
    assert.equal(r.status, 409)
    // One bad line rejects the whole order, and lists every bad line.
    r = await order([line(g), line(sold, 5), line(f, 10, 'gold')])
    assert.equal(r.status, 409)
    assert.equal(r.data.unavailable.length, 2)
    assert.equal((await t.req('GET', '/api/admin/orders')).data.orders.length, before, 'nothing was written')
  })

  test('toggling sold out blocks later orders', async () => {
    const x = await makeFragrance(t, { brand: 'Toggle', name: 'Stock', prices: { 2: 100 } })
    assert.equal((await order([line(x)])).status, 201)
    await t.req('PATCH', `/api/admin/fragrances/${x.id}`, { json: { inStock: false } })
    assert.equal((await order([line(x)])).status, 409)
    await t.req('PATCH', `/api/admin/fragrances/${x.id}`, { json: { inStock: true } })
    assert.equal((await order([line(x)])).status, 201)
  })

  test('promo: server discounts from database prices, stores it, ignores client prices, retry returns stored values', async () => {
    const body = orderBody([line(f, 2, null, 2), line(g, 2, null, 1)])
    body.items[0].price = 1; body.items[1].price = 1; body.discount = 9999; body.total = 1
    const r = await t.req('POST', '/api/orders', { json: body, cookie: '' })
    assert.equal(r.status, 201)
    // 500, 300, 300: third is 300 -> 150 off
    assert.deepEqual({ ...r.data, reference: 0 }, { reference: 0, subtotal: 1100, discount: 150, total: 950 })
    const o = (await t.req('GET', '/api/admin/orders')).data.orders.find((x) => x.reference === r.data.reference)
    assert.equal(o.discount, 150); assert.equal(o.subtotal, 1100); assert.equal(o.total, 950)
    assert.deepEqual(o.items.map((i) => i.price), [300, 500])
    assert.equal(t.db.prepare('SELECT discount FROM orders WHERE reference = ?').get(r.data.reference).discount, 150)
    // Prices change, retry still returns what was stored.
    await t.req('PATCH', `/api/admin/fragrances/${g.id}`, { json: { prices: { 2: 900, 5: 1100, 10: 2000 } } })
    const again = await t.req('POST', '/api/orders', { json: body, cookie: '' })
    assert.equal(again.status, 200)
    assert.deepEqual(again.data, r.data)
    await t.req('PATCH', `/api/admin/fragrances/${g.id}`, { json: { prices: { 2: 500, 5: 1100, 10: 2000 } } })
    // Sizes do not mix, and under three units nothing is discounted.
    const mix = await order([line(f, 2, null, 2), line(g, 5, null, 1)])
    assert.equal(mix.data.discount, 0); assert.equal(mix.data.total, mix.data.subtotal)
    // Any mix of bottle colors at 10 ml.
    const col = await order([line(g, 10, 'gold', 1), line(g, 10, 'black', 1), line(g, 10, 'silver', 1)])
    assert.equal(col.data.discount, 1000); assert.equal(col.data.total, 5000)
  })

  test('promo: an unavailable item is refused and nothing is stored', async () => {
    const x = await makeFragrance(t, { brand: 'Gone', name: 'Soon', prices: { 2: 100 } })
    await t.req('PATCH', `/api/admin/fragrances/${x.id}`, { json: { inStock: false } })
    const before = t.db.prepare('SELECT count(*) AS n FROM orders').get().n
    const r = await order([line(f, 2, null, 2), line(x, 2, null, 1)])
    assert.equal(r.status, 409)
    assert.ok(r.data.unavailable.length)
    assert.equal(t.db.prepare('SELECT count(*) AS n FROM orders').get().n, before)
  })

  test('idempotency key: same payload returns the same order, different payload conflicts', async () => {
    const body = orderBody([line(g, 10, 'silver', 1)])
    const first = await t.req('POST', '/api/orders', { json: body, cookie: '' })
    assert.equal(first.status, 201)
    const again = await t.req('POST', '/api/orders', { json: { ...body, key: body.key.toUpperCase() }, cookie: '' })
    assert.equal(again.status, 200)
    assert.deepEqual(again.data, first.data)
    const different = await t.req('POST', '/api/orders', { json: { ...body, items: [line(g, 10, 'silver', 2)] }, cookie: '' })
    assert.equal(different.status, 409)
    assert.equal(typeof different.data.error, 'string')
    assert.ok(!different.data.unavailable)
    const otherColor = await t.req('POST', '/api/orders', { json: { ...body, items: [line(g, 10, 'gold', 1)] }, cookie: '' })
    assert.equal(otherColor.status, 409)
    const otherName = await t.req('POST', '/api/orders', { json: { ...body, name: 'Someone Else' }, cookie: '' })
    assert.equal(otherName.status, 409)
    const mine = (await t.req('GET', '/api/admin/orders')).data.orders.filter((o) => o.reference === first.data.reference)
    assert.equal(mine.length, 1)
    // A retry still succeeds after the item sells out.
    const y = await makeFragrance(t, { brand: 'Retry', name: 'After', prices: { 2: 100 } })
    const b2 = orderBody([line(y)])
    assert.equal((await t.req('POST', '/api/orders', { json: b2, cookie: '' })).status, 201)
    await t.req('PATCH', `/api/admin/fragrances/${y.id}`, { json: { inStock: false } })
    const retry = await t.req('POST', '/api/orders', { json: b2, cookie: '' })
    assert.equal(retry.status, 200)
  })

  test('parallel duplicate submissions create one order', async () => {
    const body = orderBody([line(g, 2, null, 1)])
    const rs = await Promise.all(Array.from({ length: 8 }, () => t.req('POST', '/api/orders', { json: body, cookie: '' })))
    assert.ok(rs.every((r) => r.status === 200 || r.status === 201))
    assert.equal(rs.filter((r) => r.status === 201).length, 1)
    assert.equal(new Set(rs.map((r) => r.data.reference)).size, 1)
  })

  test('references are unguessable and unique', async () => {
    const refs = new Set()
    for (let i = 0; i < 60; i++) {
      const r = await order([line(f)])
      assert.equal(r.status, 201)
      assert.match(r.data.reference, /^VD-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/)
      refs.add(r.data.reference)
    }
    assert.equal(refs.size, 60)
    const src = fs.readFileSync(new URL('../server/orders.js', import.meta.url), 'utf8')
    assert.match(src, /crypto\.randomBytes/)
    assert.doesNotMatch(src, /Math\.random/)
    // Not sequential: the numeric order id is never part of the reference.
    const rows = t.db.prepare('SELECT id, reference FROM orders ORDER BY id').all()
    for (const row of rows) assert.ok(!row.reference.includes(String(row.id).padStart(4, '0')))
  })

  test('admin lists, filters and updates orders', async () => {
    const r = await order([line(f)])
    const all = (await t.req('GET', '/api/admin/orders')).data.orders
    const o = all.find((x) => x.reference === r.data.reference)
    const p = await t.req('PATCH', `/api/admin/orders/${o.id}`, { json: { status: 'confirmed' } })
    assert.equal(p.status, 200)
    assert.equal(p.data.order.status, 'confirmed')
    const filtered = (await t.req('GET', '/api/admin/orders?status=confirmed')).data.orders
    assert.ok(filtered.length >= 1 && filtered.every((x) => x.status === 'confirmed'))
    assert.ok(!(await t.req('GET', '/api/admin/orders?status=new')).data.orders.some((x) => x.id === o.id))
    assert.equal((await t.req('GET', '/api/admin/orders?status=bogus')).status, 400)
    assert.equal((await t.req('PATCH', `/api/admin/orders/${o.id}`, { json: { status: 'shipped' } })).status, 400)
    assert.equal((await t.req('PATCH', '/api/admin/orders/999999', { json: { status: 'new' } })).status, 404)
    for (const s of ['completed', 'cancelled', 'new']) assert.equal((await t.req('PATCH', `/api/admin/orders/${o.id}`, { json: { status: s } })).status, 200)
  })

  test('deleting a fragrance keeps past order snapshots', async () => {
    const z = await makeFragrance(t, { brand: 'Gone', name: 'Later', prices: { 2: 123 } })
    const r = await order([line(z, 2, null, 3)])
    assert.equal((await t.req('DELETE', `/api/admin/fragrances/${z.id}`)).status, 200)
    const o = (await t.req('GET', '/api/admin/orders')).data.orders.find((x) => x.reference === r.data.reference)
    assert.deepEqual(o.items, [{ name: 'Later', brand: 'Gone', size: 2, cap: null, qty: 3, price: 123 }])
    assert.equal(o.subtotal, 369)
    assert.equal(o.discount, 61)
    assert.equal(o.total, 308)
    assert.equal((await order([line(z)])).status, 409)
  })
})

describe('database constraints', () => {
  test('foreign keys are on and enforced; caps hold below the API', async () => {
    const t = await start()
    try {
      assert.equal(t.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1)
      assert.throws(() => t.db.prepare(`INSERT INTO order_items (order_id, name, brand, size, cap, qty, price) VALUES (999, 'a', 'b', 2, 'gold', 1, 10)`).run(), /FOREIGN KEY/)
      const oid = Number(t.db.prepare(`INSERT INTO orders (reference, idem_key, payload_hash, name, mobile, method, total, created_at) VALUES ('R', 'k', 'h', 'n', '1234567', 'meetup', 1, 'x')`).run().lastInsertRowid)
      const ins = (cap) => t.db.prepare(`INSERT INTO order_items (order_id, name, brand, size, cap, qty, price) VALUES (?, 'a', 'b', 10, ?, 1, 10)`).run(oid, cap)
      for (const ok of [null, 'silver', 'gold', 'black', 'midnight']) ins(ok)
      assert.throws(() => ins('bronze'), /CHECK/)
      const f = await loggedIn()
      await f.close()
      assert.throws(() => t.db.prepare(`INSERT INTO fragrances (slug, brand, name, description, created_at, updated_at) VALUES ('s', 'b', 'n', ?, 'x', 'x')`).run('d'.repeat(2001)), /CHECK/)
      assert.throws(() => t.db.prepare(`INSERT INTO fragrances (slug, brand, name, price_2, created_at, updated_at) VALUES ('s2', 'b', 'n', 0, 'x', 'x')`).run(), /CHECK/)
      t.db.prepare(`INSERT INTO fragrances (slug, brand, name, created_at, updated_at) VALUES ('same', 'b', 'n', 'x', 'x')`).run()
      assert.throws(() => t.db.prepare(`INSERT INTO fragrances (slug, brand, name, created_at, updated_at) VALUES ('same', 'b', 'n', 'x', 'x')`).run(), /UNIQUE/)
    } finally { await t.close() }
  })
})

describe('settings', () => {
  let t
  before(async () => { t = await loggedIn() })
  after(() => t.close())

  test('empty by default, saved by admin, visible publicly', async () => {
    const empty = await t.req('GET', '/api/settings', { cookie: '' })
    assert.deepEqual(empty.data, { contact: { facebook: '', instagram: '', phone: '', email: '' }, faq: [] })
    const body = { contact: { facebook: 'https://facebook.com/vessl', instagram: '', phone: '0917 000 0000', email: 'hi@example.com' },
      faq: [{ q: 'How do I order?', a: 'Pick a size.' }, { q: '', a: '' }] }
    const put = await t.req('PUT', '/api/admin/settings', { json: body })
    assert.equal(put.status, 200)
    assert.equal(put.data.faq.length, 1)
    const pub = await t.req('GET', '/api/settings', { cookie: '' })
    assert.deepEqual(pub.data, put.data)
    assert.equal(pub.data.contact.facebook, 'https://facebook.com/vessl')
  })

  test('rejects script links, half-filled FAQ entries and oversize text', async () => {
    const put = (json) => t.req('PUT', '/api/admin/settings', { json })
    assert.ok((await put({ contact: { facebook: 'javascript:alert(1)' } })).data.fields.facebook)
    assert.ok((await put({ contact: { instagram: 'not a url' } })).data.fields.instagram)
    assert.ok((await put({ contact: { email: 'nope' } })).data.fields.email)
    assert.ok((await put({ contact: { phone: '1'.repeat(31) } })).data.fields.phone)
    assert.ok((await put({ faq: [{ q: 'Only a question', a: '' }] })).data.fields.faq)
    assert.ok((await put({ faq: [{ q: 'q'.repeat(201), a: 'a' }] })).data.fields.faq)
    assert.ok((await put({ faq: [{ q: 'q', a: 'a'.repeat(2001) }] })).data.fields.faq)
    assert.ok((await put({ faq: Array(31).fill({ q: 'q', a: 'a' }) })).data.fields.faq)
    assert.equal((await put({ contact: { phone: 5 } })).status, 400)
    assert.equal((await put({ faq: 'x' })).status, 400)
  })
})
