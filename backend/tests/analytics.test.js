import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/repositories/analyticsRepository.js', () => ({
  getTotals: vi.fn(),
  getDailyTrend: vi.fn(),
  getChannels: vi.fn(),
  getMenuStats: vi.fn(),
  getCaptionVariantStats: vi.fn(),
}));

const { app } = await import('../src/app.js');
const repo = await import('../src/repositories/analyticsRepository.js');
const { signAccessToken } = await import('../src/services/authService.js');
const { validateSummaryQuery } = await import('../src/validators/analyticsValidator.js');

const AUTH = `Bearer ${signAccessToken({ id: '7d0f3c1e-1b2a-4c3d-8e9f-0a1b2c3d4e5f', email: 'owner@djajan.id' })}`;
const PATH = '/api/admin/analytics/summary';

const TREND = [
  { date: '2026-12-10', sessions: 3, wa_clicks: 1 },
  { date: '2026-12-11', sessions: 1, wa_clicks: 0 },
];
const CHANNELS = [
  { source: 'instagram', sessions: 3, wa_clicks: 1 },
  { source: 'direct', sessions: 1, wa_clicks: 0 },
];
const MENUS = [{ menu_id: '92c09554-e993-445e-a9fb-2b7ebe289270', name: 'Classic Mac', views: 5, wa_clicks: 1 }];
const VARIANTS = [
  {
    group_id: '3f9a1c2e-0000-4000-8000-000000000001', variant: 'a', style: 'promo', channel: 'instagram',
    menu_id: '92c09554-e993-445e-a9fb-2b7ebe289270', menu_name: 'Classic Mac',
    created_at: '2026-12-10T02:00:00.000Z', sessions: 2, wa_clicks: 1,
  },
];

function summary(query = 'from=2026-12-10&to=2026-12-11') {
  return request(app).get(`${PATH}?${query}`).set('Authorization', AUTH);
}

beforeEach(() => {
  vi.mocked(repo.getTotals).mockResolvedValue({ sessions: 4, wa_clicks: 1 });
  vi.mocked(repo.getDailyTrend).mockResolvedValue(TREND);
  vi.mocked(repo.getChannels).mockResolvedValue(CHANNELS);
  vi.mocked(repo.getMenuStats).mockResolvedValue(MENUS);
  vi.mocked(repo.getCaptionVariantStats).mockResolvedValue(VARIANTS);
});

describe('GET /api/admin/analytics/summary', () => {
  it('needs an admin token', async () => {
    const res = await request(app).get(`${PATH}?from=2026-12-10&to=2026-12-11`);

    expect(res.status).toBe(401);
    expect(repo.getTotals).not.toHaveBeenCalled();
  });

  it('returns totals, click rate, trend, channels, menus, and caption variants', async () => {
    const res = await summary();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'success',
      data: {
        from: '2026-12-10',
        to: '2026-12-11',
        include_synthetic: false,
        sessions: 4,
        wa_clicks: 1,
        wa_click_rate: 0.25,
        trend: TREND,
        channels: CHANNELS,
        menus: MENUS,
        variants: VARIANTS,
      },
    });
  });

  it('passes the range to every query, with synthetic data left out by default', async () => {
    await summary();

    const range = { from: '2026-12-10', to: '2026-12-11', includeSynthetic: false };
    for (const query of Object.values(repo)) expect(query).toHaveBeenCalledWith(range);
  });

  it('includes synthetic data when asked', async () => {
    const res = await summary('from=2026-12-10&to=2026-12-11&include_synthetic=true');

    expect(res.body.data.include_synthetic).toBe(true);
    expect(repo.getTotals).toHaveBeenCalledWith(expect.objectContaining({ includeSynthetic: true }));
  });

  it('answers a null click rate when there are no sessions', async () => {
    vi.mocked(repo.getTotals).mockResolvedValue({ sessions: 0, wa_clicks: 0 });

    const res = await summary();

    expect(res.body.data.wa_click_rate).toBeNull();
  });

  it('answers 400 in the fail format for an invalid range', async () => {
    const res = await summary('from=2026-12-11&to=2026-12-10');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ status: 'fail', message: 'from tidak boleh setelah to' });
    expect(repo.getTotals).not.toHaveBeenCalled();
  });
});

describe('validateSummaryQuery', () => {
  it.each([
    [{ to: '2026-12-10' }, 'from wajib berformat YYYY-MM-DD'],
    [{ from: '10-12-2026', to: '2026-12-10' }, 'from wajib berformat YYYY-MM-DD'],
    [{ from: ['2026-12-01', '2026-12-02'], to: '2026-12-10' }, 'from wajib berformat YYYY-MM-DD'],
    [{ from: '2026-12-01', to: '2026-02-30' }, 'to bukan tanggal yang valid'],
    [{ from: '2026-12-01', to: '2026-12-10', include_synthetic: 'ya' }, 'include_synthetic harus true atau false'],
    [{ from: '2025-01-01', to: '2026-01-02' }, 'Rentang tanggal maksimal 366 hari'],
  ])('rejects %o', (query, message) => {
    expect(() => validateSummaryQuery(query)).toThrow(message);
  });

  it('accepts a single day and a whole leap year', () => {
    expect(validateSummaryQuery({ from: '2026-12-10', to: '2026-12-10' })).toEqual({
      from: '2026-12-10', to: '2026-12-10', includeSynthetic: false,
    });
    expect(validateSummaryQuery({ from: '2028-01-01', to: '2028-12-31' }).from).toBe('2028-01-01');
  });
});
