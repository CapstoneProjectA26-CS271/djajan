import { createInterface } from 'node:readline/promises';

/**
 * Guard for scripts that write to a production database (NODE_ENV=production): needs the --production flag and
 * the project ref typed back, so a wrong --env-file cannot slip through. Throws before anything is written.
 */
export async function confirmProduction(databaseUrl) {
  if (!process.argv.includes('--production')) {
    throw new Error('NODE_ENV=production: jalankan dengan --production untuk menulis ke database produksi.');
  }
  // Supabase pooler user is "postgres.<ref>"; a local database has no ref, so its hostname stands in.
  const { username, hostname } = new URL(databaseUrl);
  const expected = username.split('.')[1] ?? hostname;
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const typed = await prompt.question(`Ketik project ref database tujuan (${expected}) untuk melanjutkan: `);
  prompt.close();
  if (typed.trim() !== expected) {
    throw new Error('Project ref tidak cocok. Tidak ada perubahan yang dijalankan.');
  }
}
