import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/repositories/forecastRepository.js', () => ({
  findLatestPostingTimeRun: vi.fn(),
  findLatestMenuForecastRun: vi.fn(),
  listPostingTimeStats: vi.fn(),
  listMenuForecast: vi.fn(),
}));

const { app } = await import('../src/app.js');
const repository = await import('../src/repositories/forecastRepository.js');
const { signAccessToken } = await import('../src/services/authService.js');

const AUTH = `Bearer ${signAccessToken({ id: '7d0f3c1e-1b2a-4c3d-8e9f-0a1b2c3d4e5f', email: 'owner@djajan.id' })}`;
const RUN_ID = '5b1e2c3d-0000-4000-8000-000000000001';
const FINISHED_AT = new Date('2026-12-11T09:00:00.000Z');

function run(wape = 0.21) {
  return { run_id: RUN_ID, finished_at: FINISHED_AT, data_days: 60, wape, used_synthetic: true };
}

function menuRow(name, trendScore, numberMode) {
  return {
    menu_id: `menu-${name}`, name, slug: name.toLowerCase(), predicted_clicks_7d: 18.5,
    trend_score: trendScore, wape: 0.18, number_mode: numberMode,
  };
}

function get(path) {
  return request(app).get(path).set('Authorization', AUTH);
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('GET /api/admin/analytics/posting-time', () => {
  const PATH = '/api/admin/analytics/posting-time';

  it('needs an admin token', async () => {
    const res = await request(app).get(PATH);

    expect(res.status).toBe(401);
    expect(repository.findLatestPostingTimeRun).not.toHaveBeenCalled();
  });

  it('fills all 24 hours per channel and puts the busiest channel first', async () => {
    vi.mocked(repository.findLatestPostingTimeRun).mockResolvedValue(run());
    vi.mocked(repository.listPostingTimeStats).mockResolvedValue([
      { channel: 'instagram', hour: 19, clicks: 3, is_recommended: true },
      { channel: 'threads', hour: 12, clicks: 5, is_recommended: true },
      { channel: 'threads', hour: 20, clicks: 4, is_recommended: true },
    ]);

    const res = await get(PATH);

    expect(res.status).toBe(200);
    expect(repository.listPostingTimeStats).toHaveBeenCalledWith(RUN_ID, null);
    const { run: summaryRun, timezone, channels } = res.body.data;
    expect(summaryRun).toEqual({ finished_at: FINISHED_AT.toISOString(), data_days: 60, used_synthetic: true });
    expect(timezone).toBe('Asia/Jakarta');
    expect(channels.map((item) => item.channel)).toEqual(['threads', 'instagram']);
    expect(channels[0].recommended_hours).toEqual([12, 20]);
    expect(channels[0].hours).toHaveLength(24);
    expect(channels[0].hours[0]).toEqual({ hour: 0, clicks: 0 });
    expect(channels[0].hours[20]).toEqual({ hour: 20, clicks: 4 });
  });

  it('passes the channel filter to the repository', async () => {
    vi.mocked(repository.findLatestPostingTimeRun).mockResolvedValue(run());
    vi.mocked(repository.listPostingTimeStats).mockResolvedValue([]);

    const res = await get(`${PATH}?channel=instagram`);

    expect(res.status).toBe(200);
    expect(repository.listPostingTimeStats).toHaveBeenCalledWith(RUN_ID, 'instagram');
    expect(res.body.data.channels).toEqual([]);
  });

  it('returns run null without an error when no run has posting-time rows yet', async () => {
    vi.mocked(repository.findLatestPostingTimeRun).mockResolvedValue(null);

    const res = await get(PATH);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ run: null, timezone: 'Asia/Jakarta', channels: [] });
  });

  it.each(['Instagram', 'insta gram', 'x'.repeat(51), ''])('rejects channel %j', async (channel) => {
    const res = await get(`${PATH}?channel=${encodeURIComponent(channel)}`);

    expect(res.status).toBe(400);
    expect(res.body.status).toBe('fail');
    expect(repository.findLatestPostingTimeRun).not.toHaveBeenCalled();
  });

  it('rejects a repeated channel parameter', async () => {
    const res = await get(`${PATH}?channel=instagram&channel=threads`);

    expect(res.status).toBe(400);
  });
});

describe('GET /api/admin/analytics/forecast', () => {
  const PATH = '/api/admin/analytics/forecast';

  it('needs an admin token', async () => {
    const res = await request(app).get(PATH);

    expect(res.status).toBe(401);
  });

  it('ranks menus and shows numbers only for number-mode menus when the run is accurate enough', async () => {
    vi.mocked(repository.findLatestMenuForecastRun).mockResolvedValue(run(0.21));
    vi.mocked(repository.listMenuForecast).mockResolvedValue([
      menuRow('Signature', 0.42, true),
      menuRow('Deluxe', 0.1, false),
    ]);

    const res = await get(PATH);

    expect(res.status).toBe(200);
    expect(repository.listMenuForecast).toHaveBeenCalledWith(RUN_ID, 7);
    expect(res.body.data).toEqual({
      run: { finished_at: FINISHED_AT.toISOString(), data_days: 60, wape: 0.21, used_synthetic: true },
      show_numbers: true,
      horizon_days: 7,
      menus: [
        {
          rank: 1, menu_id: 'menu-Signature', name: 'Signature', slug: 'signature', trend_score: 0.42,
          display_mode: 'number', predicted_clicks_7d: 18.5, wape: 0.18,
        },
        { rank: 2, menu_id: 'menu-Deluxe', name: 'Deluxe', slug: 'deluxe', trend_score: 0.1, display_mode: 'rank' },
      ],
    });
  });

  it.each([
    ['above 0.25', 0.31],
    ['missing', null],
  ])('hides every number when the run WAPE is %s', async (_label, wape) => {
    vi.mocked(repository.findLatestMenuForecastRun).mockResolvedValue(run(wape));
    vi.mocked(repository.listMenuForecast).mockResolvedValue([menuRow('Signature', 0.42, true)]);

    const res = await get(PATH);

    expect(res.body.data.show_numbers).toBe(false);
    expect(res.body.data.menus[0]).toEqual({
      rank: 1, menu_id: 'menu-Signature', name: 'Signature', slug: 'signature', trend_score: 0.42, display_mode: 'rank',
    });
  });

  it('shows numbers at exactly the 0.25 limit', async () => {
    vi.mocked(repository.findLatestMenuForecastRun).mockResolvedValue(run(0.25));
    vi.mocked(repository.listMenuForecast).mockResolvedValue([menuRow('Signature', 0.42, true)]);

    const res = await get(PATH);

    expect(res.body.data.show_numbers).toBe(true);
    expect(res.body.data.menus[0].display_mode).toBe('number');
  });

  it('returns run null without an error when no forecast has run yet', async () => {
    vi.mocked(repository.findLatestMenuForecastRun).mockResolvedValue(null);

    const res = await get(PATH);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ run: null, show_numbers: false, horizon_days: 7, menus: [] });
    expect(repository.listMenuForecast).not.toHaveBeenCalled();
  });
});
