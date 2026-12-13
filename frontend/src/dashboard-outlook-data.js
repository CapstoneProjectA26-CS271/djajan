const demoRun = {
  finished_at: '2026-12-09T09:00:00Z',
  data_days: 60,
  used_synthetic: true,
}

const channelSamples = [
  ['instagram', [1, 0, 0, 0, 0, 0, 2, 3, 5, 6, 9, 13, 17, 12, 8, 7, 11, 16, 22, 37, 31, 19, 9, 4], [19, 20]],
  ['threads', [0, 0, 0, 0, 0, 0, 1, 2, 4, 3, 5, 6, 12, 9, 6, 4, 6, 8, 11, 14, 20, 16, 8, 2], [20, 21]],
  ['whatsapp', [0, 0, 0, 0, 0, 1, 1, 3, 4, 5, 7, 9, 14, 17, 9, 7, 8, 13, 19, 24, 16, 8, 3, 1], [18, 19]],
  ['facebook', [0, 0, 0, 0, 0, 0, 1, 3, 4, 3, 4, 5, 7, 6, 4, 3, 3, 5, 8, 12, 9, 6, 3, 1], [19, 20]],
  ['direct', [0, 0, 0, 0, 0, 0, 1, 2, 2, 4, 4, 6, 7, 7, 4, 3, 4, 5, 10, 8, 7, 4, 2, 1], []],
]

export const demoPostingTime = {
  run: demoRun,
  timezone: 'Asia/Jakarta',
  channels: channelSamples.map(([channel, clicksByHour, recommended_hours]) => ({
    channel,
    recommended_hours,
    hours: clicksByHour.map((clicks, hour) => ({ hour, clicks })),
  })),
}

export const demoForecast = {
  run: { ...demoRun, wape: 0.21 },
  show_numbers: true,
  horizon_days: 7,
  menus: [
    { rank: 1, menu_id: 'demo-signature', name: 'Signature Mac', slug: 'signature-mac', trend_score: 0.42,
      display_mode: 'number', predicted_clicks_7d: 18.5, wape: 0.18 },
    { rank: 2, menu_id: 'demo-deluxe', name: 'Deluxe Mac', slug: 'deluxe-mac', trend_score: 0.10,
      display_mode: 'rank' },
    { rank: 3, menu_id: 'demo-royale', name: 'Royale Mac', slug: 'royale-mac', trend_score: 0.06,
      display_mode: 'rank' },
  ],
}
