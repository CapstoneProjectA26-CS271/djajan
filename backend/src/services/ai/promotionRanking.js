// Promotion recommendations (docs/AI_SPEC.md §3), as pure functions over numbers the backend (FS-1) reads from
// `menu_forecast`, `events`, and `posting_time_stats`. No LLM picks a menu or a number. Each recommendation carries a
// `caption_request` for the "Buat caption" button, and trendHintFor gives the number-free hint for the caption prompt.

export const DEFAULT_RECOMMENDATION_LIMIT = 3;
// A forecast older than this is still used, but the owner is told.
const STALE_FORECAST_DAYS = 3;
// docs/AI_SPEC.md "Prediksi": above this run WAPE (or without one) no predicted number is shown, only the ranking.
const MAX_DISPLAY_WAPE = 0.25;
const DAY_MS = 86_400_000;
// Below this many clicks in the week before, a percentage is noise (1 to 3 clicks reads as "+200%"): counts only.
const MIN_CLICKS_FOR_PERCENT = 5;
// A caption is public, so "many people ask" needs at least this many WhatsApp clicks this week (PM decision 13 Des).
const MIN_CLICKS_FOR_HINT = 5;

const numberFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

function formatScore(score) {
  return `${score > 0 ? '+' : ''}${numberFormat.format(score)}`;
}

function changePercent(thisWeek, lastWeek) {
  if (lastWeek < MIN_CLICKS_FOR_PERCENT) return null;
  return Math.round(((thisWeek - lastWeek) / lastWeek) * 100);
}

/**
 * Whether a menu's predicted clicks may be shown: the run is accurate enough and the menu is explicitly marked
 * 'number'. A missing or empty `display_mode` hides the number.
 */
function showsPredictedNumber(run, trend) {
  if (!run || !trend || run.wape === null || run.wape === undefined) return false;
  if (Number(run.wape) > MAX_DISPLAY_WAPE) return false;
  return trend.display_mode === 'number';
}

function buildReasons({ trend, clicks, showNumber }) {
  const reasons = [];
  if (trend && trend.trend_score > 0) {
    reasons.push(
      showNumber
        ? `Prediksi tren naik (skor ${formatScore(trend.trend_score)}), perkiraan ` +
            `dilihat ${Math.round(trend.predicted_clicks)} kali di periode prediksi.`
        : `Prediksi tren naik (skor ${formatScore(trend.trend_score)}).`,
    );
  }
  if (clicks.this_week > clicks.last_week) {
    const percent = changePercent(clicks.this_week, clicks.last_week);
    reasons.push(
      `Klik WhatsApp 7 hari terakhir ${clicks.this_week}, naik dari ${clicks.last_week} pada 7 hari sebelumnya` +
        (percent === null ? '.' : ` (+${percent}%).`),
    );
  } else if (clicks.this_week > 0) {
    reasons.push(`Klik WhatsApp 7 hari terakhir ${clicks.this_week} (7 hari sebelumnya ${clicks.last_week}).`);
  }
  return reasons;
}

function groupPostingHours(rows) {
  const byChannel = new Map();
  for (const { channel, hour, clicks } of rows) {
    if (!byChannel.has(channel)) byChannel.set(channel, []);
    byChannel.get(channel).push({ hour, clicks });
  }
  return [...byChannel].map(([channel, hours]) => ({ channel, hours }));
}

function buildNotes({ run, includeSynthetic, hasClicks, now }) {
  const notes = [];
  if (!run) {
    notes.push('Belum ada hasil prediksi yang sukses; rekomendasi hanya dari klik WhatsApp.');
  } else {
    if (run.used_synthetic) notes.push('Prediksi terakhir masih memakai data sintetis.');
    if (run.wape === null || run.wape === undefined || Number(run.wape) > MAX_DISPLAY_WAPE) {
      notes.push('Akurasi prediksi belum cukup, jadi angka perkiraan disembunyikan; menu hanya diurutkan.');
    }
    const ageDays = run.finished_at ? (now - new Date(run.finished_at).getTime()) / DAY_MS : null;
    if (ageDays !== null && ageDays > STALE_FORECAST_DAYS) {
      notes.push(`Prediksi terakhir sudah ${Math.floor(ageDays)} hari; jalankan ulang agar lebih akurat.`);
    }
  }
  if (includeSynthetic) notes.push('Klik WhatsApp termasuk data sintetis.');
  if (!hasClicks) notes.push('Belum ada klik WhatsApp dalam 14 hari terakhir.');
  return notes;
}

/**
 * Picks the menus worth promoting. Candidates: a positive trend score or more WhatsApp clicks than the week before.
 * Order: trend score, then click growth, then clicks this week, then name.
 *
 * @param {{
 *   menus: { id: string, slug: string, name: string, price: number, image_url?: string|null }[],
 *   run?: { run_id: string, finished_at: Date|string|null, wape: number|string|null, used_synthetic: boolean }|null,
 *   trends?: { menu_id: string, trend_score: number, predicted_clicks: number, display_mode?: 'number'|'rank' }[],
 *   waClicks?: { menu_id: string, this_week: number, last_week: number }[],
 *   postingHours?: { channel: string, hour: number, clicks: number }[],
 *   includeSynthetic?: boolean, limit?: number, now?: number,
 * }} input
 *   menus: available menus. run: latest successful forecast run (null before the first). trends: per menu in that
 *   run (trend score averaged, predicted clicks summed). waClicks: last 7 days vs the 7 before. postingHours: the
 *   run's recommended hours, busiest first.
 */
export function rankPromotions({
  menus,
  run = null,
  trends = [],
  waClicks = [],
  postingHours = [],
  includeSynthetic = false,
  limit = DEFAULT_RECOMMENDATION_LIMIT,
  now = Date.now(),
}) {
  const trendByMenu = new Map(trends.map((row) => [row.menu_id, row]));
  const clicksByMenu = new Map(waClicks.map((row) => [row.menu_id, row]));

  const candidates = menus
    .map((menu) => {
      const trend = trendByMenu.get(menu.id) ?? null;
      const clicks = clicksByMenu.get(menu.id) ?? { this_week: 0, last_week: 0 };
      return { menu, trend, clicks, growth: clicks.this_week - clicks.last_week };
    })
    // Only menus with a rising signal; a flat or falling menu is not worth a promotion suggestion.
    .filter(({ trend, growth }) => (trend?.trend_score ?? 0) > 0 || growth > 0)
    .sort(
      (a, b) =>
        (b.trend?.trend_score ?? 0) - (a.trend?.trend_score ?? 0) ||
        b.growth - a.growth ||
        b.clicks.this_week - a.clicks.this_week ||
        a.menu.name.localeCompare(b.menu.name, 'id'),
    )
    .slice(0, limit);

  return {
    forecast: run && {
      run_id: run.run_id,
      finished_at: run.finished_at,
      wape: run.wape === null ? null : Number(run.wape),
      used_synthetic: run.used_synthetic,
    },
    recommendations: candidates.map(({ menu, trend, clicks }) => {
      const showNumber = showsPredictedNumber(run, trend);
      return {
        menu: { id: menu.id, slug: menu.slug, name: menu.name, price: menu.price, image_url: menu.image_url ?? null },
        trend_score: trend?.trend_score ?? null,
        predicted_clicks: trend && showNumber ? Math.round(trend.predicted_clicks) : null,
        display_mode: showNumber ? 'number' : 'rank',
        wa_clicks_this_week: clicks.this_week,
        wa_clicks_last_week: clicks.last_week,
        wa_clicks_change_percent: changePercent(clicks.this_week, clicks.last_week),
        reasons: buildReasons({ trend, clicks, showNumber }),
        caption_request: { menu_id: menu.id, trend_hint: true },
      };
    }),
    posting_times: groupPostingHours(postingHours),
    notes: buildNotes({ run, includeSynthetic, hasClicks: waClicks.length > 0, now }),
  };
}

/**
 * Short, number-free hint for the caption prompt ("Buat caption" on a recommendation). Numbers stay out on purpose:
 * click counts are internal and must not end up in a public caption. A WhatsApp click is a question, not an order,
 * so the hint never claims sales. Returns null without a rising signal.
 * @param {{ trendScore?: number|null, thisWeek?: number, lastWeek?: number }} signal
 */
export function trendHintFor({ trendScore = null, thisWeek = 0, lastWeek = 0 }) {
  const trending = (trendScore ?? 0) > 0;
  const growing = thisWeek >= MIN_CLICKS_FOR_HINT && thisWeek > lastWeek;

  if (trending && growing) {
    return 'Menu ini lagi naik daun: lagi banyak yang tanya lewat WhatsApp minggu ini dan diprediksi makin dicari.';
  }
  if (growing) return 'Menu ini lagi naik daun: lagi banyak yang tanya lewat WhatsApp minggu ini.';
  if (trending) return 'Menu ini diprediksi bakal makin dicari dalam beberapa hari ke depan.';
  return null;
}
