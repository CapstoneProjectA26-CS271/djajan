import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

// The real env with a token the tests can switch off; the object is shared with the service.
const { env } = vi.hoisted(() => ({ env: {} }));
vi.mock('../src/config/env.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { env: Object.assign(env, actual.env) };
});

const { app } = await import('../src/app.js');
const { forecastRefreshLimiter } = await import('../src/middleware/rateLimit.js');
const { signAccessToken } = await import('../src/services/authService.js');

const AUTH = `Bearer ${signAccessToken({ id: '7d0f3c1e-1b2a-4c3d-8e9f-0a1b2c3d4e5f', email: 'owner@djajan.id' })}`;
const PATH = '/api/admin/forecast/refresh';
const DISPATCH_URL =
  'https://api.github.com/repos/CapstoneProjectA26-CS271/djajan/actions/workflows/forecast.yml/dispatches';

const fetchMock = vi.fn();

function refresh() {
  return request(app).post(PATH).set('Authorization', AUTH);
}

beforeEach(() => {
  env.GITHUB_DISPATCH_TOKEN = 'github_pat_test';
  forecastRefreshLimiter.resetKey('forecast-refresh');
  fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('POST /api/admin/forecast/refresh', () => {
  it('needs an admin token', async () => {
    const res = await request(app).post(PATH);

    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('dispatches forecast.yml on main and answers 202', async () => {
    const res = await refresh();

    expect(res.status).toBe(202);
    expect(res.body.status).toBe('success');
    expect(Date.parse(res.body.data.requested_at)).not.toBeNaN();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(DISPATCH_URL);
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer github_pat_test');
    expect(JSON.parse(options.body)).toEqual({ ref: 'main' });
  });

  it('allows one refresh per 10 minutes', async () => {
    expect((await refresh()).status).toBe(202);

    const res = await refresh();

    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      status: 'fail',
      message: 'Prediksi baru saja diminta untuk diperbarui. Coba lagi dalam 10 menit.',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('answers 503 without calling GitHub when no token is set', async () => {
    env.GITHUB_DISPATCH_TOKEN = null;

    const res = await refresh();

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'error', message: 'Pembaruan prediksi belum diaktifkan.' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 503 when GitHub rejects the dispatch, without using up the 10-minute slot', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"message":"Bad credentials"}', { status: 401 }));

    const res = await refresh();

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'error', message: 'Gagal meminta pembaruan prediksi. Coba lagi nanti.' });
    expect((await refresh()).status).toBe(202);
  });

  it('still answers 503 when the body of a GitHub error cannot be read', async () => {
    const unreadable = new Response(null, { status: 502 });
    vi.spyOn(unreadable, 'text').mockRejectedValue(new TypeError('terminated'));
    fetchMock.mockResolvedValueOnce(unreadable);

    const res = await refresh();

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'error', message: 'Gagal meminta pembaruan prediksi. Coba lagi nanti.' });
  });

  it('answers 503 when GitHub cannot be reached', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));

    const res = await refresh();

    expect(res.status).toBe(503);
    expect(res.body.message).toBe('Gagal meminta pembaruan prediksi. Coba lagi nanti.');
  });
});
