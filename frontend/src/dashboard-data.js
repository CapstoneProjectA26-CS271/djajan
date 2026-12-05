export const channels = [
  ['Instagram', '#2563eb'], ['Threads', '#b54708'], ['WhatsApp', '#7e22ce'],
  ['Facebook', '#4d7c0f'], ['Langsung', '#0e7490'],
]
const menuNames = ['Beranda / Umum', 'Classic Mac', 'Royale Mac', 'Signature Mac', 'Deluxe Mac']

function reportDay(date, channel) {
  const day = Number(date.slice(-2))
  const total = Math.max(2, Math.round((42 + (day * 7 % 23)) * [.4, .23, .19, .1, .08][channel]))
  return Array.from({ length: total }, (_, index) => {
    const menu = (day + channel * 3 + index) % menuNames.length
    const variant = channel < 2 ? (day + index) % 3 : null
    return { menu, variant, opened: menu > 0, clicked: (index * 3 + day + channel + menu) % 7 < 3 }
  })
}

export function demoReport({ from, to, source }) {
  const byChannel = channels.map(([name, color]) => ({ name, color, sessions: 0 }))
  const menus = menuNames.map(name => ({ name, views: 0, clicks: 0 }))
  const variants = ['A', 'B', 'C'].map(name => ({ name, sessions: 0, clicks: 0 }))
  const trend = []
  let clicks = 0
  let sessions = 0
  for (const day = new Date(`${from}T00:00:00Z`); day.toISOString().slice(0, 10) <= to; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10)
    let daily = 0
    byChannel.forEach((channel, index) => {
      if (source && source !== channel.name) return
      for (const row of reportDay(date, index)) {
        channel.sessions++
        daily++
        if (row.opened) menus[row.menu].views++
        if (row.clicked) {
          menus[row.menu].clicks++
          clicks++
        }
        if (row.variant !== null) {
          variants[row.variant].sessions++
          if (row.clicked) variants[row.variant].clicks++
        }
      }
    })
    sessions += daily
    trend.push({ date, sessions: daily })
  }
  return { sessions, clicks, channels: byChannel.filter(row => row.sessions), menus, variants, trend }
}
