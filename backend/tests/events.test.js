import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/repositories/eventRepository.js', () => ({
  insertEvent: vi.fn(),
}));

const { app } = await import('../src/app.js');
const { insertEvent } = await import('../src/repositories/eventRepository.js');

const MENU_ID = '0b9c5d7e-2f4a-4b6c-9d8e-1f2a3b4c5d6e';
let sessionCounter = 0;

// A fresh session per test so the per-session limiter (30/min) never carries over between tests.
function newSession() {
  sessionCounter += 1;
  return `test-session-${sessionCounter}`;
}

function post(body) {
  return request(app).post('/api/events').send(body);
}

beforeEach(() => {
  vi.mocked(insertEvent).mockReset().mockResolvedValue();
});

describe('POST /api/events', () => {
  it('records a wa_click with UTM and returns 201', async () => {
    const session = newSession();
    const res = await post({
      session_id: session,
      event_type: 'wa_click',
      menu_id: MENU_ID,
      utm: { source: 'Instagram', medium: 'Social', campaign: 'classic-mac', content: '3f9a1c2e-b' },
    });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ status: 'success' });
    expect(insertEvent).toHaveBeenCalledWith({
      session_id: session,
      event_type: 'wa_click',
      menu_id: MENU_ID,
      utm_source: 'instagram',
      utm_medium: 'social',
      utm_campaign: 'classic-mac',
      utm_content: '3f9a1c2e-b',
    });
  });

  it('defaults utm_source to direct and menu_id to null for a home page_view', async () => {
    await post({ session_id: newSession(), event_type: 'page_view' });

    expect(vi.mocked(insertEvent).mock.calls[0][0]).toMatchObject({
      event_type: 'page_view',
      menu_id: null,
      utm_source: 'direct',
      utm_medium: null,
    });
  });

  it('accepts JSON sent as text/plain by navigator.sendBeacon', async () => {
    const res = await request(app)
      .post('/api/events')
      .set('Content-Type', 'text/plain;charset=UTF-8')
      .send(JSON.stringify({ session_id: newSession(), event_type: 'menu_view', menu_id: MENU_ID }));

    expect(res.status).toBe(201);
    expect(insertEvent).toHaveBeenCalledTimes(1);
  });

  it('never stores a client-supplied is_synthetic flag', async () => {
    await post({ session_id: newSession(), event_type: 'page_view', is_synthetic: true });

    expect(vi.mocked(insertEvent).mock.calls[0][0]).not.toHaveProperty('is_synthetic');
  });

  it.each([
    ['unknown event_type', { event_type: 'purchase' }, 'event_type tidak dikenal'],
    ['missing session_id', { session_id: undefined }, 'session_id tidak valid'],
    ['too short session_id', { session_id: 'abc' }, 'session_id tidak valid'],
    ['session_id with symbols', { session_id: 'sesi;drop table' }, 'session_id tidak valid'],
    ['menu_view without menu_id', { event_type: 'menu_view', menu_id: null }, 'menu_id wajib untuk menu_view'],
    ['menu_id that is not a UUID', { menu_id: '123' }, 'menu_id harus UUID atau null'],
    ['utm as a string', { utm: 'instagram' }, 'utm harus berupa objek'],
    ['utm value too long', { utm: { campaign: 'a'.repeat(101) } }, /utm.campaign harus teks/],
    ['utm value not text', { utm: { source: 42 } }, /utm.source harus teks/],
  ])('returns 400 for %s', async (_case, override, message) => {
    const res = await post({ session_id: newSession(), event_type: 'page_view', ...override });

    expect(res.status).toBe(400);
    expect(res.body.status).toBe('fail');
    expect(res.body.message).toMatch(message);
    expect(insertEvent).not.toHaveBeenCalled();
  });

  it('returns 400 for malformed text/plain JSON', async () => {
    const res = await request(app).post('/api/events').set('Content-Type', 'text/plain').send('{"session_id":');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ status: 'fail', message: 'Format JSON tidak valid' });
  });

  it('returns 413 for a text/plain body over 2 kb', async () => {
    const res = await request(app)
      .post('/api/events')
      .set('Content-Type', 'text/plain')
      .send(JSON.stringify({ session_id: newSession(), event_type: 'page_view', pad: 'x'.repeat(3000) }));

    expect(res.status).toBe(413);
  });

  it('returns 400 when the menu does not exist', async () => {
    vi.mocked(insertEvent).mockRejectedValue(
      Object.assign(new Error('fk'), { code: '23503', constraint: 'events_menu_id_fkey' }),
    );

    const res = await post({ session_id: newSession(), event_type: 'menu_view', menu_id: MENU_ID });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ status: 'fail', message: 'Menu tidak ditemukan' });
  });

  it('limits one session to 30 events per minute', async () => {
    const session = newSession();
    for (let i = 0; i < 30; i += 1) {
      expect((await post({ session_id: session, event_type: 'page_view' })).status).toBe(201);
    }

    const res = await post({ session_id: session, event_type: 'page_view' });

    expect(res.status).toBe(429);
    expect(res.body.status).toBe('fail');
    // Another session from the same IP is still accepted.
    expect((await post({ session_id: newSession(), event_type: 'page_view' })).status).toBe(201);
  });
});
