import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Runs the real scripts against an address nothing listens on: the guard must stop them before any query.
const backendDir = fileURLToPath(new URL('..', import.meta.url));

function runScript(script, args, input = '') {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: backendDir,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://postgres.prodref123:secret@127.0.0.1:1/postgres',
    },
    input,
    encoding: 'utf8',
  });
}

describe.each([['scripts/seed-admin.js'], ['scripts/seed-menus.js'], ['scripts/migrate.js']])('%s against production', (script) => {
  it('refuses without --production', () => {
    const result = runScript(script, []);

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/jalankan dengan --production/);
  });

  it('refuses when the typed project ref does not match', () => {
    const result = runScript(script, ['--production'], 'refsalah\n');

    expect(result.stdout).toMatch(/Ketik project ref database tujuan \(prodref123\)/);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Project ref tidak cocok/);
  });
});

describe('scripts/migrate.js status against production', () => {
  it('needs no confirmation because it only reads', () => {
    const result = runScript('scripts/migrate.js', ['status']);

    expect(result.stdout).not.toMatch(/Ketik project ref/);
    expect(result.stderr).not.toMatch(/--production/);
  });
});
