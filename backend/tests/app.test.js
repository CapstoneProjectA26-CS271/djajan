import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/repositories/healthRepository.js', () => ({
  pingDatabase: vi.fn(),
}));

const { app } = await import('../src/app.js');
const { pingDatabase } = await import('../src/repositories/healthRepository.js');

describe('GET /health', () => {
  it('returns status ok', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('sets security headers from helmet', async () => {
    const res = await request(app).get('/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('temporary ipcheck log on /health', () => {
  const ipcheckLines = (logSpy) =>
    logSpy.mock.calls.map(([line]) => line).filter((line) => String(line).includes('"ipcheck"'));

  it('logs GET /health?ipcheck=1 with header values cut to 200 characters', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await request(app).get('/health?ipcheck=1').set('X-Forwarded-For', `203.0.113.7, ${'9'.repeat(5000)}`);

    const lines = ipcheckLines(logSpy);
    logSpy.mockRestore();
    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]);
    expect(entry.xff).toHaveLength(200);
    expect(entry.xff.startsWith('203.0.113.7, ')).toBe(true);
  });

  it('does not log other methods, paths, or requests without ipcheck=1', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.mocked(pingDatabase).mockResolvedValue();

    await request(app).post('/health?ipcheck=1');
    await request(app).head('/health?ipcheck=1');
    await request(app).get('/health/db?ipcheck=1');
    await request(app).get('/health');

    const lines = ipcheckLines(logSpy);
    logSpy.mockRestore();
    expect(lines).toEqual([]);
  });
});

describe('GET /health/db', () => {
  beforeEach(() => {
    vi.mocked(pingDatabase).mockReset();
  });

  it('returns status ok when the database answers', async () => {
    vi.mocked(pingDatabase).mockResolvedValue();

    const res = await request(app).get('/health/db');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('returns 503 in error format when the database is unreachable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(pingDatabase).mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:5432'));

    const res = await request(app).get('/health/db');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'error', message: 'Database tidak dapat dihubungi' });
  });
});

describe('CORS', () => {
  it.each(['http://localhost:5173', 'https://djajan-test.vercel.app'])(
    'allows every origin listed in FRONTEND_URL: %s',
    async (origin) => {
      const res = await request(app).get('/health').set('Origin', origin);

      expect(res.headers['access-control-allow-origin']).toBe(origin);
    },
  );

  it('lets the cross-site frontend load responses (Cross-Origin-Resource-Policy)', async () => {
    const res = await request(app).get('/health');

    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });

  it('does not allow other origins', async () => {
    const res = await request(app).get('/health').set('Origin', 'https://evil.example');

    expect(res.headers['access-control-allow-origin']).not.toBe('https://evil.example');
  });
});

describe('error responses', () => {
  it('returns 404 in fail format for unknown routes', async () => {
    const res = await request(app).get('/api/tidak-ada');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ status: 'fail', message: 'Endpoint tidak ditemukan' });
  });

  it('returns 400 in fail format for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/tidak-ada')
      .set('Content-Type', 'application/json')
      .send('{"name":');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ status: 'fail', message: 'Format JSON tidak valid' });
  });

  it('returns 413 in fail format when the body exceeds the size limit', async () => {
    const res = await request(app)
      .post('/api/tidak-ada')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ text: 'a'.repeat(200 * 1024) }));

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ status: 'fail', message: 'Ukuran data terlalu besar' });
  });
});
