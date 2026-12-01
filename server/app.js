import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { authRouter, originCheck, requireAuth } from './auth.js'
import { adminRouter, publicRouter } from './catalog.js'
import { openDb } from './db.js'
import { HttpError, Limiter, limitMiddleware } from './http.js'
import { adminOrderRouter, publicOrderRouter } from './orders.js'
import { adminSettingsRouter, publicSettingsRouter } from './settings.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const IMAGE_ROUTE = /^\/api\/admin\/fragrances\/\d+\/image\/?$/i
const RESERVED = /^\/(api|uploads)(\/|$)/i

// The Vite build uses self-hosted fonts and external scripts and styles. blob: and data: images
// cover upload previews. style-src-attr allows React style props only.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

/**
 * Builds the Express app. Nothing listens here, so tests can bind port 0.
 * @param {object} opts
 * @param {string} opts.dataDir  holds vessl.db and uploads/
 * @param {boolean} [opts.production]
 * @param {boolean|number|string} [opts.trustProxy]  passed to Express "trust proxy"; false ignores X-Forwarded-*
 * @param {string} [opts.publicOrigin]  the one allowed origin for admin writes, for example https://shop.example
 * @param {string} [opts.distDir]  built frontend, served when it exists
 * @param {object} [opts.limits]
 */
export function createApp(opts = {}) {
  const { dataDir, production = false, trustProxy = false, publicOrigin = '', distDir = path.join(ROOT, 'dist'), limits = {}, quiet = false } = opts
  if (!dataDir || typeof dataDir !== 'string') throw new Error('createApp needs a dataDir.')
  const dataPath = path.resolve(dataDir)
  const uploadsDir = path.join(dataPath, 'uploads')
  fs.mkdirSync(uploadsDir, { recursive: true })
  const db = openDb(dataPath)

  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', trustProxy)
  app.locals.db = db
  app.locals.dataDir = dataPath
  app.locals.close = () => db.close()

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
    })
    if (production && req.secure) res.set('Strict-Transport-Security', 'max-age=15552000')
    next()
  })

  const orderLimit = new Limiter(limits.ordersMax ?? 20, limits.ordersWindowMs ?? 60 * 60 * 1000)
  const jsonBody = express.json({ limit: '100kb' })
  const originOpts = { production, publicOrigin }

  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (IMAGE_ROUTE.test(req.originalUrl.split('?')[0])) return next()
    jsonBody(req, res, next)
  })

  app.use('/api', publicRouter(db), publicSettingsRouter(db))
  app.post('/api/orders', limitMiddleware(orderLimit, 'Too many orders from this connection. Try again later.'))
  app.use('/api', publicOrderRouter(db))

  const admin = express.Router()
  admin.use(originCheck(originOpts))
  admin.use(authRouter(db, { production, limits }))
  admin.use(requireAuth(db))
  admin.use(adminRouter(db, uploadsDir), adminOrderRouter(db), adminSettingsRouter(db))
  app.use('/api/admin', admin)

  app.use('/api', () => {
    throw new HttpError(404, 'Not found.')
  })

  app.use(
    '/uploads',
    express.static(uploadsDir, { index: false, dotfiles: 'ignore', maxAge: '365d', immutable: true, fallthrough: true }),
  )

  const indexFile = path.join(path.resolve(distDir), 'index.html')
  if (fs.existsSync(indexFile)) {
    app.use(express.static(path.resolve(distDir), { index: false, setHeaders(res, file) {
      // Only Vite's hashed files never change under the same name.
      const hashed = path.relative(path.resolve(distDir), file).startsWith(`assets${path.sep}`)
      res.set('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache')
    } }))
  }

  app.use((req, res) => {
    const pathname = req.path
    const lastSegment = pathname.split('/').pop()
    const spa =
      (req.method === 'GET' || req.method === 'HEAD') &&
      !RESERVED.test(pathname) &&
      !/^\/assets(\/|$)/i.test(pathname) &&
      !lastSegment.includes('.') &&
      fs.existsSync(indexFile)
    if (spa) {
      res.set('Cache-Control', 'no-cache')
      return res.sendFile(indexFile)
    }
    if (RESERVED.test(pathname) && /^\/api(\/|$)/i.test(pathname)) return res.status(404).json({ error: 'Not found.' })
    res.status(404).type('text/plain').send('Not found')
  })

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    let status = 500
    let body = { error: 'Something went wrong on our side. Try again.' }
    if (err instanceof HttpError) {
      status = err.status
      body = { error: err.message, ...err.extra }
    } else if (err?.type === 'entity.too.large') {
      status = 413
      body = { error: 'That request is too large.' }
    } else if (err?.type === 'entity.parse.failed') {
      status = 400
      body = { error: 'Send valid JSON.' }
    } else if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500) {
      status = err.status
      body = { error: 'The request could not be read.' }
    } else if (!quiet) {
      console.error(err)
    }
    if (!/^\/api(\/|$)/i.test(req.path)) return res.status(status).type('text/plain').send(body.error)
    res.status(status).json(body)
  })

  return app
}
