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
