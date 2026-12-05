import { API_URL } from './api'

// Visitor tracking for the dashboard (docs/ARCHITECTURE.md, Alur 1). Only a random session id per tab is sent:
// no cookies, no IP, nothing that identifies the visitor.
const SESSION_KEY = 'djajan_session'
const UTM_KEY = 'djajan_utm'
const UTM_FIELDS = ['source', 'medium', 'campaign', 'content']

// sessionStorage can throw (private mode, blocked storage); tracking must never break the catalog.
function readStorage(key) {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key, value) {
  try {
    sessionStorage.setItem(key, value)
  } catch {
    // The session id then lives only in memory for this page load.
  }
}

let memorySessionId = null

function sessionId() {
  let id = readStorage(SESSION_KEY) ?? memorySessionId
  if (!id) {
    id = crypto.randomUUID()
    writeStorage(SESSION_KEY, id)
  }
  memorySessionId = id
  return id
}

// UTM comes from the landing URL (the link in an Instagram/Threads caption) and is kept for the whole session,
// so a wa_click two pages later still counts for that caption. A new link with UTM replaces the old one.
function captureUtm() {
  const params = new URLSearchParams(window.location.search)
  const utm = {}
  for (const field of UTM_FIELDS) {
    const value = params.get(`utm_${field}`)
    if (value) utm[field] = value.slice(0, 100)
  }
  if (Object.keys(utm).length > 0) writeStorage(UTM_KEY, JSON.stringify(utm))
}

function sessionUtm() {
  try {
    return JSON.parse(readStorage(UTM_KEY) ?? '{}')
  } catch {
    return {}
  }
}

captureUtm()

// React StrictMode runs effects twice in development; drop an identical event sent within one second.
let lastEvent = { key: '', at: 0 }

/** Sends page_view, menu_view, or wa_click. Fire-and-forget: errors are ignored on purpose. */
export function track(eventType, menuId = null) {
  if (!API_URL) return
  const key = `${eventType}:${menuId}`
  const now = Date.now()
  if (key === lastEvent.key && now - lastEvent.at < 1000) return
  lastEvent = { key, at: now }

  const body = JSON.stringify({ session_id: sessionId(), event_type: eventType, menu_id: menuId, utm: sessionUtm() })
  const url = `${API_URL}/api/events`
  // sendBeacon survives leaving the page (the WhatsApp link). A plain string is sent as text/plain, which needs
  // no CORS preflight; the backend parses it as JSON.
  if (navigator.sendBeacon?.(url, body)) return
  fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'text/plain' }, keepalive: true }).catch(() => {})
}
