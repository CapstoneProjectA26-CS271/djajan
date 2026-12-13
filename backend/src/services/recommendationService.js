import { listMenuWaClickWeeks } from '../repositories/analyticsRepository.js';
import {
  findLatestMenuForecastRun,
  findLatestPostingTimeRun,
  listMenuForecast,
  listPostingTimeStats,
} from '../repositories/forecastRepository.js';
import { listAvailableMenus } from '../repositories/menuRepository.js';
import { rankPromotions, trendHintFor } from './ai/promotionRanking.js';
import { HORIZON_DAYS } from './forecastService.js';

// en-CA formats as YYYY-MM-DD.
const jakartaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' });

async function readMenuTrends() {
  const run = await findLatestMenuForecastRun();
  if (!run) return { run: null, trends: [] };
  const rows = await listMenuForecast(run.run_id, HORIZON_DAYS);
  const trends = rows.map((row) => ({
    menu_id: row.menu_id,
    trend_score: row.trend_score,
    predicted_clicks: row.predicted_clicks_7d,
    display_mode: row.number_mode ? 'number' : 'rank',
  }));
  return { run, trends };
}

/** The recommended hours of the newest posting-time run, busiest first. */
async function readRecommendedHours() {
  const run = await findLatestPostingTimeRun();
  if (!run) return [];
  const rows = await listPostingTimeStats(run.run_id, null);
  return rows
    .filter((row) => row.is_recommended)
    .sort((a, b) => b.clicks - a.clicks || a.hour - b.hour)
    .map(({ channel, hour, clicks }) => ({ channel, hour, clicks }));
}

/**
 * GET /api/admin/recommendations: the menus worth promoting, chosen by rankPromotions (docs/AI_SPEC.md §3). The
 * forecast model predicts menu_view, so its number is sent as `predicted_views`.
 */
export async function getRecommendations({ includeSynthetic }) {
  const now = Date.now();
  const [menus, { run, trends }, postingHours, waClicks] = await Promise.all([
    listAvailableMenus(),
    readMenuTrends(),
    readRecommendedHours(),
    listMenuWaClickWeeks({ today: jakartaDate.format(now), includeSynthetic }),
  ]);
  const ranking = rankPromotions({ menus, run, trends, waClicks, postingHours, includeSynthetic, now });

  return {
    run: ranking.forecast,
    recommendations: ranking.recommendations.map(({ predicted_clicks, ...recommendation }) => ({
      ...recommendation,
      predicted_views: predicted_clicks,
    })),
    posting_times: ranking.posting_times,
    notes: ranking.notes,
  };
}

/**
 * The number-free hint for a caption about this menu (docs/AI_SPEC.md §3), or null without a rising signal. The text
 * comes from trendHintFor, never from the client. Captions are public, so only real data may back the claim: a
 * forecast run on synthetic data is ignored and synthetic clicks are not counted.
 */
export async function readTrendHint(menuId) {
  const [run, weeks] = await Promise.all([
    findLatestMenuForecastRun(),
    listMenuWaClickWeeks({ today: jakartaDate.format(Date.now()), includeSynthetic: false }),
  ]);
  const trend =
    run && !run.used_synthetic
      ? (await listMenuForecast(run.run_id, HORIZON_DAYS)).find((row) => row.menu_id === menuId)
      : null;
  const clicks = weeks.find((row) => row.menu_id === menuId);
  return trendHintFor({
    trendScore: trend?.trend_score ?? null,
    thisWeek: clicks?.this_week ?? 0,
    lastWeek: clicks?.last_week ?? 0,
  });
}
