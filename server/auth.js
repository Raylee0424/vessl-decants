import crypto from 'node:crypto'
import { promisify } from 'node:util'
import { getSetting, putSetting, tx } from './db.js'
import { HttpError, Limiter, bodyObject } from './http.js'
import express from 'express'

const scrypt = promisify(crypto.scrypt)
const N = 32768
const R = 8
const P = 1
const KEYLEN = 64
const SCRYPT_OPTS = { N, r: R, p: P, maxmem: 128 * 1024 * 1024 }
const COOKIE = 'vd_session'
const SESSION_MS = 7 * 24 * 60 * 60 * 1000
export const MIN_PASSWORD = 12

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex')

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16)
  const key = await scrypt(password, salt, KEYLEN, SCRYPT_OPTS)
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`
}

const DUMMY = { salt: Buffer.alloc(16, 7), key: Buffer.alloc(KEYLEN, 9) }

// Always runs one scrypt, so a missing hash costs the same as a wrong password.
export async function verifyPassword(password, stored) {
  let salt = DUMMY.salt
  let expected = DUMMY.key
  let params = SCRYPT_OPTS
  let valid = false
  if (typeof stored === 'string') {
    const parts = stored.split('$')
    if (parts.length === 6 && parts[0] === 'scrypt') {
      const n = Number(parts[1])
      const r = Number(parts[2])
      const p = Number(parts[3])
      const s = Buffer.from(parts[4], 'base64')
      const k = Buffer.from(parts[5], 'base64')
      if (Number.isInteger(n) && Number.isInteger(r) && Number.isInteger(p) && k.length === KEYLEN && n <= 1 << 20) {
        salt = s
        expected = k
        params = { N: n, r, p, maxmem: 256 * 1024 * 1024 }
        valid = true
      }
    }
  }
  const actual = await scrypt(password, salt, KEYLEN, params)
  const same = crypto.timingSafeEqual(actual, expected)
  return valid && same
}

// Stores the hash and revokes every session.
export async function setPassword(db, password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    throw new Error(`Password must be at least ${MIN_PASSWORD} characters.`)
  }
  const hash = await hashPassword(password)
  tx(db, () => {
    putSetting(db, 'admin_password', hash)
    db.exec('DELETE FROM sessions')
  })
}

export const isConfigured = (db) => getSetting(db, 'admin_password') !== null

function parseCookies(header) {
  const out = {}
  if (typeof header !== 'string') return out
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim()
  }
  return out
}

function currentSession(db, req) {
  const token = parseCookies(req.headers.cookie)[COOKIE]
  if (!token || token.length > 200) return null
  const row = db.prepare('SELECT token_hash, expires_at FROM sessions WHERE token_hash = ?').get(sha256(token))
  if (!row) return null
  if (row.expires_at <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(row.token_hash)
    return null
  }
  return row
}

function cookieHeader(value, { production, maxAge }) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${production ? '; Secure' : ''}`
}

export function allowedOrigins(req, { production, publicOrigin }) {
  if (publicOrigin) return [publicOrigin]
  const list = [`${req.protocol}://${req.get('host')}`]
  if (!production) list.push('http://localhost:5173')
  return list
}

export function originCheck(opts) {
  return (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next()
    const origin = req.get('origin')
    if (!origin || !allowedOrigins(req, opts).includes(origin)) {
      throw new HttpError(403, 'This request came from an unexpected origin.')
    }
    next()
  }
}

export function requireAuth(db) {
  return (req, res, next) => {
    if (!currentSession(db, req)) throw new HttpError(401, 'Sign in to continue.')
    next()
  }
}

export function authRouter(db, { production, limits = {} }) {
  const router = express.Router()
  const failures = new Limiter(limits.loginMax ?? 5, limits.loginWindowMs ?? 15 * 60 * 1000)

  router.get('/session', (req, res) => {
    res.json({ authenticated: !!currentSession(db, req), configured: isConfigured(db) })
  })

  router.post('/login', async (req, res) => {
    if (production && !req.secure) throw new HttpError(403, 'Admin sign-in needs HTTPS.')
    const key = req.ip || 'unknown'
    if (failures.blocked(key)) {
      res.set('Retry-After', String(failures.retryAfter(key)))
      throw new HttpError(429, 'Too many failed attempts. Try again later.')
    }
    // Counted before the slow hash, so parallel guesses cannot slip past the limit.
    failures.hit(key)
    const { password } = bodyObject(req)
    const stored = getSetting(db, 'admin_password')
    const ok = typeof password === 'string' && password.length > 0 && password.length <= 500 && (await verifyPassword(password, stored))
    if (!ok) throw new HttpError(401, 'That password is not right.')
    failures.reset(key)
    const token = crypto.randomBytes(32).toString('base64url')
    const now = Date.now()
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now)
    db.prepare('INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)').run(sha256(token), now, now + SESSION_MS)
    res.set('Set-Cookie', cookieHeader(token, { production, maxAge: SESSION_MS / 1000 }))
    res.json({ ok: true })
  })

  router.post('/logout', (req, res) => {
    const token = parseCookies(req.headers.cookie)[COOKIE]
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token))
    res.set('Set-Cookie', cookieHeader('', { production, maxAge: 0 }))
    res.json({ ok: true })
  })

  return router
}
