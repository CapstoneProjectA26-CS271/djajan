import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

// The app reads NODE_ENV once at import, so production (trust proxy on) must be set before importing it.
vi.stubEnv('NODE_ENV', 'production');
vi.stubEnv('SUPABASE_URL', 'https://test-project.supabase.co');
vi.stubEnv('SUPABASE_SERVICE_KEY', 'test-service-key');

vi.mock('../src/repositories/adminRepository.js', () => ({
  findAdminByEmail: vi.fn().mockResolvedValue(null),
  findAdminById: vi.fn(),
  findAdminPasswordHash: vi.fn(),
  recordFailedLogin: vi.fn(),
  recordSuccessfulLogin: vi.fn(),
  updateAdminPassword: vi.fn(),
}));

const { app } = await import('../src/app.js');

// X-Forwarded-For as Render delivers it (measured 9 Des 2026): client, Cloudflare edge, Render load balancer.
// The Cloudflare and load balancer addresses change per request.
const viaRender = (client, edge = '172.64.178.203', loadBalancer = '10.30.78.128') =>
  `${client}, ${edge}, ${loadBalancer}`;

function failedLogin(forwardedFor) {
  return request(app)
    .post('/api/auth/login')
    .set('X-Forwarded-For', forwardedFor)
    .send({ email: 'tebak@djajan.id', password: 'salah' });
}

describe('rate limit behind the Render proxy chain', () => {
  it('counts per client IP, not per proxy, and a forged X-Forwarded-For does not escape the limit', async () => {
    for (let i = 1; i <= 5; i += 1) {
      expect((await failedLogin(viaRender('203.0.113.10', '162.158.218.146', `10.29.229.${i}`))).status).toBe(401);
    }

    expect((await failedLogin(viaRender('203.0.113.10'))).status).toBe(429);
    // Cloudflare puts a client-sent X-Forwarded-For in front of the real address (seen on Render).
    expect((await failedLogin(viaRender('1.2.3.4,203.0.113.10'))).status).toBe(429);
    // Another visitor through the same Cloudflare edge and load balancer keeps their own budget.
    expect((await failedLogin(viaRender('198.51.100.20'))).status).toBe(401);
  });
});
