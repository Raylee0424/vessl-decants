export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message)
    this.status = status
    this.extra = extra
  }
}

export function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

export function bodyObject(req) {
  if (!isPlainObject(req.body)) throw new HttpError(400, 'Send the request as a JSON object.')
  return req.body
}

// Collects field errors, then throws one 400 with all of them.
export function fieldErrors() {
  const fields = {}
  return {
    fields,
    add(key, message) {
      if (!fields[key]) fields[key] = message
    },
    check() {
      if (Object.keys(fields).length) {
        throw new HttpError(400, 'Check the fields and try again.', { fields })
      }
    },
  }
}

// Returns a trimmed string without control characters, or null when the value is not a string.
export function clean(v, { multiline = false } = {}) {
  if (typeof v !== 'string') return null
  let s = v.normalize('NFC')
  s = multiline ? s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '') : s.replace(/[\u0000-\u001f\u007f]/g, ' ')
  return s.trim()
}

export function parseId(raw) {
  if (!/^\d{1,12}$/.test(String(raw))) throw new HttpError(404, 'Not found.')
  return Number(raw)
}

export class Limiter {
  constructor(max, windowMs) {
    this.max = max
    this.windowMs = windowMs
    this.map = new Map()
  }
  entry(key) {
    const now = Date.now()
    if (this.map.size > 5000) {
      for (const [k, e] of this.map) if (e.reset <= now) this.map.delete(k)
    }
    let e = this.map.get(key)
    if (!e || e.reset <= now) {
      e = { count: 0, reset: now + this.windowMs }
      this.map.set(key, e)
    }
    return e
  }
  blocked(key) {
    return this.entry(key).count >= this.max
  }
  hit(key) {
    this.entry(key).count += 1
  }
  retryAfter(key) {
    return Math.max(1, Math.ceil((this.entry(key).reset - Date.now()) / 1000))
  }
  reset(key) {
    this.map.delete(key)
  }
}

export function limitMiddleware(limiter, message) {
  return (req, res, next) => {
    const key = req.ip || 'unknown'
    if (limiter.blocked(key)) {
      res.set('Retry-After', String(limiter.retryAfter(key)))
      throw new HttpError(429, message)
    }
    limiter.hit(key)
    next()
  }
}
