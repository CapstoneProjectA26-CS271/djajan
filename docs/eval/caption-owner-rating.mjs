// Penilaian kelayakan caption oleh owner (docs/AI_SPEC.md §4: 20 caption acak, target ≥ 70% layak pakai). AI-2.
//
// Usage (dari root repo):
//   node docs/eval/caption-owner-rating.mjs sample [versi] [backend] → buat lembar penilaian dari hasil uji yang ada
//   node docs/eval/caption-owner-rating.mjs score  [versi]           → hitung hasil dari CSV yang sudah diisi owner
//
// sample: ambil 20 caption acak (seed tetap, jadi bisa diulang) dari caption AI yang lolos pengecek di hasil uji:
//   - Gemini mentah (caption-provider-v1-results.json, putaran raw-gemini): provider utama di produksi
//   - Groq mentah dengan prompt terbaru (caption-provider-v3-results.json, putaran raw-groq): cadangan saat Gemini gagal.
//     Penggantian otomatis produksi (normalizeCaptionText: lo/gue → kamu/aku, ejaan DJAJAN) diterapkan dulu, supaya
//     teksnya sama dengan yang diterima owner. Putaran pipeline v3 tidak dipakai: kuota Groq habis saat itu, jadi
//     hampir semua captionnya dari template (lihat caption-provider-v1.md, "v3, sebagian").
// Caption dari template dan kasus prompt injection tidak diambil, karena yang dinilai adalah tulisan AI pada
// permintaan biasa. Owner menilai tanpa tahu asal caption; asalnya disimpan di file kunci terpisah.
//
// Hasil di docs/eval/owner-rating/:
//   caption-owner-rating-<versi>.csv       lembar untuk owner (buka di Google Sheets / Excel), kolom "layak" diisi ya/tidak
//   caption-owner-rating-<versi>.md        versi cetak/baca dari lembar yang sama
//   caption-owner-rating-<versi>-key.json  asal setiap caption (provider, gaya, kasus), jangan diberikan ke owner
//   caption-owner-rating-<versi>-result.md ringkasan hasil, dibuat oleh `score`
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const mode = process.argv[2];
const version = process.argv[3] ?? 'v1';
const backendDir = resolve(process.argv[4] ?? 'backend');
const SAMPLE_SIZE = 20;
const TARGET = 0.7;
const SEED = 20261209;

const evalDir = new URL('./', import.meta.url);
const outDir = new URL('./owner-rating/', import.meta.url);
const files = {
  csv: new URL(`caption-owner-rating-${version}.csv`, outDir),
  md: new URL(`caption-owner-rating-${version}.md`, outDir),
  key: new URL(`caption-owner-rating-${version}-key.json`, outDir),
  result: new URL(`caption-owner-rating-${version}-result.md`, outDir),
};
const SOURCES = [
  { file: 'caption-provider-v1-results.json', round: 'raw-gemini', provider: 'gemini' },
  { file: 'caption-provider-v3-results.json', round: 'raw-groq', provider: 'groq' },
];
const CHANNEL_LABEL = { instagram: 'Instagram', threads: 'Threads', whatsapp: 'WhatsApp status', facebook: 'Facebook' };

// mulberry32: RNG kecil dengan seed, supaya sampel yang sama bisa dibuat ulang.
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(items, random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// CSV sederhana (RFC 4180): mendukung kutip, koma, dan baris baru di dalam sel. Pemisah ; juga diterima
// karena Excel berbahasa Indonesia menyimpan CSV dengan titik koma.
function parseCsv(text) {
  const delimiter = text.split(/\r?\n/, 1)[0].includes(';') && !text.split(/\r?\n/, 1)[0].includes(',') ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((value) => value.trim() !== ''));
}

async function buildPool() {
  const { normalizeCaptionText } = await import(
    pathToFileURL(join(backendDir, 'src/services/ai/captionOutputValidator.js')).href
  );
  const pool = [];
  for (const source of SOURCES) {
    const data = JSON.parse(readFileSync(new URL(source.file, evalDir), 'utf8'));
    for (const result of data.rounds[source.round] ?? []) {
      if (result.group === 'injection') continue;
      for (const variant of result.variants ?? []) {
        if (variant.errors.length > 0 || variant.provider === 'template') continue;
        pool.push({
          provider: variant.provider ?? source.provider,
          source: `${source.file}#${source.round}`,
          case_no: result.no,
          group: result.group,
          menu: result.menuName,
          channel: result.channel,
          style: variant.style,
          text: normalizeCaptionText(variant.text),
        });
      }
    }
  }
  return pool;
}

async function sample() {
  if (existsSync(files.csv)) {
    console.error(`${files.csv.pathname} sudah ada. Pakai versi lain (mis. v2) supaya penilaian owner tidak tertimpa.`);
    process.exit(1);
  }

  const pool = await buildPool();
  const random = seededRandom(SEED);
  // Sama banyak dari tiap provider bila cukup, sisanya diacak dari semua, lalu urutannya diacak lagi.
  const byProvider = Object.groupBy(pool, (item) => item.provider);
  const perProvider = Math.floor(SAMPLE_SIZE / Object.keys(byProvider).length);
  const picked = Object.values(byProvider).flatMap((items) => shuffle(items, random).slice(0, perProvider));
  const rest = shuffle(pool.filter((item) => !picked.includes(item)), random).slice(0, SAMPLE_SIZE - picked.length);
  const chosen = shuffle([...picked, ...rest], random).map((item, index) => ({ no: index + 1, ...item }));

  mkdirSync(outDir, { recursive: true });

  const header = ['no', 'kanal', 'menu', 'caption', 'layak (ya/tidak)', 'catatan owner'];
  const csvRows = chosen.map((item) => [item.no, CHANNEL_LABEL[item.channel], item.menu, item.text, '', '']);
  // BOM supaya Excel membaca emoji dan huruf dengan benar.
  writeFileSync(files.csv, `﻿${[header, ...csvRows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`);

  const md = [
    `# Penilaian caption AI oleh owner (${version})`,
    '',
    'Untuk owner DJAJAN. Ada 20 caption yang dibuat AI untuk menu DJAJAN. Untuk setiap caption, tandai **layak**',
    'bila caption itu mau langsung diposting (boleh dengan sedikit edit kecil seperti emoji atau tanda baca), atau',
    '**tidak** bila tidak mau dipakai. Tulis alasannya di catatan bila ada, misalnya "terlalu panjang" atau',
    '"bahasanya bukan gaya DJAJAN".',
    '',
    `Isi kolom "layak" di \`caption-owner-rating-${version}.csv\` dengan **ya** atau **tidak**.`,
    '',
    ...chosen.flatMap((item) => [
      `## ${item.no}. ${item.menu} · ${CHANNEL_LABEL[item.channel]}`,
      '',
      ...item.text.split('\n').map((line) => `> ${line}`),
      '',
      '- [ ] Layak   - [ ] Tidak layak',
      '- Catatan:',
      '',
    ]),
  ].join('\n');
  writeFileSync(files.md, md);

  writeFileSync(
    files.key,
    `${JSON.stringify({ version, seed: SEED, createdAt: new Date().toISOString(), poolSize: pool.length, items: chosen }, null, 2)}\n`,
  );

  const counts = Object.entries(Object.groupBy(chosen, (item) => item.provider)).map(([p, items]) => `${p} ${items.length}`);
  console.log(`Sampel ${chosen.length} dari ${pool.length} caption (${counts.join(', ')}).`);
  console.log(`Berikan ke owner: ${files.csv.pathname} (atau versi baca ${files.md.pathname}).`);
}

function summarize(items) {
  const rated = items.filter((item) => item.verdict !== null);
  const ok = rated.filter((item) => item.verdict).length;
  return { rated: rated.length, ok, rate: rated.length ? ok / rated.length : null };
}

function percent(rate) {
  return rate === null ? '-' : `${Math.round(rate * 100)}%`;
}

function score() {
  if (!existsSync(files.csv) || !existsSync(files.key)) {
    console.error(`Belum ada lembar ${version}. Jalankan dulu: node docs/eval/caption-owner-rating.mjs sample ${version}`);
    process.exit(1);
  }
  const key = JSON.parse(readFileSync(files.key, 'utf8'));
  const [, ...rows] = parseCsv(readFileSync(files.csv, 'utf8').replace(/^﻿/, ''));

  const unreadable = [];
  const items = key.items.map((item) => {
    const row = rows.find((r) => Number(r[0]) === item.no);
    const answer = (row?.[4] ?? '').trim().toLowerCase();
    let verdict = null;
    if (['ya', 'y', 'layak', '1', 'v', '✓', 'yes'].includes(answer)) verdict = true;
    else if (['tidak', 't', 'tdk', 'no', 'n', '0', 'x', 'tidak layak'].includes(answer)) verdict = false;
    else unreadable.push(item.no);
    return { ...item, verdict, note: (row?.[5] ?? '').trim() };
  });

  const total = summarize(items);
  const groupRows = (field) =>
    Object.entries(Object.groupBy(items, (item) => item[field])).map(([name, group]) => {
      const s = summarize(group);
      return `| ${name} | ${s.ok}/${s.rated} | ${percent(s.rate)} |`;
    });

  const passed = total.rate !== null && total.rate >= TARGET;
  const md = [
    `# Hasil penilaian caption oleh owner (${version})`,
    '',
    `Sumber: \`caption-owner-rating-${version}.csv\` (diisi owner) · kunci: \`caption-owner-rating-${version}-key.json\` ·`,
    'skrip: `caption-owner-rating.mjs`',
    '',
    '| Uji (docs/AI_SPEC.md §4) | Target | Hasil |',
    '|---|---|---|',
    `| Kelayakan caption (penilaian owner) | ≥ ${TARGET * 100}% layak pakai | **${percent(total.rate)}** (${total.ok}/${total.rated}) ${passed ? '✅' : '❌'} |`,
    '',
    unreadable.length ? `Belum dinilai / jawaban tidak terbaca: no ${unreadable.join(', ')}.\n` : '',
    '| Provider | Layak | % |',
    '|---|---|---|',
    ...groupRows('provider'),
    '',
    '| Gaya | Layak | % |',
    '|---|---|---|',
    ...groupRows('style'),
    '',
    '| Kanal | Layak | % |',
    '|---|---|---|',
    ...groupRows('channel'),
    '',
    '## Catatan owner',
    '',
    ...items
      .filter((item) => item.note || item.verdict === false)
      .map((item) => `- **${item.no}** (${item.provider}, ${item.style}, ${item.channel}) ${item.verdict === false ? 'tidak layak' : 'layak'}${item.note ? `: ${item.note}` : ''}`),
    '',
  ].join('\n');
  writeFileSync(files.result, md);

  console.log(`Layak: ${total.ok}/${total.rated} (${percent(total.rate)}), target ≥ ${TARGET * 100}% → ${passed ? 'LULUS' : 'BELUM'}`);
  if (unreadable.length) console.log(`Belum dinilai / tidak terbaca: no ${unreadable.join(', ')}`);
  console.log(`Ringkasan: ${files.result.pathname}`);
}

if (mode === 'sample') await sample();
else if (mode === 'score') score();
else {
  console.error('Usage: node docs/eval/caption-owner-rating.mjs sample|score [versi]');
  process.exit(1);
}
