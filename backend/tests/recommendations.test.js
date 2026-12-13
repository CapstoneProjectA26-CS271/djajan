import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/repositories/forecastRepository.js', () => ({
  findLatestPostingTimeRun: vi.fn(),
  findLatestMenuForecastRun: vi.fn(),
  listPostingTimeStats: vi.fn(),
  listMenuForecast: vi.fn(),
}));
vi.mock('../src/repositories/analyticsRepository.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listMenuWaClickWeeks: vi.fn(),
}));
vi.mock('../src/repositories/menuRepository.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listAvailableMenus: vi.fn(),
}));

const { app } = await import('../src/app.js');
const forecastRepository = await import('../src/repositories/forecastRepository.js');
const { listMenuWaClickWeeks } = await import('../src/repositories/analyticsRepository.js');
const { listAvailableMenus } = await import('../src/repositories/menuRepository.js');
const { signAccessToken } = await import('../src/services/authService.js');
const { readTrendHint } = await import('../src/services/recommendationService.js');

const AUTH = `Bearer ${signAccessToken({ id: '7d0f3c1e-1b2a-4c3d-8e9f-0a1b2c3d4e5f', email: 'owner@djajan.id' })}`;
const PATH = '/api/admin/recommendations';
// 13 Dec 18:00 UTC is 14 Dec 01:00 in Jakarta.
const NOW = new Date('2026-12-13T18:00:00Z');
const CLASSIC = 'a1111111-0000-4000-8000-000000000001';
const ROYALE = 'a1111111-0000-4000-8000-000000000002';

function menu(id, name) {
  // cost_price is internal; the endpoint must never pass it on even if a query returned it.
  return { id, slug: name.toLowerCase().replace(' ', '-'), name, price: 25000, cost_price: 12000, image_url: null };
}

function forecastRun(wape, usedSynthetic = true) {
  return { run_id: 'run-1', finished_at: new Date('2026-12-13T17:00:00Z'), data_days: 60, wape, used_synthetic: usedSynthetic };
}

function forecastRow(menuId, numberMode) {
  return { menu_id: menuId, name: 'x', slug: 'x', predicted_clicks_7d: 18.6, trend_score: 0.42, wape: 0.18, number_mode: numberMode };
}

function get(path = PATH) {
  return request(app).get(path).set('Authorization', AUTH);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.mocked(listAvailableMenus).mockResolvedValue([menu(CLASSIC, 'Classic Mac'), menu(ROYALE, 'Royale Mac')]);
  vi.mocked(listMenuWaClickWeeks).mockResolvedValue([]);
  vi.mocked(forecastRepository.findLatestMenuForecastRun).mockResolvedValue(null);
  vi.mocked(forecastRepository.findLatestPostingTimeRun).mockResolvedValue(null);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('GET /api/admin/recommendations', () => {
  it('needs an admin token', async () => {
    const res = await request(app).get(PATH);

    expect(res.status).toBe(401);
    expect(listAvailableMenus).not.toHaveBeenCalled();
  });

  it('answers 200 with run null and clear notes before the first successful forecast', async () => {
    const res = await get();

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      run: null,
      recommendations: [],
      posting_times: [],
      notes: [
        'Belum ada hasil prediksi yang sukses; rekomendasi hanya dari klik WhatsApp.',
        'Belum ada klik WhatsApp dalam 14 hari terakhir.',
      ],
    });
    expect(forecastRepository.listMenuForecast).not.toHaveBeenCalled();
  });

  it('shows the predicted views when the run WAPE is at most 0.25 and the menu is in number mode', async () => {
    vi.mocked(forecastRepository.findLatestMenuForecastRun).mockResolvedValue(forecastRun(0.17));
    vi.mocked(forecastRepository.listMenuForecast).mockResolvedValue([forecastRow(CLASSIC, true)]);

    const res = await get();

    expect(res.status).toBe(200);
    expect(forecastRepository.listMenuForecast).toHaveBeenCalledWith('run-1', 7);
    const [top] = res.body.data.recommendations;
    expect(top).toMatchObject({ trend_score: 0.42, display_mode: 'number', predicted_views: 19 });
    expect(top).not.toHaveProperty('predicted_clicks');
    expect(top.reasons[0]).toBe('Prediksi tren naik (skor +0,42), perkiraan dilihat 19 kali di periode prediksi.');
    expect(top.caption_request).toEqual({ menu_id: CLASSIC, trend_hint: true });
  });

  it.each([
    ['the run WAPE is above 0.25', 0.3, true],
    ['the menu is in rank mode', 0.17, false],
  ])('hides the number when %s', async (_, wape, numberMode) => {
    vi.mocked(forecastRepository.findLatestMenuForecastRun).mockResolvedValue(forecastRun(wape));
    vi.mocked(forecastRepository.listMenuForecast).mockResolvedValue([forecastRow(CLASSIC, numberMode)]);

    const [top] = (await get()).body.data.recommendations;

    expect(top).toMatchObject({ display_mode: 'rank', predicted_views: null });
    expect(top.reasons[0]).toBe('Prediksi tren naik (skor +0,42).');
  });

  it('passes on used_synthetic and says so in the notes', async () => {
    vi.mocked(forecastRepository.findLatestMenuForecastRun).mockResolvedValue(forecastRun(0.17, true));
    vi.mocked(forecastRepository.listMenuForecast).mockResolvedValue([forecastRow(CLASSIC, true)]);

    const { run, notes } = (await get()).body.data;

    expect(run).toEqual({ run_id: 'run-1', finished_at: '2026-12-13T17:00:00.000Z', wape: 0.17, used_synthetic: true });
    expect(notes).toContain('Prediksi terakhir masih memakai data sintetis.');
  });

  it('keeps the click counts but gives no percentage below 5 clicks in the week before', async () => {
    vi.mocked(listMenuWaClickWeeks).mockResolvedValue([
      { menu_id: CLASSIC, this_week: 3, last_week: 1 },
      { menu_id: ROYALE, this_week: 8, last_week: 5 },
    ]);

    const recommendations = (await get()).body.data.recommendations;
    const byId = Object.fromEntries(recommendations.map((r) => [r.menu.id, r]));

    expect(byId[CLASSIC]).toMatchObject({ wa_clicks_this_week: 3, wa_clicks_last_week: 1, wa_clicks_change_percent: null });
    expect(byId[ROYALE]).toMatchObject({ wa_clicks_this_week: 8, wa_clicks_last_week: 5, wa_clicks_change_percent: 60 });
  });

  it('never sends cost_price', async () => {
    vi.mocked(listMenuWaClickWeeks).mockResolvedValue([{ menu_id: CLASSIC, this_week: 3, last_week: 1 }]);

    const res = await get();

    expect(res.body.data.recommendations[0].menu).toEqual({
      id: CLASSIC, slug: 'classic-mac', name: 'Classic Mac', price: 25000, image_url: null,
    });
    expect(JSON.stringify(res.body)).not.toContain('cost_price');
  });

  it('counts clicks up to yesterday in Jakarta, without synthetic data unless asked', async () => {
    await get();
    expect(listMenuWaClickWeeks).toHaveBeenCalledWith({ today: '2026-12-14', includeSynthetic: false });

    const res = await get(`${PATH}?include_synthetic=true`);
    expect(listMenuWaClickWeeks).toHaveBeenLastCalledWith({ today: '2026-12-14', includeSynthetic: true });
    expect(res.body.data.notes).toContain('Klik WhatsApp termasuk data sintetis.');
  });

  it('rejects an include_synthetic that is not true or false', async () => {
    const res = await get(`${PATH}?include_synthetic=yes`);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ status: 'fail', message: 'include_synthetic harus true atau false' });
  });

  it('lists only the recommended posting hours, busiest first', async () => {
    vi.mocked(forecastRepository.findLatestPostingTimeRun).mockResolvedValue(forecastRun(null));
    vi.mocked(forecastRepository.listPostingTimeStats).mockResolvedValue([
      { channel: 'instagram', hour: 12, clicks: 5, is_recommended: true },
      { channel: 'instagram', hour: 19, clicks: 9, is_recommended: true },
      { channel: 'instagram', hour: 3, clicks: 1, is_recommended: false },
      { channel: 'threads', hour: 20, clicks: 7, is_recommended: true },
    ]);

    const { posting_times } = (await get()).body.data;

    expect(forecastRepository.listPostingTimeStats).toHaveBeenCalledWith('run-1', null);
    expect(posting_times).toEqual([
      { channel: 'instagram', hours: [{ hour: 19, clicks: 9 }, { hour: 12, clicks: 5 }] },
      { channel: 'threads', hours: [{ hour: 20, clicks: 7 }] },
    ]);
  });
});

describe('readTrendHint', () => {
  it('uses a real forecast and real clicks for the hint', async () => {
    vi.mocked(forecastRepository.findLatestMenuForecastRun).mockResolvedValue(forecastRun(0.17, false));
    vi.mocked(forecastRepository.listMenuForecast).mockResolvedValue([forecastRow(CLASSIC, true)]);
    vi.mocked(listMenuWaClickWeeks).mockResolvedValue([{ menu_id: CLASSIC, this_week: 8, last_week: 5 }]);

    const hint = await readTrendHint(CLASSIC);

    expect(hint).toBe(
      'Menu ini lagi naik daun: lagi banyak yang tanya lewat WhatsApp minggu ini dan diprediksi makin dicari.',
    );
    expect(listMenuWaClickWeeks).toHaveBeenCalledWith({ today: '2026-12-14', includeSynthetic: false });
  });

  it('ignores a forecast made from synthetic data, because the caption is public', async () => {
    vi.mocked(forecastRepository.findLatestMenuForecastRun).mockResolvedValue(forecastRun(0.17, true));

    expect(await readTrendHint(CLASSIC)).toBeNull();
    expect(forecastRepository.listMenuForecast).not.toHaveBeenCalled();
  });

  it('gives no hint for a menu without a rising signal', async () => {
    vi.mocked(listMenuWaClickWeeks).mockResolvedValue([{ menu_id: ROYALE, this_week: 8, last_week: 5 }]);

    expect(await readTrendHint(CLASSIC)).toBeNull();
  });
});
