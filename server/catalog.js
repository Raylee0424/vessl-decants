import express from 'express'
import { CONCENTRATIONS, FAMILIES, SEASONS, SIZES } from '../shared/constants.js'
import { parseFragranticaUrl } from '../shared/fragrantica.js'
import { tx } from './db.js'
import { HttpError, bodyObject, clean, fieldErrors, isPlainObject, parseId } from './http.js'
import { scanCard } from './scan.js'
import { MAX_UPLOAD, processImage, removeImageFile, writeImage } from './images.js'

const bool = (n) => n === 1

export function serialize(row, admin = false) {
  const out = {
    id: row.id,
    slug: row.slug,
    brand: row.brand,
    name: row.name,
    concentration: row.concentration,
    family: row.family,
    seasons: JSON.parse(row.seasons),
    notes: { top: [], heart: [], base: [], general: [], ...JSON.parse(row.notes) },
    profile: JSON.parse(row.profile),
    longevity: row.longevity,
    sillage: row.sillage,
    description: row.description,
    image: row.image,
    prices: { 2: row.price_2, 5: row.price_5, 10: row.price_10 },
    inStock: bool(row.in_stock),
    featured: bool(row.featured),
  }
  if (admin) {
    out.fragranticaUrl = row.fragrantica_url
    out.published = bool(row.published)
    out.createdAt = row.created_at
    out.updatedAt = row.updated_at
  }
  return out
}

const hasPrice = (row) => row.price_2 != null || row.price_5 != null || row.price_10 != null

export function makeSlug(brand, name) {
  const base = `${brand} ${name}`
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')
  return base || 'fragrance'
}

function uniqueSlug(db, brand, name) {
  const base = makeSlug(brand, name)
  let slug = base
  for (let i = 2; db.prepare('SELECT 1 FROM fragrances WHERE slug = ?').get(slug); i++) slug = `${base}-${i}`
  return slug
}

function parseStringList(v, errs, key, label) {
  if (v === undefined) return []
  if (!Array.isArray(v) || v.length > 12) {
    errs.add(key, `${label} must be a list of up to 12 items.`)
    return []
  }
  const out = []
  for (const item of v) {
    const s = clean(item)
    if (s === null || s.length > 60) {
      errs.add(key, `Each item in ${label.toLowerCase()} must be text of 60 characters or fewer.`)
      return []
    }
    if (s) out.push(s)
  }
  return out
}

function parseRating(v, errs, key, label) {
  if (v === undefined || v === null || v === '') return null
  if (!Number.isInteger(v) || v < 1 || v > 5) {
    errs.add(key, `${label} must be a whole number from 1 to 5.`)
    return null
  }
  return v
}

const EMPTY_PROFILE = { accords: [], longevity: '', sillage: '', day: null, seasonLevels: null }
const isPercent = (n) => Number.isInteger(n) && n >= 0 && n <= 100

function parseProfile(v, errs) {
  if (!isPlainObject(v)) { errs.add('profile', 'The fragrance profile is not valid.'); return EMPTY_PROFILE }
  const out = { ...EMPTY_PROFILE, accords: [] }
  if (v.accords !== undefined && (!Array.isArray(v.accords) || v.accords.length > 12)) errs.add('profile', 'Add up to 12 accords.')
  else for (const a of v.accords ?? []) {
    const name = isPlainObject(a) ? clean(a.name) : null
    if (!name || name.length > 40 || !isPercent(a.strength) || a.strength < 1) {
      errs.add('profile', 'Each accord needs a name of 40 characters or fewer and a strength from 1 to 100.')
      break
    }
    out.accords.push({ name, strength: a.strength })
  }
  for (const key of ['longevity', 'sillage']) {
    const s = clean(v[key] ?? '')
    if (s === null || s.length > 20) errs.add('profile', 'Longevity and sillage must be 20 characters or fewer.')
    else out[key] = s
  }
  if (v.day !== undefined && v.day !== null) {
    if (isPercent(v.day)) out.day = v.day
    else errs.add('profile', 'Day must be a whole number from 0 to 100.')
  }
  if (v.seasonLevels !== undefined && v.seasonLevels !== null) {
    const l = v.seasonLevels
    if (isPlainObject(l) && SEASONS.every((s) => isPercent(l[s]))) out.seasonLevels = Object.fromEntries(SEASONS.map((s) => [s, l[s]]))
    else errs.add('profile', 'Give every season a whole number from 0 to 100.')
  }
  return out
}

function parsePrice(v, errs, size) {
  if (v === undefined || v === null || v === '') return null
  const n = typeof v === 'string' && /^\d{1,7}$/.test(v.trim()) ? Number(v) : v
  if (!Number.isInteger(n) || n < 1 || n > 1000000) {
    errs.add('prices', `The ${size} ml price must be a whole number from 1 to 1,000,000.`)
    return null
  }
  return n
}

// Validates a full fragrance body. Toggles missing from the body keep their current value.
function parseFragrance(body, current) {
  const errs = fieldErrors()
  const out = {}
  const text = (key, label, max, { required = false, multiline = false } = {}) => {
    const raw = body[key]
    if (raw === undefined || raw === null) {
      if (required) errs.add(key, `${label} is required.`)
      return ''
    }
    const s = clean(raw, { multiline })
    if (s === null) { errs.add(key, `${label} must be text.`); return '' }
    if (required && !s) errs.add(key, `${label} is required.`)
    if (s.length > max) { errs.add(key, `${label} must be ${max} characters or fewer.`); return '' }
    return s
  }
  out.brand = text('brand', 'Brand', 100, { required: true })
  out.name = text('name', 'Name', 100, { required: true })
  out.description = text('description', 'Description', 2000, { multiline: true })

  const oneOf = (key, label, list) => {
    const v = body[key] ?? ''
    if (v !== '' && !list.includes(v)) { errs.add(key, `${label} must be one of ${list.join(', ')}.`); return '' }
    return v
  }
  out.concentration = oneOf('concentration', 'Concentration', CONCENTRATIONS)
  out.family = oneOf('family', 'Family', FAMILIES)

  let seasons = []
  if (body.seasons !== undefined) {
    if (!Array.isArray(body.seasons) || body.seasons.some((s) => !SEASONS.includes(s))) {
      errs.add('seasons', `Seasons must be from ${SEASONS.join(', ')}.`)
    } else seasons = SEASONS.filter((s) => body.seasons.includes(s))
  }
  out.seasons = seasons

  const n = body.notes === undefined ? {} : body.notes
  if (!isPlainObject(n)) errs.add('notes', 'Notes must have top, heart and base lists.')
  const notes = isPlainObject(n) ? n : {}
  out.notes = {
    top: parseStringList(notes.top, errs, 'notes', 'Top notes'),
    heart: parseStringList(notes.heart, errs, 'notes', 'Heart notes'),
    base: parseStringList(notes.base, errs, 'notes', 'Base notes'),
    general: parseStringList(notes.general, errs, 'notes', 'Other notes'),
  }
  out.profile = body.profile === undefined ? (current?.profile ?? JSON.stringify(EMPTY_PROFILE)) : JSON.stringify(parseProfile(body.profile, errs))
  out.longevity = parseRating(body.longevity, errs, 'longevity', 'Longevity')
  out.sillage = parseRating(body.sillage, errs, 'sillage', 'Sillage')

  const prices = body.prices === undefined ? {} : body.prices
  if (!isPlainObject(prices)) errs.add('prices', 'Prices must list the 2, 5 and 10 ml prices.')
  const pr = isPlainObject(prices) ? prices : {}
  for (const s of SIZES) out[`price_${s}`] = parsePrice(pr[s], errs, s)

  let url = ''
  if (body.fragranticaUrl !== undefined && body.fragranticaUrl !== null && body.fragranticaUrl !== '') {
    const raw = clean(body.fragranticaUrl)
    const parsed = raw && raw.length <= 300 ? parseFragranticaUrl(raw) : null
    if (!parsed) errs.add('fragranticaUrl', 'Use a Fragrantica perfume link, or leave this blank.')
    else url = parsed.url
  }
  out.fragrantica_url = url

  const flag = (key, label, fallback) => {
    if (body[key] === undefined) return fallback
    if (typeof body[key] !== 'boolean') { errs.add(key, `${label} must be true or false.`); return fallback }
    return body[key] ? 1 : 0
  }
  out.in_stock = flag('inStock', 'In stock', current ? current.in_stock : 1)
  out.featured = flag('featured', 'Featured', current ? current.featured : 0)
  out.published = flag('published', 'Published', current ? current.published : 0)
  errs.check()
  return out
}

function assertPublishable(image, row) {
  if (!image) throw new HttpError(400, 'Add an image before publishing.', { fields: { image: 'Add an image before publishing.' } })
  if (!hasPrice(row)) throw new HttpError(400, 'Add at least one price before publishing.', { fields: { prices: 'Add at least one price before publishing.' } })
}

export function publicRouter(db) {
  const router = express.Router()
  router.get('/fragrances', (req, res) => {
    const rows = db.prepare('SELECT * FROM fragrances WHERE published = 1 ORDER BY featured DESC, id DESC').all()
    res.json({ fragrances: rows.map((r) => serialize(r)) })
  })
  return router
}

export function adminRouter(db, uploadsDir) {
  const router = express.Router()
  const find = (id) => db.prepare('SELECT * FROM fragrances WHERE id = ?').get(id)
  const must = (id) => {
    const row = find(id)
    if (!row) throw new HttpError(404, 'That fragrance does not exist.')
    return row
  }
  const now = () => new Date().toISOString()

  router.get('/fragrances', (req, res) => {
    const rows = db.prepare('SELECT * FROM fragrances ORDER BY id DESC').all()
    res.json({ fragrances: rows.map((r) => serialize(r, true)) })
  })

  router.get('/fragrances/:id', (req, res) => {
    res.json({ fragrance: serialize(must(parseId(req.params.id)), true) })
  })

  router.post('/fragrances', (req, res) => {
    const f = parseFragrance(bodyObject(req), null)
    const id = tx(db, () => {
      if (f.published) assertPublishable(null, f)
      const t = now()
      const info = db
        .prepare(
          `INSERT INTO fragrances (slug, brand, name, concentration, family, seasons, notes, longevity, sillage, description,
             price_2, price_5, price_10, in_stock, featured, published, fragrantica_url, created_at, updated_at, profile)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(uniqueSlug(db, f.brand, f.name), f.brand, f.name, f.concentration, f.family, JSON.stringify(f.seasons), JSON.stringify(f.notes),
          f.longevity, f.sillage, f.description, f.price_2, f.price_5, f.price_10, f.in_stock, f.featured, 0, f.fragrantica_url, t, t, f.profile)
      return Number(info.lastInsertRowid)
    })
    res.status(201).json({ fragrance: serialize(find(id), true) })
  })

  router.put('/fragrances/:id', (req, res) => {
    const id = parseId(req.params.id)
    const body = bodyObject(req)
    tx(db, () => {
      const cur = must(id)
      const f = parseFragrance(body, cur)
      if (f.published) assertPublishable(cur.image, f)
      db.prepare(
        `UPDATE fragrances SET brand=?, name=?, concentration=?, family=?, seasons=?, notes=?, longevity=?, sillage=?, description=?,
           price_2=?, price_5=?, price_10=?, in_stock=?, featured=?, published=?, fragrantica_url=?, updated_at=?, profile=? WHERE id=?`,
      ).run(f.brand, f.name, f.concentration, f.family, JSON.stringify(f.seasons), JSON.stringify(f.notes), f.longevity, f.sillage,
        f.description, f.price_2, f.price_5, f.price_10, f.in_stock, f.featured, f.published, f.fragrantica_url, now(), f.profile, id)
    })
    res.json({ fragrance: serialize(find(id), true) })
  })

  router.patch('/fragrances/:id', (req, res) => {
    const id = parseId(req.params.id)
    const body = bodyObject(req)
    const errs = fieldErrors()
    const cols = { inStock: 'in_stock', published: 'published', featured: 'featured' }
    const sets = []
    for (const [key, col] of Object.entries(cols)) {
      if (body[key] === undefined) continue
      if (typeof body[key] !== 'boolean') errs.add(key, 'Must be true or false.')
      else sets.push([col, body[key] ? 1 : 0])
    }
    if (!sets.length) errs.add('body', 'Send inStock, published or featured.')
    errs.check()
    tx(db, () => {
      const cur = must(id)
      const next = { ...cur, ...Object.fromEntries(sets) }
      if (next.published) assertPublishable(cur.image, cur)
      db.prepare(`UPDATE fragrances SET ${sets.map(([c]) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
        .run(...sets.map(([, v]) => v), now(), id)
    })
    res.json({ fragrance: serialize(find(id), true) })
  })

  router.delete('/fragrances/:id', (req, res) => {
    const id = parseId(req.params.id)
    const cur = must(id)
    db.prepare('DELETE FROM fragrances WHERE id = ?').run(id)
    removeImageFile(uploadsDir, cur.image)
    res.json({ ok: true })
  })

  // Reads a card into a draft for the owner to review. Nothing is stored.
  router.post('/scan', express.raw({ type: () => true, limit: MAX_UPLOAD }), async (req, res) => {
    res.json(await scanCard(req.body))
  })

  router.put('/fragrances/:id/image', express.raw({ type: () => true, limit: MAX_UPLOAD }), async (req, res) => {
    const id = parseId(req.params.id)
    must(id)
    const data = await processImage(req.body)
    const saved = writeImage(uploadsDir, data)
    let old
    try {
      tx(db, () => {
        old = must(id).image
        db.prepare('UPDATE fragrances SET image = ?, updated_at = ? WHERE id = ?').run(saved.url, now(), id)
      })
    } catch (err) {
      removeImageFile(uploadsDir, saved.url)
      throw err
    }
    if (old) removeImageFile(uploadsDir, old)
    res.json({ fragrance: serialize(find(id), true) })
  })

  router.delete('/fragrances/:id/image', (req, res) => {
    const id = parseId(req.params.id)
    const cur = must(id)
    if (cur.published) throw new HttpError(400, 'Unpublish the fragrance before removing its image.')
    db.prepare('UPDATE fragrances SET image = NULL, updated_at = ? WHERE id = ?').run(now(), id)
    removeImageFile(uploadsDir, cur.image)
    res.json({ fragrance: serialize(find(id), true) })
  })

  return router
}
