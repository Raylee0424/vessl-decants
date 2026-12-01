import path from 'node:path'
import { createApp } from './app.js'

function parseTrustProxy(v) {
  if (!v) return false
  if (v === 'true' || v === '1') return 1
  if (/^\d+$/.test(v)) return Number(v)
  if (v === 'false' || v === '0') return false
  return v
}

const production = process.env.NODE_ENV === 'production'
const dataDir = path.resolve(process.env.DATA_DIR || './data')
const port = Number(process.env.PORT || 3001)
const host = process.env.HOST || '127.0.0.1'

const app = createApp({
  dataDir,
  production,
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  publicOrigin: process.env.PUBLIC_ORIGIN || '',
})

const server = app.listen(port, host, () => {
  console.log(`Vessl Decants API listening on http://${host}:${server.address().port} (${production ? 'production' : 'development'})`)
})

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => {
      app.locals.close()
      process.exit(0)
    })
    setTimeout(() => process.exit(0), 3000).unref()
  })
}
