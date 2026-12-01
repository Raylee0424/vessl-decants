import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { HttpError } from './http.js'

export const MAX_UPLOAD = 8 * 1024 * 1024
const MAX_PIXELS = 40_000_000
const FILE_RE = /^[a-f0-9]{32}\.webp$/
const BAD_TYPE = 'Upload a JPEG, PNG, WebP or AVIF image.'

// Throws unless the bytes are one of the image types the admin may send.
export async function decodable(buf) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) throw new HttpError(400, 'Choose an image to upload.')
  let meta
  try {
    meta = await sharp(buf, { limitInputPixels: MAX_PIXELS, failOn: 'error' }).metadata()
  } catch {
    throw new HttpError(415, BAD_TYPE)
  }
  const ok =
    meta.format === 'jpeg' || meta.format === 'png' || meta.format === 'webp' || (meta.format === 'heif' && meta.compression === 'av1')
  if (!ok) throw new HttpError(415, BAD_TYPE)
}

// Decodes with sharp and re-encodes to WebP, so nothing the client sent is stored as is.
export async function processImage(buf) {
  await decodable(buf)
  try {
    return await sharp(buf, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
      .rotate()
      .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer()
  } catch {
    throw new HttpError(415, BAD_TYPE)
  }
}

export function writeImage(uploadsDir, data) {
  const file = `${crypto.randomBytes(16).toString('hex')}.webp`
  fs.mkdirSync(uploadsDir, { recursive: true })
  fs.writeFileSync(path.join(uploadsDir, file), data, { flag: 'wx' })
  return { file, url: `/uploads/${file}` }
}

export function removeImageFile(uploadsDir, url) {
  if (typeof url !== 'string' || !url.startsWith('/uploads/')) return
  const file = url.slice('/uploads/'.length)
  if (!FILE_RE.test(file)) return
  try { fs.unlinkSync(path.join(uploadsDir, file)) } catch {}
}
