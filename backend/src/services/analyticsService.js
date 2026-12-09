import {
  getCaptionVariantStats,
  getChannels,
  getDailyTrend,
  getMenuStats,
  getTotals,
} from '../repositories/analyticsRepository.js';

/** Everything the dashboard shows for one date range (docs/API.md, GET /api/admin/analytics/summary). */
export async function getAnalyticsSummary(range) {
  const [totals, trend, channels, menus, variants] = await Promise.all([
    getTotals(range),
    getDailyTrend(range),
    getChannels(range),
    getMenuStats(range),
    getCaptionVariantStats(range),
  ]);

  return {
    from: range.from,
    to: range.to,
    include_synthetic: range.includeSynthetic,
    sessions: totals.sessions,
    wa_clicks: totals.wa_clicks,
    wa_click_rate: totals.sessions > 0 ? totals.wa_clicks / totals.sessions : null,
    trend,
    channels,
    menus,
    variants,
  };
}
