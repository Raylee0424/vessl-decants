const HOSTS = new Set(['fragrantica.com', 'www.fragrantica.com'])

function decode(s) {
  try { return decodeURIComponent(s) } catch { return null }
}

// Reads brand and name from the URL text only. Never fetches.
export function parseFragranticaUrl(text) {
  if (typeof text !== 'string') return null
  let u
  try { u = new URL(text.trim()) } catch { return null }
  if (u.protocol !== 'https:' || !HOSTS.has(u.hostname.toLowerCase())) return null
  if (u.username || u.password || (u.port && u.port !== '443')) return null
  const m = /^\/perfume\/([^/]+)\/([^/]+)-(\d+)\.html$/i.exec(u.pathname)
  if (!m) return null
  const brandRaw = decode(m[1])
  const nameRaw = decode(m[2])
  if (!brandRaw || !nameRaw) return null
  const clean = (s) => s.replace(/[-_+]+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()
  const brand = clean(brandRaw)
  const name = clean(nameRaw)
  if (!brand || !name) return null
  return { brand, name, id: m[3], url: `https://www.fragrantica.com/perfume/${m[1]}/${m[2]}-${m[3]}.html` }
}
