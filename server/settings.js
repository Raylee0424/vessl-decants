import express from 'express'
import { getSetting, putSetting } from './db.js'
import { bodyObject, clean, fieldErrors, isPlainObject } from './http.js'

const EMPTY = { contact: { facebook: '', instagram: '', phone: '', email: '' }, faq: [] }
const KEY = 'site'

export function readSettings(db) {
  const raw = getSetting(db, KEY)
  if (!raw) return structuredClone(EMPTY)
  const v = JSON.parse(raw)
  return { contact: { ...EMPTY.contact, ...v.contact }, faq: v.faq ?? [] }
}

function httpsUrl(s) {
  try {
    const u = new URL(s)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

function parseSettings(body) {
  const errs = fieldErrors()
  const c = isPlainObject(body.contact) ? body.contact : {}
  const contact = {}
  for (const [key, label, max] of [['facebook', 'Facebook link', 200], ['instagram', 'Instagram link', 200], ['phone', 'Phone', 30], ['email', 'Email', 120]]) {
    const raw = c[key] ?? ''
    const s = clean(raw)
    if (s === null) { errs.add(key, `${label} must be text.`); contact[key] = ''; continue }
    if (s.length > max) errs.add(key, `${label} must be ${max} characters or fewer.`)
    // Links are rendered as anchors, so only web links are accepted.
    if ((key === 'facebook' || key === 'instagram') && s && !httpsUrl(s)) errs.add(key, `${label} must start with https://.`)
    if (key === 'email' && s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) errs.add(key, 'Enter a valid email address.')
    contact[key] = s
  }
  const faq = []
  if (body.faq !== undefined && !Array.isArray(body.faq)) errs.add('faq', 'FAQ must be a list.')
  else if ((body.faq ?? []).length > 30) errs.add('faq', 'Keep the FAQ to 30 entries or fewer.')
  else {
    for (const item of body.faq ?? []) {
      const q = clean(item?.q ?? '')
      const a = clean(item?.a ?? '', { multiline: true })
      if (q === null || a === null) { errs.add('faq', 'Each FAQ entry needs a question and an answer.'); break }
      if (!q && !a) continue
      if (!q || !a) { errs.add('faq', 'Each FAQ entry needs both a question and an answer.'); break }
      if (q.length > 200 || a.length > 2000) { errs.add('faq', 'Questions can be 200 characters and answers 2,000.'); break }
      faq.push({ q, a })
    }
  }
  errs.check()
  return { contact, faq }
}

export function publicSettingsRouter(db) {
  const router = express.Router()
  router.get('/settings', (req, res) => res.json(readSettings(db)))
  return router
}

export function adminSettingsRouter(db) {
  const router = express.Router()
  router.put('/settings', (req, res) => {
    const s = parseSettings(bodyObject(req))
    putSetting(db, KEY, JSON.stringify(s))
    res.json(s)
  })
  return router
}
