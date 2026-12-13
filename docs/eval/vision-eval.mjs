// Evaluasi AI Vision (docs/AI_SPEC.md §4: 10 foto daftar menu, cetak + tulisan tangan, target ≥ 80% nama & harga
// benar). AI-2. Memakai extractMenuFromImage dari backend, sama dengan produksi.
//
// Usage (dari root repo):  node docs/eval/vision-eval.mjs [backend] [versi]
// Key dibaca dari backend/.env (GEMINI_API_KEY, GEMINI_MODEL).
//
// Siapkan dulu di docs/eval/vision/:
//   photos/<nama>.jpg|png|webp   foto daftar menu (lihat README.md di folder itu)
//   answers.json                 kunci jawaban: { "<nama file>": { "type": "cetak"|"tulisan tangan",
//                                  "items": [ { "name": "Dimsum Mentai", "price": 25000 } ] } }
//
// Penilaian per item kunci jawaban:
//   - nama benar: sama setelah huruf kecil, tanpa tanda baca, dan spasi dirapikan; beda 1 huruf per 10 huruf masih
//     dianggap benar (salah baca kecil yang owner betulkan sekilas)
//   - harga benar: angka sama persis setelah dinormalkan backend
//   - item benar = nama DAN harga benar. Akurasi = item benar / semua item kunci jawaban.
// Dicatat juga: item karangan (ada di hasil, tidak ada di kunci), item ditandai needs_review, dan latensi.
// Hasil: docs/eval/vision-<versi>-results.json dan ringkasan di layar.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const backendDir = resolve(process.argv[2] ?? 'backend');
const version = process.argv[3] ?? 'v1';
const visionDir = new URL('./vision/', import.meta.url);
const photosDir = new URL('./photos/', visionDir);
const answersFile = new URL('./answers.json', visionDir);
const TARGET = 0.8;
// Jeda antar foto agar tidak kena batas per menit paket gratis Gemini.
const PACE_MS = 4000;
const MIME_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

export function normalizeName(name) {
  return String(name ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function editDistance(a, b) {
  const previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return previous[b.length];
}

/** Same name, allowing one wrong letter per 10 letters. */
export function namesMatch(expected, actual) {
  const a = normalizeName(expected);
  const b = normalizeName(actual);
  if (!a || !b) return false;
  return editDistance(a, b) <= Math.floor(a.length / 10);
}

/**
 * Pairs every answer-key item with the closest unused extracted item by name, then scores name and price.
 * @returns {{ rows: object[], invented: object[] }}
 */
export function scorePhoto(expectedItems, extractedItems) {
  const unused = [...extractedItems];
  const rows = expectedItems.map((expected) => {
    let bestIndex = -1;
    let bestDistance = Infinity;
    unused.forEach((item, index) => {
      const distance = editDistance(normalizeName(expected.name), normalizeName(item.name));
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });
    const candidate = bestIndex >= 0 && namesMatch(expected.name, unused[bestIndex].name) ? unused[bestIndex] : null;
    if (candidate) unused.splice(bestIndex, 1);
    const nameOk = candidate !== null;
    const priceOk = nameOk && candidate.price === expected.price;
    return {
      expected,
      got: candidate && { name: candidate.name, price: candidate.price, price_text: candidate.price_text },
      name_ok: nameOk,
      price_ok: priceOk,
      correct: nameOk && priceOk,
      needs_review: candidate?.needs_review ?? null,
      confidence: candidate?.confidence ?? null,
    };
  });
  return { rows, invented: unused.map(({ name, price, price_text: priceText }) => ({ name, price, price_text: priceText })) };
}

function percent(part, total) {
  return total ? `${Math.round((part / total) * 100)}%` : '-';
}

async function main() {
  if (!existsSync(answersFile) || !existsSync(photosDir)) {
    console.error('Belum ada foto uji. Lihat docs/eval/vision/README.md: isi photos/ dan answers.json dulu.');
    process.exit(1);
  }

  // Isi process.env dari backend/.env sebelum modul AI dimuat.
  const envFile = join(backendDir, '.env');
  if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^([A-Z_]+)=(.*)$/);
      if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].trim();
    }
  }
  const { extractMenuFromImage, isVisionConfigured } = await import(
    pathToFileURL(join(backendDir, 'src/services/ai/visionPipeline.js')).href
  );
  if (!isVisionConfigured()) {
    console.error('GEMINI_API_KEY dan GEMINI_MODEL wajib diisi di backend/.env.');
    process.exit(1);
  }

  const answers = JSON.parse(readFileSync(answersFile, 'utf8'));
  const photos = readdirSync(photosDir).filter((file) => MIME_TYPES[extname(file).toLowerCase()]);
  const missing = photos.filter((file) => !answers[file]);
  if (missing.length) console.warn(`Tanpa kunci jawaban, dilewati: ${missing.join(', ')}`);

  const results = [];
  for (const [index, file] of photos.filter((f) => answers[f]).entries()) {
    if (index > 0) await new Promise((done) => setTimeout(done, PACE_MS));
    const answer = answers[file];
    const image = readFileSync(new URL(file, photosDir));
    const started = Date.now();
    let extracted;
    let error = null;
    try {
      extracted = await extractMenuFromImage({ image, mimeType: MIME_TYPES[extname(file).toLowerCase()] });
    } catch (err) {
      error = err.message;
      extracted = { items: [], warnings: [] };
    }
    const ms = Date.now() - started;
    const { rows, invented } = scorePhoto(answer.items, extracted.items);
    const correct = rows.filter((row) => row.correct).length;
    results.push({ file, type: answer.type ?? null, ms, error, correct, total: rows.length, rows, invented, warnings: extracted.warnings });
    console.log(
      `${file.padEnd(28)} ${String(correct).padStart(2)}/${String(rows.length).padEnd(2)} benar` +
        ` · ${invented.length} karangan · ${(ms / 1000).toFixed(1)} dtk${error ? ` · ERROR ${error}` : ''}`,
    );
  }

  const all = results.flatMap((result) => result.rows.map((row) => ({ ...row, type: result.type })));
  const correct = all.filter((row) => row.correct).length;
  const accuracy = all.length ? correct / all.length : 0;
  const latencies = results.map((r) => r.ms).sort((a, b) => a - b);

  console.log('');
  console.log(`Akurasi nama & harga: ${correct}/${all.length} (${percent(correct, all.length)}), target ≥ ${TARGET * 100}% → ${accuracy >= TARGET ? 'LULUS' : 'BELUM'}`);
  console.log(`  nama benar ${percent(all.filter((r) => r.name_ok).length, all.length)}, harga benar ${percent(all.filter((r) => r.price_ok).length, all.length)}`);
  for (const type of [...new Set(all.map((r) => r.type))]) {
    const group = all.filter((r) => r.type === type);
    console.log(`  ${type ?? 'tanpa jenis'}: ${group.filter((r) => r.correct).length}/${group.length} (${percent(group.filter((r) => r.correct).length, group.length)})`);
  }
  const wrong = all.filter((r) => !r.correct);
  console.log(`Item salah yang ditandai needs_review: ${wrong.filter((r) => r.needs_review !== false).length}/${wrong.length}` +
    ' (yang tidak ditemukan sama sekali ikut dihitung tertandai, karena owner pasti menambahkannya manual)');
  console.log(`Item karangan: ${results.reduce((sum, r) => sum + r.invented.length, 0)}`);
  if (latencies.length) {
    console.log(`Latensi median ${(latencies[Math.floor(latencies.length / 2)] / 1000).toFixed(1)} dtk, maks ${(latencies.at(-1) / 1000).toFixed(1)} dtk`);
  }

  const output = {
    ranAt: new Date().toISOString(),
    model: process.env.GEMINI_MODEL,
    summary: { correct, total: all.length, accuracy, target: TARGET },
    results,
  };
  const outFile = new URL(`./vision-${version}-results.json`, import.meta.url);
  writeFileSync(outFile, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`Data mentah: ${outFile.pathname}`);
}

// Run only when started as a script, so the scoring functions can be imported and tested on their own.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
