import crypto from 'node:crypto'
import express from 'express'
import { BOTTLE_COLORS, COLOR_SIZE, MAX_QTY, ORDER_STATUSES, SIZES } from '../shared/constants.js'
import { promo } from '../shared/promo.js'
import { tx } from './db.js'
import { HttpError, bodyObject, clean, fieldErrors, isPlainObject, parseId } from './http.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

// 12 random characters from 32 symbols: 60 bits, drawn from the OS random source.
function newReference() {
  const bytes = crypto.randomBytes(12)
  let s = ''
  for (const b of bytes) s += ALPHABET[b & 31]
  return `VD-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`
}

function parseOrder(body) {
  const errs = fieldErrors()
  const out = {}
  const text = (key, label, max, { required = false, multiline = false } = {}) => {
    const raw = body[key]
    if (raw === undefined || raw === null || raw === '') {
      if (required) errs.add(key, `${label} is required.`)
      return ''
    }
    const s = clean(raw, { multiline })
    if (s === null) { errs.add(key, `${label} must be text.`); return '' }
    if (required && !s) errs.add(key, `${label} is required.`)
    if (s.length > max) { errs.add(key, `${label} must be ${max} characters or fewer.`); return '' }
    return s
  }
  if (typeof body.key !== 'string' || !UUID.test(body.key)) errs.add('key', 'The order key must be a UUID.')
  out.key = typeof body.key === 'string' ? body.key.toLowerCase() : ''
  out.name = text('name', 'Name', 100, { required: true })
  out.mobile = text('mobile', 'Mobile number', 30, { required: true })
  if (out.mobile && (!/^[+()\d\s.-]+$/.test(out.mobile) || out.mobile.replace(/\D/g, '').length < 7)) {
    errs.add('mobile', 'Enter a valid mobile number.')
  }
  out.email = text('email', 'Email', 120)
  if (out.email && !EMAIL.test(out.email)) errs.add('email', 'Enter a valid email address.')
  if (body.method !== 'delivery' && body.method !== 'meetup') errs.add('method', 'Choose delivery or meetup.')
  out.method = body.method
  out.address = text('address', 'Address', 300, { required: body.method === 'delivery', multiline: true })
  out.meetupPlace = text('meetupPlace', 'Meetup place', 200, { required: body.method === 'meetup' })
  out.note = text('note', 'Note', 500, { multiline: true })
  if (out.method === 'delivery') out.meetupPlace = ''
  if (out.method === 'meetup') out.address = ''

  const lines = new Map()
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30) {
    errs.add('items', 'Add between 1 and 30 items.')
  } else {
    for (const it of body.items) {
      const colorOk = isPlainObject(it) && (it.size === COLOR_SIZE ? BOTTLE_COLORS.includes(it.cap) : (it.cap === undefined || it.cap === null))
      if (!isPlainObject(it) || !Number.isInteger(it.fragranceId) || it.fragranceId < 1 || !SIZES.includes(it.size) ||
          !colorOk || !Number.isInteger(it.qty) || it.qty < 1 || it.qty > MAX_QTY) {
        errs.add('items', `Each item needs a fragrance, a size of ${SIZES.join(', ')} ml, a quantity from 1 to ${MAX_QTY}, and a bottle color (${BOTTLE_COLORS.join(', ')}) only for ${COLOR_SIZE} ml.`)
        break
      }
      const cap = it.size === COLOR_SIZE ? it.cap : null
      const k = `${it.fragranceId}:${it.size}:${cap ?? ''}`
      const qty = (lines.get(k)?.qty ?? 0) + it.qty
      if (qty > MAX_QTY) { errs.add('items', `You can order at most ${MAX_QTY} of one item.`); break }
      lines.set(k, { fragranceId: it.fragranceId, size: it.size, cap, qty })
    }
  }
  errs.check()
  out.items = [...lines.values()].sort((a, b) => a.fragranceId - b.fragranceId || a.size - b.size || (a.cap ?? '').localeCompare(b.cap ?? ''))
  return out
}

const hashOf = (o) => {
  const { key, ...rest } = o
  return crypto.createHash('sha256').update(JSON.stringify(rest)).digest('hex')
}

export function publicOrderRouter(db) {
  const router = express.Router()
  router.post('/orders', (req, res) => {
    const o = parseOrder(bodyObject(req))
    const hash = hashOf(o)
    const result = tx(db, () => {
      const existing = db.prepare('SELECT reference, total, discount, payload_hash FROM orders WHERE idem_key = ?').get(o.key)
      if (existing) {
        if (existing.payload_hash !== hash) {
          throw new HttpError(409, 'This order key was already used for a different order. Start a new order.')
        }
        return { status: 200, reference: existing.reference, total: existing.total, subtotal: existing.total + existing.discount, discount: existing.discount }
      }
      const get = db.prepare('SELECT * FROM fragrances WHERE id = ?')
      const unavailable = []
      const lines = []
      for (const it of o.items) {
        const f = get.get(it.fragranceId)
        const price = f && f.published === 1 && f.in_stock === 1 ? f[`price_${it.size}`] : null
        if (price == null) unavailable.push({ fragranceId: it.fragranceId, size: it.size })
        else lines.push({ ...it, name: f.name, brand: f.brand, price })
      }
      if (unavailable.length) {
        throw new HttpError(409, 'Some items are no longer available.', { unavailable })
      }
      const { subtotal, discount, total } = promo(lines)
      let reference
      let orderId
      for (let attempt = 0; ; attempt++) {
        reference = newReference()
        try {
          const info = db
            .prepare(`INSERT INTO orders (reference, idem_key, payload_hash, name, mobile, email, method, address, meetup_place, note, total, discount, created_at)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(reference, o.key, hash, o.name, o.mobile, o.email, o.method, o.address, o.meetupPlace, o.note, total, discount, new Date().toISOString())
          orderId = Number(info.lastInsertRowid)
          break
        } catch (err) {
          if (attempt < 5 && /UNIQUE constraint failed: orders\.reference/.test(String(err.message))) continue
          throw err
        }
      }
      const ins = db.prepare('INSERT INTO order_items (order_id, fragrance_id, name, brand, size, cap, qty, price) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      for (const l of lines) ins.run(orderId, l.fragranceId, l.name, l.brand, l.size, l.cap, l.qty, l.price)
      return { status: 201, reference, total, subtotal, discount }
    })
    res.status(result.status).json({ reference: result.reference, total: result.total, subtotal: result.subtotal, discount: result.discount })
  })
  return router
}

function serializeOrder(row, items) {
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    name: row.name,
    mobile: row.mobile,
    email: row.email,
    method: row.method,
    address: row.address,
    meetupPlace: row.meetup_place,
    note: row.note,
    total: row.total,
    discount: row.discount,
    subtotal: row.total + row.discount,
    createdAt: row.created_at,
    items: items.map((i) => ({ name: i.name, brand: i.brand, size: i.size, cap: i.cap ?? null, qty: i.qty, price: i.price })),
  }
}

export function adminOrderRouter(db) {
  const router = express.Router()
  const itemsFor = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id')

  router.get('/orders', (req, res) => {
    const { status } = req.query
    if (status !== undefined && (typeof status !== 'string' || (status !== '' && !ORDER_STATUSES.includes(status)))) {
      throw new HttpError(400, `Status must be one of ${ORDER_STATUSES.join(', ')}.`)
    }
    const rows = status
      ? db.prepare('SELECT * FROM orders WHERE status = ? ORDER BY id DESC').all(status)
      : db.prepare('SELECT * FROM orders ORDER BY id DESC').all()
    res.json({ orders: rows.map((r) => serializeOrder(r, itemsFor.all(r.id))) })
  })

  router.patch('/orders/:id', (req, res) => {
    const id = parseId(req.params.id)
    const { status } = bodyObject(req)
    if (!ORDER_STATUSES.includes(status)) {
      throw new HttpError(400, `Status must be one of ${ORDER_STATUSES.join(', ')}.`, { fields: { status: 'Choose a valid status.' } })
    }
    const info = db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, id)
    if (!info.changes) throw new HttpError(404, 'That order does not exist.')
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id)
    res.json({ order: serializeOrder(row, itemsFor.all(id)) })
  })
  return router
}
