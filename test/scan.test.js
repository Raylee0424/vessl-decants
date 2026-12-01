import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import sharp from 'sharp'
import { openDb } from '../server/db.js'
import { matchAccord } from '../server/scan.js'
import { loggedIn, start } from './helpers.js'

// A drawn stand-in with the card's layout. No real card is stored in the repository.
function card({ shift = 0, accords = [['amber', '#b94d0e', 100], ['warm spicy', '#c8321e', 70], ['vanilla', '#fffdc2', 50]], day = 25, levels = [80, 0, 100, 45] } = {}) {
  const t = (x, y, s, size = 26, fill = '#444', weight = 400) => `<text x="${x}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${s}</text>`
  const r = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`
  const top = 194
  const prof = top + 35 + accords.length * 65 + 90 + shift
  const dy = prof + 159
  const se = dy + 185
  const seasons = [['Winter', 500, 35, '#5aa5e5'], ['Spring', 816, 35, '#a0dc66'], ['Summer', 500, 107, '#fbc13e'], ['Autumn', 816, 107, '#e7702f']]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200">${r(0, 0, 1200, 1200, '#fbf0e8')}
    ${t(60, 60, 'Sample', 56, '#222', 700)}${t(60, 98, 'Test House', 28)}${t(60, 127, 'for men', 22)}
    ${r(480, 157, 660, 1043, '#faf7f4')}${t(500, top + 9, 'main accords')}
    ${accords.map(([n, c, w], i) => r(500, top + 35 + i * 65, 6.2 * w, 55, c) + t(520, top + 71 + i * 65, n, 26, c === '#fffdc2' ? '#222' : '#fff')).join('')}
    ${t(500, prof + 9, 'fragrance profile')}${t(535, prof + 57, '8 h Longevity')}${t(850, prof + 57, 'Moderate Sillage')}
    ${t(500, dy + 9, 'day time')}${r(500, dy + 35, 620, 60, '#808085')}${r(500, dy + 35, 6.2 * day, 60, '#b4dafa')}
    ${t(500, se + 9, 'seasons')}${seasons.map(([n, x, o, c], i) => r(x, se + o, 304, 60, '#d1d5dc') + r(x, se + o, 3.04 * levels[i], 60, c) + t(x + 50, se + o + 38, n)).join('')}
    ${t(76, 770, 'notes', 22)}${t(76, 904, 'Vanilla')}${t(196, 904, 'Amber')}${t(316, 904, 'Pink')}${t(316, 931, 'Pepper')}
  </svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}
const near = (a, b) => assert.ok(Math.abs(a - b) <= 2, `${a} should be within 2 of ${b}`)

describe('card scanner', () => {
  let t
  before(async () => { t = await loggedIn() })
  after(() => t.close())
  const scan = (raw, o = {}) => t.req('POST', '/api/admin/scan', { raw, type: 'image/png', ...o })

  test('reads names, bars, profile, seasons and notes without storing anything', async () => {
    const r = await scan(await card())
    assert.equal(r.status, 200, r.text)
    const d = r.data.draft
    assert.deepEqual([d.name, d.brand], ['Sample', 'Test House'])
    assert.deepEqual(d.profile.accords.map((a) => a.name), ['Amber', 'Warm Spicy', 'Vanilla'])
    ;[100, 70, 50].forEach((v, i) => near(d.profile.accords[i].strength, v))
    assert.deepEqual([d.profile.longevity, d.profile.sillage], ['8 h', 'Moderate'])
    near(d.profile.day, 25)
    const l = d.profile.seasonLevels
    near(l.Winter, 80); near(l.Summer, 100); near(l.Fall, 45); assert.equal(l.Spring, 0)
    assert.deepEqual(d.seasons, ['Summer', 'Winter'])
    assert.deepEqual(d.notes.general, ['Vanilla', 'Amber', 'Pink Pepper'])
    assert.equal((await t.req('GET', '/api/admin/fragrances')).data.fragrances.length, 0)
  })

  test('follows the headings when the layout moves', async () => {
    const r = await scan(await card({ shift: 40, accords: [['woody', '#774414', 100], ['citrus', '#f9ff52', 90]], day: 100 }))
    assert.equal(r.status, 200, r.text)
    assert.equal(r.data.draft.profile.accords.length, 2)
    assert.equal(r.data.draft.profile.longevity, '8 h')
    assert.equal(r.data.draft.profile.day, 100)
  })

  test('day 0 is all night', async () => {
    assert.equal((await scan(await card({ day: 0 }))).data.draft.profile.day, 0)
  })

  test('refuses other pictures, other files, strangers and other origins', async () => {
    const plain = await sharp({ create: { width: 800, height: 800, channels: 3, background: '#ccc' } }).png().toBuffer()
    const wide = await sharp({ create: { width: 800, height: 100, channels: 3, background: '#ccc' } }).png().toBuffer()
    assert.equal((await scan(plain)).status, 400)
    assert.equal((await scan(wide)).status, 400)
    assert.equal((await scan(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).status, 415)
    assert.equal((await scan(plain, { origin: 'https://evil.example' })).status, 403)
    const out = await start()
    try { assert.equal((await out.req('POST', '/api/admin/scan', { raw: plain, type: 'image/png' })).status, 401) } finally { await out.close() }
  })

  test('one scan at a time, and the next one works', async () => {
    const c = await card()
    const both = await Promise.all([scan(c), scan(c)])
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 429])
    assert.equal((await scan(c)).status, 200)
  })

  test('profile saves, survives an edit that omits it, and is validated', async () => {
    const profile = { accords: [{ name: 'Amber', strength: 100 }], longevity: '6 h', sillage: 'Strong', day: 0, seasonLevels: { Spring: 1, Summer: 2, Fall: 3, Winter: 4 } }
    const base = { brand: 'A', name: 'B', notes: { general: ['Suede'] } }
    const f = (await t.req('POST', '/api/admin/fragrances', { json: { ...base, profile } })).data.fragrance
    assert.deepEqual(f.profile, profile)
    assert.deepEqual(f.notes.general, ['Suede'])
    const put = (json) => t.req('PUT', `/api/admin/fragrances/${f.id}`, { json })
    assert.deepEqual((await put(base)).data.fragrance.profile, profile)
    for (const bad of [{ accords: [{ name: '', strength: 5 }] }, { accords: [{ name: 'x', strength: 101 }] }, { day: 1.5 }, { seasonLevels: { Spring: 1 } }, { accords: 'x' }, []]) {
      assert.equal((await put({ ...base, profile: bad })).status, 400, JSON.stringify(bad))
    }
  })
})

test('accord names are corrected only when the match is clear', () => {
  assert.equal(matchAccord('Soft Spicv'), 'Soft Spicy')
  assert.equal(matchAccord('zzzzzz'), null)
})

test('a version 1 database upgrades and keeps its rows', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vessl-mig-'))
  try {
    openDb(dir).close()
    const old = new DatabaseSync(path.join(dir, 'vessl.db'))
    old.exec('ALTER TABLE fragrances DROP COLUMN profile; ALTER TABLE orders DROP COLUMN discount; PRAGMA user_version = 1')
    old.exec("INSERT INTO fragrances (slug, brand, name, created_at, updated_at) VALUES ('a', 'A', 'B', 'x', 'x')")
    old.close()
    const db = openDb(dir)
    assert.deepEqual(JSON.parse(db.prepare('SELECT profile FROM fragrances').get().profile).accords, [])
    db.close()
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
