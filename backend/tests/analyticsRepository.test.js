import { describe, it, expect, vi, beforeEach } from 'vitest';

const client = { query: vi.fn(), release: vi.fn() };
vi.mock('../src/db/pool.js', () => ({ pool: { connect: vi.fn() } }));

const { pool } = await import('../src/db/pool.js');
const { readSummarySnapshot } = await import('../src/repositories/analyticsRepository.js');

const RANGE = { from: '2026-12-10', to: '2026-12-16', includeSynthetic: false };
const statements = () => client.query.mock.calls.map(([sql]) => sql.trim().split(/\s+/).slice(0, 4).join(' '));

beforeEach(() => {
  vi.mocked(pool.connect).mockReset().mockResolvedValue(client);
  client.query.mockReset().mockResolvedValue({ rows: [{ sessions: 0, wa_clicks: 0 }] });
  client.release.mockReset();
});

describe('readSummarySnapshot', () => {
  // Separate queries outside one snapshot could count a new session in the total but not in the channels.
  it('runs every query on one connection inside one read-only REPEATABLE READ transaction', async () => {
    await readSummarySnapshot(RANGE);

    expect(pool.connect).toHaveBeenCalledTimes(1);
    const sql = statements();
    expect(client.query.mock.calls[0][0]).toBe('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    expect(sql.at(-1)).toBe('COMMIT');
    expect(sql).toHaveLength(7);
    for (const [, params] of client.query.mock.calls.slice(1, -1)) {
      expect(params).toEqual(['2026-12-10', '2026-12-16', false]);
    }
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('rolls back, releases the connection, and rethrows when a query fails', async () => {
    const failure = new Error('query gagal');
    client.query.mockImplementation(async (sql) => {
      if (sql.includes('generate_series')) throw failure;
      return { rows: [{ sessions: 0, wa_clicks: 0 }] };
    });

    await expect(readSummarySnapshot(RANGE)).rejects.toBe(failure);
    expect(statements()).toContain('ROLLBACK');
    expect(statements()).not.toContain('COMMIT');
    expect(client.release).toHaveBeenCalledTimes(1);
  });
});
