export const channels = [
  ['Instagram', '#2563eb'], ['Threads', '#b54708'], ['WhatsApp', '#7e22ce'],
  ['Facebook', '#4d7c0f'], ['Langsung', '#0e7490'],
]
const channelNames = new Map(['instagram', 'threads', 'whatsapp', 'facebook', 'direct']
  .map((source, index) => [source, channels[index]]))
const otherColors = ['#475569', '#9f1239', '#4338ca', '#166534', '#713f12']
const menuNames = ['Beranda / Umum', 'Classic Mac', 'Royale Mac', 'Signature Mac', 'Deluxe Mac']

export function reportFromSummary(summary) {
  const groups = new Map()
  for (const row of summary.variants) {
    let group = groups.get(row.group_id)
    if (!group) {
      group = {
        id: row.group_id,
        menuName: row.menu_name,
        channel: channelNames.get(row.channel)?.[0] ?? row.channel,
        createdAt: row.created_at,
        variants: [],
      }
      groups.set(row.group_id, group)
    }
    group.variants.push({
      name: row.variant.toUpperCase(), style: row.style, sessions: row.sessions, clicks: row.wa_clicks,
    })
  }

  let otherIndex = 0
  return {
    sessions: summary.sessions,
    clicks: summary.wa_clicks,
    clickRate: summary.wa_click_rate,
    trend: summary.trend,
    channels: summary.channels.map(row => {
      const [name, color] = channelNames.get(row.source) ?? [row.source, otherColors[otherIndex++ % otherColors.length]]
      return { id: row.source, name, color, sessions: row.sessions }
    }),
    menus: summary.menus.map(row => ({ id: row.menu_id, name: row.name, views: row.views, clicks: row.wa_clicks })),
    captionGroups: [...groups.values()],
  }
}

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
  return {
    sessions, clicks, clickRate: sessions ? clicks / sessions : null,
    channels: byChannel.filter(row => row.sessions), menus, trend,
    captionGroups: variants.some(row => row.sessions) ? [{ id: 'demo', variants }] : [],
  }
}
