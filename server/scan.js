import { createRequire } from 'node:module'
import path from 'node:path'
import sharp from 'sharp'
import { OEM, PSM, createWorker } from 'tesseract.js'
import { ACCORDS } from '../shared/accords.js'
import { HttpError } from './http.js'
import { decodable } from './images.js'

// The English reading data ships with the package, so scanning never needs the network.
const LANG_DIR = path.join(path.dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int')
const WIDTH = 1200
const TIMEOUT_MS = 45_000
const NOT_A_CARD = 'This does not look like a Fragrantica card. Use the full, uncropped card image.'

const diff = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]))
const title = (s) => s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase())

function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = row
  }
  return prev[b.length]
}

export function matchAccord(text) {
  const flat = (s) => s.toLowerCase().replace(/[^a-z]/g, '')
  const t = flat(text)
  if (t.length < 2) return null
  const [best, second] = ACCORDS.map((name) => ({ name, d: distance(t, flat(name)) })).sort((a, b) => a.d - b.d)
  if (best.d === 0) return best.name
  return best.d <= Math.floor(flat(best.name).length / 4) && best.d < second.d ? best.name : null
}

async function load(buf) {
  await decodable(buf)
  // Below this size the thin lettering is misread.
  if (((await sharp(buf).rotate().toBuffer({ resolveWithObject: true })).info.width) < 800) {
    throw new HttpError(400, 'That image is too small to read. Use a card at least 800 pixels wide.')
  }
  const { data, info } = await sharp(buf).rotate().flatten({ background: '#fff' }).toColourspace('srgb').resize({ width: WIDTH })
    .removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const ratio = info.height / info.width
  if (ratio < 0.8 || ratio > 2) throw new HttpError(400, NOT_A_CARD)
  const at = (x, y) => {
    const i = (y * info.width + x) * info.channels
    return [data[i], data[i + 1], data[i + 2]]
  }
  return { data, info, height: info.height, at }
}

function reader(card, worker) {
  const { data, info } = card
  const crop = (b) => sharp(data, { raw: info }).extract({ left: b.x, top: b.y, width: b.w, height: b.h })
  const lines = async (img, scale, psm) => {
    await worker.setParameters({ tessedit_pageseg_mode: psm, user_defined_dpi: '200' })
    const { data: d } = await worker.recognize(img, {}, { text: true, blocks: true })
    return (d.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines)).map((l) => ({
      text: l.text.trim(), conf: l.confidence, x: l.bbox.x0 / scale, y: (l.bbox.y0 + l.bbox.y1) / 2 / scale,
      words: l.words.map((w) => ({ text: w.text, conf: w.confidence })),
    }))
  }
  return {
    async area(b, psm = PSM.SPARSE_TEXT, scale = 2) {
      const png = await crop(b).greyscale().png().toBuffer()
      const img = await sharp(png).resize({ width: b.w * scale, kernel: 'cubic' }).normalise({ lower: 0, upper: 99 }).png().toBuffer()
      return (await lines(img, scale, psm)).map((l) => ({ ...l, x: l.x + b.x, y: l.y + b.y }))
    },
    // Text on a colored bar: keep only how far each pixel is from the bar's own color.
    async bar(b, background) {
      const raw = await crop(b).raw().toBuffer()
      const out = Buffer.alloc(b.w * b.h)
      for (let i = 0; i < out.length; i++) out[i] = 255 - diff([raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2]], background)
      const png = await sharp(out, { raw: { width: b.w, height: b.h, channels: 1 } }).normalise({ lower: 0, upper: 99 }).png().toBuffer()
      const img = await sharp(png).resize({ width: b.w * 3, kernel: 'cubic' })
        .extend({ top: 30, bottom: 30, left: 30, right: 30, background: '#fff' }).png().toBuffer()
      return (await lines(img, 3, PSM.SINGLE_LINE)).map((l) => l.text).join(' ').trim()
    },
  }
}

// The first x where the color has left `from` for several pixels in a row.
function edge(card, y, x0, x1, from, limit = 24) {
  for (let x = x0; x < x1; x++) {
    let away = true
    for (let k = 0; k < 4 && x + k < x1; k++) if (diff(card.at(x + k, y), from) <= limit) { away = false; break }
    if (away) return x
  }
  return x1
}
const percent = (n) => Math.max(0, Math.min(100, Math.round(n)))

async function accords(card, read, top, bottom, warnings) {
  const out = []
  const mid = (y) => y + 8
  for (let y = top + 35; y + 55 <= bottom && out.length < 12; y += 65) {
    const color = card.at(506, mid(y))
    // The panel behind the bars is nearly white and neutral.
    if (Math.min(...color) > 232 && diff(color, card.at(490, mid(y))) < 14) break
    const end = edge(card, mid(y), 506, 1124, color)
    const strength = percent(((end - 500) / 620) * 100)
    if (strength < 5) break
    const text = await read.bar({ x: 512, y: y + 4, w: Math.max(60, Math.min(end - 516, 330)), h: 46 }, color)
    const name = matchAccord(text)
    if (!name) warnings.push(`Check accord ${out.length + 1}. ${text ? `It was read as "${text.slice(0, 40)}".` : 'Its name could not be read.'}`)
    out.push({ name: name ?? title(text.replace(/[^\p{L}\s-]/gu, '').trim().slice(0, 40)), strength: Math.max(1, strength) })
  }
  return out
}

function parseNotes(lines) {
  const notes = { top: [], heart: [], base: [], general: [] }
  const items = []
  let tier = null
  const start = lines.find((l) => /^(top\s+|middle\s+|heart\s+|base\s+)?notes$/i.test(l.text))
  if (!start) return notes
  for (const l of lines.filter((x) => x.y >= start.y - 4).sort((a, b) => Math.round(a.y / 12) - Math.round(b.y / 12) || a.x - b.x)) {
    if (/fragrantica|free to choose/i.test(l.text)) break
    const head = /^(top|middle|heart|base)?\s*notes$/i.exec(l.text)
    if (head) { tier = { top: 'top', middle: 'heart', heart: 'heart', base: 'base' }[head[1]?.toLowerCase()] ?? 'general'; continue }
    const text = l.text.replace(/[^\p{L}\p{M}\s'’&().-]/gu, '').trim()
    if (l.conf < 70 || text.length < 3) continue
    // A long name wraps onto the next line, at the same left edge.
    const above = items.findLast((i) => i.tier === tier && Math.abs(i.x - l.x) < 12 && l.y - i.y > 14 && l.y - i.y < 40)
    if (above) { above.text += ` ${text}`; above.y = l.y } else items.push({ text, tier, x: l.x, y: l.y })
  }
  for (const i of items) if (notes[i.tier].length < 12) notes[i.tier].push(i.text.slice(0, 60))
  return notes
}

async function readCard(card, worker) {
  const read = reader(card, worker)
  const warnings = []
  const right = await read.area({ x: 480, y: 140, w: 660, h: card.height - 140 })
  const heading = (re) => right.find((l) => l.x < 530 && re.test(l.text))?.y
  const y = {
    accords: heading(/^main\s*accords$/i), profile: heading(/^fragrance\s*profile$/i),
    day: heading(/^day\s*time$/i), seasons: heading(/^seasons$/i),
  }
  if (y.accords === undefined || Object.values(y).filter((v) => v !== undefined).length < 2) throw new HttpError(400, NOT_A_CARD)
  for (const k of Object.keys(y)) if (y[k] !== undefined) y[k] = Math.round(y[k])

  const draft = {
    brand: '', name: '', notes: { top: [], heart: [], base: [], general: [] }, seasons: [],
    profile: { accords: [], longevity: '', sillage: '', day: null, seasonLevels: null },
  }
  const below = [y.profile, y.day, y.seasons].filter((v) => v > y.accords)
  draft.profile.accords = await accords(card, read, y.accords, below.length ? Math.min(...below) - 45 : card.height, warnings)
  if (!draft.profile.accords.length) warnings.push('The main accords could not be read.')

  if (y.profile !== undefined && y.profile + 69 < card.height) {
    const box = async (x) => (await read.area({ x, y: y.profile + 29, w: 270, h: 40 }, PSM.SINGLE_LINE, 3)).map((l) => l.text).join(' ')
    const lon = /(.*?)\s*longevity/i.exec(await box(532))?.[1] ?? ''
    const sil = /(.*?)\s*sillage/i.exec(await box(845))?.[1] ?? ''
    draft.profile.longevity = /\d+(?:\.\d+)?(?:\s*[-–]\s*\d+)?\s*h/i.exec(lon)?.[0].replace(/\s*h$/i, ' h') ?? ''
    draft.profile.sillage = title(/[a-z]{3,}(?:\s[a-z]{3,})?/i.exec(sil)?.[0] ?? '').slice(0, 20)
  }
  if (!draft.profile.longevity) warnings.push('Longevity could not be read.')
  if (!draft.profile.sillage) warnings.push('Sillage could not be read.')

  // Bars are measured near their lower edge, clear of the icons and words.
  if (y.day !== undefined && y.day + 88 < card.height) {
    const row = y.day + 86
    draft.profile.day = percent(((edge(card, row, 508, 1112, card.at(508, row)) - 500) / 620) * 100)
    const grey = card.at(508, row)
    if (diff(grey, [grey[0], grey[0], grey[0]]) < 12) draft.profile.day = 0
    else if (draft.profile.day >= 98) draft.profile.day = 100
  } else warnings.push('Day and night could not be read.')

  if (y.seasons !== undefined && y.seasons + 160 < card.height) {
    const level = (x, row) => {
      const c = card.at(x + 4, row)
      if (diff(c, [209, 213, 220]) < 12) return 0
      const pct = percent(((edge(card, row, x + 4, x + 300, c) - x) / 304) * 100)
      return pct >= 98 ? 100 : pct
    }
    const [a, b] = [y.seasons + 85, y.seasons + 157]
    draft.profile.seasonLevels = { Winter: level(500, a), Spring: level(816, a), Summer: level(500, b), Fall: level(816, b) }
    const most = Math.max(...Object.values(draft.profile.seasonLevels))
    draft.seasons = ['Spring', 'Summer', 'Fall', 'Winter'].filter((s) => most > 0 && draft.profile.seasonLevels[s] >= most / 2)
  } else warnings.push('Seasons could not be read.')

  const head = (await read.area({ x: 40, y: 0, w: 900, h: 134 }, PSM.SINGLE_BLOCK)).filter((l) => l.conf >= 60 && l.text)
  const people = head.findIndex((l) => /^for (men|women|women and men|men and women)$/i.test(l.text))
  const names = people >= 0 ? head.slice(0, people) : head
  if (names.length >= 2) {
    draft.brand = names.at(-1).text.slice(0, 100)
    draft.name = names.slice(0, -1).map((l) => l.text).join(' ').slice(0, 100)
  } else warnings.push('The brand and name could not be read.')

  draft.notes = parseNotes(await read.area({ x: 60, y: 640, w: 380, h: card.height - 640 }))
  if (!Object.values(draft.notes).some((l) => l.length)) warnings.push('The notes could not be read.')
  return { draft, warnings }
}

// One scan at a time: reading is heavy and only the owner uses it.
let running = false
export async function scanCard(buf) {
  if (running) throw new HttpError(429, 'Another card is being read. Try again in a moment.')
  running = true
  let worker, timer
  try {
    const card = await load(buf)
    worker = await createWorker('eng', OEM.LSTM_ONLY, { langPath: LANG_DIR, cacheMethod: 'none', gzip: true, errorHandler: () => {} })
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new HttpError(400, 'Reading the card took too long. Try a smaller image.')), TIMEOUT_MS)
    })
    return await Promise.race([readCard(card, worker), late])
  } finally {
    clearTimeout(timer)
    await worker?.terminate()
    running = false
  }
}
