import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { createApp } from '../server/app.js'
import { setPassword } from '../server/auth.js'

export const PASSWORD = 'correct horse battery staple'

export async function start(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vessl-test-'))
  const dataDir = path.join(dir, 'data')
  const app = createApp({ dataDir, quiet: true, distDir: path.join(dir, 'no-dist'), limits: { ordersMax: 1000, loginMax: 50 }, ...opts })
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const port = server.address().port
  const base = `http://127.0.0.1:${port}`
  const ctx = {
    app, dir, dataDir, base, port, origin: base, db: app.locals.db, cookie: '',
    async close() {
      await new Promise((r) => { server.close(r); server.closeAllConnections?.() })
      app.locals.close()
      fs.rmSync(dir, { recursive: true, force: true })
    },
    // method, path, { json, raw, type, headers, cookie, origin }
    async req(method, p, o = {}) {
      const headers = { ...(o.headers || {}) }
      const origin = o.origin === undefined ? base : o.origin
      if (origin && method !== 'GET') headers.origin = origin
      const cookie = o.cookie === undefined ? ctx.cookie : o.cookie
      if (cookie) headers.cookie = cookie
      let body
      if (o.json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(o.json) }
      if (o.rawJson !== undefined) { headers['content-type'] = 'application/json'; body = o.rawJson }
      if (o.raw !== undefined) { headers['content-type'] = o.type || 'application/octet-stream'; body = o.raw }
      const res = await fetch(base + p, { method, headers, body, redirect: 'manual' })
      const text = await res.text()
      let data
      try { data = JSON.parse(text) } catch { data = text }
      return { status: res.status, headers: res.headers, data, text }
    },
    async login(password = PASSWORD, o = {}) {
      const r = await ctx.req('POST', '/api/admin/login', { json: { password }, ...o })
      const set = r.headers.get('set-cookie')
      if (r.status === 200 && set) ctx.cookie = set.split(';')[0]
      return r
    },
  }
  if (opts.password !== false) await setPassword(ctx.db, PASSWORD)
  return ctx
}

export async function loggedIn(opts) {
  const t = await start(opts)
  const r = await t.login()
  if (r.status !== 200) throw new Error('test login failed ' + r.status)
  return t
}

export const uuid = () => randomUUID()

export async function png(width = 40, height = 30, format = 'png') {
  const sharp = (await import('sharp')).default
  const img = sharp({ create: { width, height, channels: 3, background: { r: 200, g: 50, b: 50 } } })
  return img[format]().toBuffer()
}

// Creates a published, priced fragrance with an image through the admin API.
export async function makeFragrance(t, over = {}, { publish = true } = {}) {
  const body = { brand: 'Dior', name: 'Sauvage', concentration: 'EDP', family: 'Fresh', seasons: ['Summer'],
    notes: { top: ['Bergamot'], heart: ['Pepper'], base: ['Ambroxan'] }, prices: { 2: 300, 5: 650, 10: null }, ...over }
  const c = await t.req('POST', '/api/admin/fragrances', { json: body })
  if (c.status !== 201) throw new Error('create failed ' + c.text)
  const id = c.data.fragrance.id
  if (publish) {
    const u = await t.req('PUT', `/api/admin/fragrances/${id}/image`, { raw: await png(), type: 'image/png' })
    if (u.status !== 200) throw new Error('upload failed ' + u.text)
    const p = await t.req('PATCH', `/api/admin/fragrances/${id}`, { json: { published: true } })
    if (p.status !== 200) throw new Error('publish failed ' + p.text)
    return p.data.fragrance
  }
  return c.data.fragrance
}

export function orderBody(items, over = {}) {
  return { key: uuid(), name: 'Ana Cruz', mobile: '0917 123 4567', method: 'meetup', meetupPlace: 'Ayala MRT', items, ...over }
}
