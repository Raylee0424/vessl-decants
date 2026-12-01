import path from 'node:path'
import { setPassword, MIN_PASSWORD } from '../server/auth.js'
import { openDb } from '../server/db.js'

// Reads a line with echo off. Needs a terminal.
function ask(prompt) {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process
    if (!stdin.isTTY) return reject(new Error('Run this in a terminal so the password can be typed hidden.'))
    stdout.write(prompt)
    let buf = ''
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    const done = (fn, val) => {
      stdin.setRawMode(false)
      stdin.pause()
      stdin.removeListener('data', onData)
      stdout.write('\n')
      fn(val)
    }
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') return done(resolve, buf)
        if (ch === '\u0003') return done(reject, new Error('Cancelled.'))
        if (ch === '\u007f' || ch === '\b') buf = buf.slice(0, -1)
        else if (ch >= ' ') buf += ch
      }
    }
    stdin.on('data', onData)
  })
}

try {
  const dataDir = path.resolve(process.env.DATA_DIR || './data')
  const first = await ask(`New admin password (at least ${MIN_PASSWORD} characters): `)
  if (first.length < MIN_PASSWORD) throw new Error(`The password must be at least ${MIN_PASSWORD} characters.`)
  const second = await ask('Type it again: ')
  if (first !== second) throw new Error('The two entries do not match.')
  const db = openDb(dataDir)
  await setPassword(db, first)
  db.close()
  console.log(`Password saved in ${dataDir}. All admin sessions were signed out.`)
} catch (err) {
  console.error(err.message)
  process.exit(1)
}
