export class ApiError extends Error {
  constructor(message, { status = 0, fields = {}, data = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fields = fields
    this.data = data
  }
}

export async function api(path, { method = 'GET', body, raw, type, signal } = {}) {
  const headers = { Accept: 'application/json' }
  let payload
  if (raw !== undefined) {
    payload = raw
    headers['Content-Type'] = type || raw.type || 'application/octet-stream'
  } else if (body !== undefined) {
    payload = JSON.stringify(body)
    headers['Content-Type'] = 'application/json'
  }

  let res, text
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload, credentials: 'same-origin', signal })
    text = await res.text()
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new ApiError('Could not reach the server. Check your connection and try again.')
  }

  let data = null
  let parsed = !text
  try {
    if (text) { data = JSON.parse(text); parsed = true }
  } catch { /* handled below */ }

  if (!res.ok || !parsed) {
    throw new ApiError(data?.error || 'The server could not answer. Try again in a moment.', {
      status: res.status,
      fields: data?.fields || {},
      data,
    })
  }
  return data
}
