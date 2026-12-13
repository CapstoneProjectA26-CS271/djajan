import {
  findLatestMenuForecastRun,
  findLatestPostingTimeRun,
  listMenuForecast,
  listPostingTimeStats,
} from '../repositories/forecastRepository.js';

const HORIZON_DAYS = 7;
// docs/AI_SPEC.md, "Prediksi": above this run WAPE (or without one) every menu shows as rank only.
const WAPE_LIMIT = 0.25;

function hoursOfDay(rows) {
  const clicksByHour = new Map(rows.map((row) => [row.hour, row.clicks]));
  return Array.from({ length: 24 }, (_, hour) => ({ hour, clicks: clicksByHour.get(hour) ?? 0 }));
}

/** GET /api/admin/analytics/posting-time: 24 hours per channel, busiest channel first. */
export async function getPostingTime({ channel }) {
  const run = await findLatestPostingTimeRun();
  if (!run) return { run: null, timezone: 'Asia/Jakarta', channels: [] };

  const rowsByChannel = Map.groupBy(await listPostingTimeStats(run.run_id, channel), (row) => row.channel);
  const channels = [...rowsByChannel].map(([name, rows]) => ({
    channel: name,
    recommended_hours: rows.filter((row) => row.is_recommended).map((row) => row.hour),
    hours: hoursOfDay(rows),
  }));
  const totalClicks = (item) => item.hours.reduce((sum, hour) => sum + hour.clicks, 0);
  channels.sort((a, b) => totalClicks(b) - totalClicks(a) || a.channel.localeCompare(b.channel));

  return {
    run: { finished_at: run.finished_at, data_days: run.data_days, used_synthetic: run.used_synthetic },
    timezone: 'Asia/Jakarta',
    channels,
  };
}

/** GET /api/admin/analytics/forecast: menus by trend, with numbers only where the forecast is accurate enough. */
export async function getMenuForecast() {
  const run = await findLatestMenuForecastRun();
  if (!run) return { run: null, show_numbers: false, horizon_days: HORIZON_DAYS, menus: [] };

  const showNumbers = run.wape !== null && run.wape <= WAPE_LIMIT;
  const rows = await listMenuForecast(run.run_id, HORIZON_DAYS);
  const menus = rows.map((row, index) => {
    const menu = {
      rank: index + 1,
      menu_id: row.menu_id,
      name: row.name,
      slug: row.slug,
      trend_score: row.trend_score,
      display_mode: showNumbers && row.number_mode ? 'number' : 'rank',
    };
    return menu.display_mode === 'number'
      ? { ...menu, predicted_clicks_7d: row.predicted_clicks_7d, wape: row.wape }
      : menu;
  });

  return {
    run: {
      finished_at: run.finished_at,
      data_days: run.data_days,
      wape: run.wape,
      used_synthetic: run.used_synthetic,
    },
    show_numbers: showNumbers,
    horizon_days: HORIZON_DAYS,
    menus,
  };
}
