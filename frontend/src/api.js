// Backend base URL (VITE_API_URL), without a trailing slash. Empty means the catalog cannot load menus.
export const API_URL = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')

export class NotFoundError extends Error {}

async function getJson(path) {
  const res = await fetch(`${API_URL}${path}`)
  if (res.status === 404) throw new NotFoundError('Tidak ditemukan')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()).data
}

export async function fetchMenus() {
  return (await getJson('/api/menus')).menus
}

export async function fetchMenu(slug) {
  return (await getJson(`/api/menus/${encodeURIComponent(slug)}`)).menu
}

export const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/+$/, '')
export const apiConfigured = Boolean(import.meta.env.VITE_API_URL?.trim())

export async function request(path, { method = 'GET', token, body, signal, keepalive } = {}) {
  const multipart = body instanceof FormData
  const headers = { Accept: 'application/json' }
  if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let response
  try {
    response = await fetch(`${apiUrl}/api${path}`, {
      method, headers, signal, keepalive,
      cache: 'no-store',
      body: multipart || body === undefined ? body : JSON.stringify(body),
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('Tidak dapat terhubung ke server. Coba lagi.')
  }
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.status !== 'success') {
    const error = new Error(result?.message || 'Permintaan gagal. Coba lagi.')
    error.status = response.status
    throw error
  }
  return result.data
}
