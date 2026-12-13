import { describe, it, expect } from 'vitest';
import { rankPromotions, trendHintFor } from '../src/services/ai/promotionRanking.js';

function menu(id, name, price = 15000) {
  return { id, slug: name.toLowerCase().replace(/ /g, '-'), name, price, image_url: null };
}
const NOW = Date.parse('2026-12-05T12:00:00Z');
const RUN = { run_id: 'run-1', finished_at: new Date(NOW - 3_600_000), wape: '0.2500', used_synthetic: false };
const INPUT = {
  menus: [menu('m-classic', 'Classic Mac'), menu('m-royale', 'Royale Mac'), menu('m-dimsum', 'Dimsum Mentai', 25000), menu('m-teh', 'Es Teh', 5000)],
  run: RUN,
  trends: [
    { menu_id: 'm-classic', trend_score: 0.15, predicted_clicks: 20.4, display_mode: 'number' },
    { menu_id: 'm-dimsum', trend_score: 0.42, predicted_clicks: 35.6, display_mode: 'number' },
    { menu_id: 'm-teh', trend_score: -0.3, predicted_clicks: 4, display_mode: 'number' },
  ],
  waClicks: [
    { menu_id: 'm-classic', this_week: 18, last_week: 12 },
    { menu_id: 'm-royale', this_week: 6, last_week: 0 },
    { menu_id: 'm-teh', this_week: 3, last_week: 9 },
  ],
  postingHours: [
    { channel: 'instagram', hour: 19, clicks: 40 },
    { channel: 'instagram', hour: 12, clicks: 25 },
    { channel: 'whatsapp', hour: 20, clicks: 30 },
  ],
  now: NOW,
};

describe('rankPromotions', () => {
  it('ranks rising menus by trend score, then WhatsApp growth, with number-based reasons', () => {
    const { recommendations } = rankPromotions(INPUT);

    expect(recommendations.map((r) => r.menu.name)).toEqual(['Dimsum Mentai', 'Classic Mac', 'Royale Mac']);
    expect(recommendations[1]).toMatchObject({
      menu: { id: 'm-classic', slug: 'classic-mac', name: 'Classic Mac', price: 15000 },
      trend_score: 0.15,
      predicted_clicks: 20,
      wa_clicks_this_week: 18,
      wa_clicks_last_week: 12,
      wa_clicks_change_percent: 50,
      caption_request: { menu_id: 'm-classic', trend_hint: true },
    });
    expect(recommendations[1].reasons).toEqual([
      'Prediksi tren naik (skor +0,15), perkiraan dilihat 20 kali di periode prediksi.',
      'Klik WhatsApp 7 hari terakhir 18, naik dari 12 pada 7 hari sebelumnya (+50%).',
    ]);
    // Growth from zero has no percentage.
    expect(recommendations[2].reasons).toEqual(['Klik WhatsApp 7 hari terakhir 6, naik dari 0 pada 7 hari sebelumnya.']);
    expect(recommendations[2].wa_clicks_change_percent).toBeNull();
  });

  it('gives no percentage when the week before had fewer than 5 clicks, but keeps the counts', () => {
    const waClicks = [
      { menu_id: 'm-classic', this_week: 3, last_week: 1 },
      { menu_id: 'm-royale', this_week: 8, last_week: 5 },
    ];
    const { recommendations } = rankPromotions({ ...INPUT, trends: [], waClicks });
    const byId = Object.fromEntries(recommendations.map((r) => [r.menu.id, r]));

    expect(byId['m-classic']).toMatchObject({ wa_clicks_this_week: 3, wa_clicks_last_week: 1, wa_clicks_change_percent: null });
    expect(byId['m-classic'].reasons).toEqual(['Klik WhatsApp 7 hari terakhir 3, naik dari 1 pada 7 hari sebelumnya.']);
    expect(byId['m-royale']).toMatchObject({ wa_clicks_change_percent: 60 });
    expect(byId['m-royale'].reasons).toEqual(['Klik WhatsApp 7 hari terakhir 8, naik dari 5 pada 7 hari sebelumnya (+60%).']);
  });

  it('leaves out falling menus and returns forecast info and posting hours', () => {
    const result = rankPromotions(INPUT);

    expect(result.recommendations.map((r) => r.menu.id)).not.toContain('m-teh');
    expect(result.forecast).toMatchObject({ run_id: 'run-1', wape: 0.25, used_synthetic: false });
    expect(result.posting_times).toEqual([
      { channel: 'instagram', hours: [{ hour: 19, clicks: 40 }, { hour: 12, clicks: 25 }] },
      { channel: 'whatsapp', hours: [{ hour: 20, clicks: 30 }] },
    ]);
    expect(result.notes).toEqual([]);
  });

  it('honours limit and notes synthetic clicks', () => {
    const result = rankPromotions({ ...INPUT, limit: 1, includeSynthetic: true });

    expect(result.recommendations).toHaveLength(1);
    expect(result.notes).toContain('Klik WhatsApp termasuk data sintetis.');
  });

  // Classic and Royale both grew by 6 clicks; more clicks this week breaks the tie.
  it('works from clicks alone before the first forecast run', () => {
    const result = rankPromotions({ ...INPUT, run: null, trends: [], postingHours: [] });

    expect(result.forecast).toBeNull();
    expect(result.posting_times).toEqual([]);
    expect(result.recommendations.map((r) => r.menu.name)).toEqual(['Classic Mac', 'Royale Mac']);
    expect(result.notes[0]).toContain('Belum ada hasil prediksi');
  });

  it('returns an empty list with notes when there is no data at all', () => {
    const result = rankPromotions({ menus: INPUT.menus, now: NOW });

    expect(result.recommendations).toEqual([]);
    expect(result.notes).toHaveLength(2);
  });

  it('warns about a stale or synthetic forecast', () => {
    const run = { ...RUN, used_synthetic: true, finished_at: new Date(NOW - 5 * 86_400_000) };

    expect(rankPromotions({ ...INPUT, run }).notes).toEqual([
      'Prediksi terakhir masih memakai data sintetis.',
      'Prediksi terakhir sudah 5 hari; jalankan ulang agar lebih akurat.',
    ]);
  });
});

describe('rankPromotions: predicted numbers (docs/AI_SPEC.md "Prediksi")', () => {
  it.each([
    ['a run WAPE above 0.25', { run: { ...RUN, wape: '0.3100' } }],
    ['a run without WAPE', { run: { ...RUN, wape: null } }],
    ['a menu in rank mode', { trends: [{ menu_id: 'm-dimsum', trend_score: 0.42, predicted_clicks: 35.6, display_mode: 'rank' }] }],
  ])('hides the predicted clicks for %s', (_, override) => {
    const [top] = rankPromotions({ ...INPUT, ...override }).recommendations;

    expect(top.menu.id).toBe('m-dimsum');
    expect(top).toMatchObject({ predicted_clicks: null, display_mode: 'rank' });
    expect(top.reasons[0]).toBe('Prediksi tren naik (skor +0,42).');
  });

  it('hides the predicted clicks when display_mode is missing or empty', () => {
    for (const extra of [{}, { display_mode: undefined }, { display_mode: '' }]) {
      const trends = [{ menu_id: 'm-dimsum', trend_score: 0.42, predicted_clicks: 35.6, ...extra }];
      const [top] = rankPromotions({ ...INPUT, trends }).recommendations;

      expect(top).toMatchObject({ predicted_clicks: null, display_mode: 'rank' });
      expect(top.reasons[0]).toBe('Prediksi tren naik (skor +0,42).');
    }
  });

  it('shows the number for an accurate run and a menu in number mode', () => {
    const trends = [{ menu_id: 'm-dimsum', trend_score: 0.42, predicted_clicks: 35.6, display_mode: 'number' }];
    const [top] = rankPromotions({ ...INPUT, trends }).recommendations;

    expect(top).toMatchObject({ predicted_clicks: 36, display_mode: 'number' });
  });

  it('tells the owner when the run is not accurate enough', () => {
    expect(rankPromotions({ ...INPUT, run: { ...RUN, wape: '0.4000' } }).notes).toContain(
      'Akurasi prediksi belum cukup, jadi angka perkiraan disembunyikan; menu hanya diurutkan.',
    );
  });
});

describe('trendHintFor', () => {
  it.each([
    [{ trendScore: 0.4, thisWeek: 9, lastWeek: 3 }, 'lagi banyak yang tanya lewat WhatsApp minggu ini dan diprediksi makin dicari'],
    [{ thisWeek: 9, lastWeek: 3 }, 'lagi banyak yang tanya lewat WhatsApp minggu ini.'],
    [{ thisWeek: 6, lastWeek: 4 }, 'lagi banyak yang tanya lewat WhatsApp minggu ini.'],
    [{ trendScore: 0.4, thisWeek: 1, lastWeek: 3 }, 'diprediksi bakal makin dicari'],
  ])('describes %o without numbers', (signal, text) => {
    const hint = trendHintFor(signal);

    expect(hint).toContain(text);
    expect(hint).not.toMatch(/\d/);
  });

  it('returns null without a rising signal', () => {
    expect(trendHintFor({ trendScore: -0.2, thisWeek: 2, lastWeek: 2 })).toBeNull();
  });

  it.each([
    ['0 to 1 click', { thisWeek: 1, lastWeek: 0 }],
    ['4 clicks after 2', { thisWeek: 4, lastWeek: 2 }],
  ])('gives no hint for %s, too few to say many people ask', (_, signal) => {
    expect(trendHintFor(signal)).toBeNull();
  });

  it('never claims orders', () => {
    for (const signal of [{ trendScore: 0.4, thisWeek: 9, lastWeek: 3 }, { thisWeek: 9, lastWeek: 3 }, { trendScore: 0.4 }]) {
      expect(trendHintFor(signal)).not.toMatch(/pesan|beli|laris|terjual/i);
    }
  });
});
