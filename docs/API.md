# API Contract (REST, JSON)

Base URL: `/api`. Kontrak antar frontend, backend, dan tim Data/AI. Versi OpenAPI lengkap disusun FS-1 di
`backend/openapi.yaml` dan harus konsisten dengan dokumen ini.

## Konvensi

- Sukses: `{ "status": "success", "data": { ... } }`
- Gagal validasi / bisnis (4xx): `{ "status": "fail", "message": "Pesan dalam Bahasa Indonesia" }`
- Error server (5xx): `{ "status": "error", "message": "Terjadi kesalahan pada server" }` (tanpa detail internal)
- Auth admin: header `Authorization: Bearer <JWT>`; masa berlaku token 8 jam.
- Kode status: 200, 201, 400 (validasi), 401 (belum login), 403, 404, 413 (file terlalu besar), 429 (rate limit), 500, 503 (layanan pendukung tidak tersedia: AI, penyimpanan foto, database).

## Publik

| Method | Path | Keterangan |
|---|---|---|
| GET | `/health` | `{ status: "ok" }` |
| GET | `/health/db` | Cek koneksi database (`select 1`): `200 { status: "ok" }` atau `503 { status: "error", message }` |
| GET | `/api/menus?category=` | Daftar menu tersedia (tidak termasuk yang dihapus) → `{ menus: [...] }`, urut kategori lalu nama |
| GET | `/api/menus/:slug` | Detail satu menu → `{ menu }`. Menu yang sedang habis tetap dikembalikan (`is_available: false`); yang dihapus → 404 |
| POST | `/api/events` | Catat event pengunjung → `201`. Rate limit 60/menit per IP dan 30/menit per `session_id` |

`POST /api/events` body:
```json
{
  "session_id": "b7c1…",
  "event_type": "wa_click",
  "menu_id": "uuid-or-null",
  "utm": { "source": "instagram", "medium": "social", "campaign": "dimsum-mentai", "content": "3f9a1c2e-b" }
}
```
Respons `201 { "status": "success" }`. Event dengan `event_type` tidak dikenal → 400.

Aturan `POST /api/events`:

- Content-Type `application/json` **atau** `text/plain` berisi JSON. Katalog memakai `navigator.sendBeacon` dengan
  string (`text/plain`) karena hanya itu yang bisa dikirim lintas-origin tanpa preflight CORS. Body maksimal 2 kb.
- `session_id`: 8–64 karakter `A–Z a–z 0–9 _ -` (katalog memakai `crypto.randomUUID()` per tab, di sessionStorage).
- `event_type`: `page_view` | `menu_view` | `wa_click`. `menu_view` wajib punya `menu_id`; `page_view` beranda dan
  `wa_click` boleh `null`. `menu_id` harus UUID menu yang ada (bukan UUID → 400, tidak ada → 400 "Menu tidak ditemukan").
- `utm` opsional; tiap field teks ≤ 100 karakter. `source` dan `medium` disimpan huruf kecil; tanpa `source` →
  `direct`. UTM diambil katalog dari URL pertama yang dibuka dan dipakai untuk semua event di sesi itu.
- `is_synthetic` dari klien diabaikan: event lewat API selalu `false`. Tidak ada IP atau data pengunjung yang disimpan.

Field menu publik: `id, slug, name, category, price, description, image_url, is_available, updated_at`.
`cost_price` **tidak pernah** dikirim ke endpoint publik. Filter `category` tidak peka huruf besar/kecil.

## Auth

| Method | Path | Keterangan |
|---|---|---|
| POST | `/api/auth/login` | `{ email, password }` → `{ token }`. 5x gagal → 429 + jeda 15 menit |
| GET | `/api/auth/me` | Data admin yang sedang login → `{ admin: { id, email, created_at } }` |
| PATCH | `/api/auth/password` | Ganti password (wajib JWT). Body `{ current_password, new_password }` → `{ "status": "success", "message": "Password berhasil diubah" }` |

Login:
- Email/password salah → `401 "Email atau password salah"` (pesan sama untuk email yang tidak terdaftar).
- Dua lapis batas, keduanya → 429: per akun (5x password salah → akun dikunci 15 menit, disimpan di
  `admins.locked_until`) dan per IP (5 percobaan gagal per 15 menit, lintas email).
- Login sukses mengosongkan hitungan gagal akun.

Ganti password:

- `new_password` minimal 12 karakter, maksimal 72 byte (batas bcrypt), dan harus berbeda dari
  `current_password`. Input tidak valid → 400.
- `current_password` salah → **400** `"Password lama salah"`, bukan 401, supaya frontend tidak me-logout owner.
- 5 percobaan gagal per akun (bukan per IP) dalam 15 menit → 429.
- Sukses juga membuka kunci login akun. Token lama **tetap berlaku** sampai kedaluwarsa (8 jam), karena belum
  ada pencabutan token.

Token tidak ada / tidak valid / kedaluwarsa → 401. Saat 401 di rute admin, frontend menghapus token dan
mengarahkan ke halaman login. Semua path di bawah `/api/admin/` membalas 401 tanpa token, termasuk path yang
tidak ada.

## Admin – Menu

| Method | Path | Keterangan |
|---|---|---|
| GET | `/api/admin/menus` | Semua menu (termasuk tidak tersedia) → `{ menus: [...] }` |
| GET | `/api/admin/menus/:id` | Detail satu menu untuk form edit → `{ menu }` |
| POST | `/api/admin/menus` | Buat menu → `201 { menu }`. Body: `name, category, price, description?, image_url?, cost_price?, is_available?` |
| PUT | `/api/admin/menus/:id` | Ubah menu → `{ menu }`. Body: **hanya field yang diubah** (minimal satu); `null` mengosongkan field opsional |
| DELETE | `/api/admin/menus/:id` | Soft delete → `{ id }` |
| POST | `/api/admin/uploads` | `multipart/form-data` field `image`; jpg/png/webp; ≤ 2 MB → `201 { url }` |

Validasi: `name` 1–100 karakter, `price` integer > 0, `description` ≤ 500 karakter. Slug dibuat backend.
Rinciannya:

- `price` dan `cost_price` harus **number** integer (bukan string `"25000"`), maksimal 10.000.000; `cost_price` ≥ 0.
- `category` 1–50 karakter, disimpan huruf kecil. `image_url` harus `http://` / `https://`.
- Teks di-trim; `description`/`image_url` kosong disimpan `null`. `is_available` boolean, default `true`.
- Field tak dikenal diabaikan, termasuk `slug` dari klien.
- Slug dibuat dari nama saat menu dibuat dan **tidak berubah** walau nama diganti (dipakai di tautan &
  `utm_campaign`). Slug yang sudah dipakai, termasuk oleh menu terhapus, diberi akhiran `-2`, `-3`, ….
- `cost_price` hanya muncul di respons admin.
- `:id` bukan UUID atau menu sudah dihapus → 404 `"Menu tidak ditemukan"`.

Upload foto (`POST /api/admin/uploads`):

- Tepat satu file di field `image`, tanpa field lain. Jenis file dicek dari **isi** file (JPG/PNG/WEBP), bukan dari
  nama atau `Content-Type` → selain itu 400 `"Format foto harus JPG, PNG, atau WEBP"`.
- Lebih dari 2 MB → 413 `"Ukuran foto maksimal 2 MB"`. 30 unggahan per admin per 10 menit → 429.
- `url` adalah URL publik Supabase Storage; kirim sebagai `image_url` saat `POST`/`PUT /api/admin/menus`.
- Penyimpanan belum dikonfigurasi atau Supabase gagal → 503 `{ "status": "error" }`.
- Foto yang diunggah tapi tidak jadi dipakai menu tetap tersimpan (belum ada pembersihan otomatis).

## Admin – AI

| Method | Path | Keterangan |
|---|---|---|
| POST | `/api/admin/ai/captions` | Buat 3 varian caption |
| PATCH | `/api/admin/captions/:id/feedback` | `{ feedback: "like"|"dislike"|"edited", edited_content? }` |
| GET | `/api/admin/captions?menu_id=` | Riwayat caption |
| POST | `/api/admin/ai/vision/extract` | `multipart/form-data` field `image` → draf menu dari foto |

`POST /api/admin/ai/captions` body:
```json
{ "menu_id": "uuid", "channel": "instagram", "style": "promo", "promo_price": 20000, "extra_note": "promo akhir pekan", "trend_hint": true }
```
`extra_note` ≤ 200 karakter (diperlakukan sebagai data, bukan instruksi; baris baru dan karakter kontrol dirapikan
jadi satu spasi). `style` opsional: `promo` | `soft_selling` | `interaksi`; tanpa `style` ketiga varian memakai ketiga
gaya itu. `channel`: `instagram` | `threads` | `whatsapp` | `facebook`. `promo_price` opsional, bilangan bulat dan harus
lebih kecil dari harga menu. Caption hanya boleh menyebut penawaran (gratis, diskon, promo X%, beli 1 gratis 1, dst.)
bila `promo_price` diisi; aturannya di `docs/AI_SPEC.md`. `trend_hint` opsional, **hanya boolean** (default `false`;
teks atau `"true"` → 400). Bila `true`, server sendiri menulis petunjuk tanpa angka dari sinyal tren menu (mis. "Menu ini
lagi naik daun: lagi banyak yang tanya lewat WhatsApp minggu ini.") dan menaruhnya di field data `trend_hint` prompt.
Sumbernya hanya data asli: run prediksi dari data sintetis diabaikan dan klik sintetis tidak dihitung, karena caption
bersifat publik. "Banyak yang tanya" hanya dipakai bila klik WA minggu ini ≥ 5 dan naik dari minggu lalu; petunjuk
tidak pernah mengklaim pesanan. Tanpa sinyal naik, caption dibuat tanpa petunjuk. Respons **201**:
```json
{
  "status": "success",
  "data": {
    "group_id": "uuid",
    "provider": "gemini",
    "variants": [
      {
        "id": "uuid", "variant": "a", "style": "promo", "content": "…Rp20.000…", "provider": "gemini",
        "utm_url": "https://djajan.vercel.app/menu/royale-mac?utm_source=instagram&utm_medium=social&utm_campaign=royale-mac&utm_content=3f9a1c2e-a"
      }
    ]
  }
}
```
- `provider` di `data` = sumber varian pertama yang bukan template; tiap varian punya `provider` sendiri
  (`gemini` | `groq` | `template`), karena varian yang tetap salah setelah perbaikan diganti template.
- `utm_url` membuka halaman detail menu di `PUBLIC_SITE_URL` (default: origin pertama `FRONTEND_URL`).
- Waktu tunggu: Gemini maks 15 detik, lalu Groq maks 8 detik, lalu template (terburuk ±23 detik). LLM mati tidak
  membuat request gagal: ketiga varian dari template.
- 400: body tidak valid atau `promo_price` ≥ harga menu. 404: menu tidak ada/terhapus.
  429: lebih dari 10 permintaan AI per admin per menit.

`POST /api/admin/ai/vision/extract` respons:
```json
{
  "status": "success",
  "data": {
    "items": [
      { "name": "Dimsum Mentai", "price": 25000, "price_text": "25k", "confidence": 0.92, "needs_review": false },
      { "name": "Es Teh", "price": null, "price_text": null, "confidence": 0.4, "needs_review": true }
    ],
    "warnings": ["Harga Es Teh tidak terbaca, isi manual."]
  }
}
```
- Hasil **tidak** disimpan otomatis; owner mengecek draf di form menu (docs/AI_SPEC.md §2).
- Foto: satu file di field `image`, JPG/PNG/WEBP (dicek dari isi file), maksimal **10 MB** dan **40 megapiksel**.
  Backend memutar foto sesuai EXIF, memperkecil sisi terpanjang ke ≤ 1600 px, lalu mengirim ulang sebagai JPEG.
  Re-encode ini **membuang semua metadata** (EXIF, lokasi GPS, ICC), jadi metadata tidak ikut terkirim ke Gemini.
- `price` integer rupiah atau `null` (tidak terbaca); `price_text` = harga persis seperti di foto.
  `needs_review = true` bila `confidence < 0.6`, `price` `null`, atau harga diasumsikan (mis. `25` dibaca `25000`).
  Maksimal 50 item dan 10 warning.
- Waktu proses: maksimal **30 detik** sejak foto selesai diunggah ke backend, mencakup antrean resize, Gemini, dan
  1x percobaan ulang bila balasan Gemini bukan JSON (`GEMINI_VISION_TIMEOUT_MS`, default 30000). Timeout tidak dicoba
  ulang → 503. Biasanya 2–3 detik. Waktu unggah foto bergantung jaringan pengguna dan **tidak** termasuk, jadi batas
  tunggu di frontend = 30 detik + waktu unggah.
- Foto diperkecil satu per satu; antrean maksimal 3 foto. Antrean penuh saat foto masuk, atau sisa waktu < 5 detik
  saat giliran resize tiba → 503 "AI Vision sedang sibuk. Coba lagi sebentar lagi." (aman dicoba ulang).
- 400: tanpa foto, bukan JPG/PNG/WEBP, atau foto rusak. 413: lebih dari 10 MB atau 40 megapiksel.
  429: batas AI bersama caption (10 per admin per menit). 503: Gemini belum dikonfigurasi, mati, timeout, atau dua
  kali membalas format salah ("AI Vision sedang tidak bisa dipakai. Isi menu secara manual."), atau antrean
  penuh ("AI Vision sedang sibuk. Coba lagi sebentar lagi.").

## Admin – Analytics & Rekomendasi

`summary` menerima `?from=YYYY-MM-DD&to=YYYY-MM-DD&include_synthetic=true|false` (tanggal Asia/Jakarta). `forecast` dan
`posting-time` membaca hasil run prediksi terakhir yang sukses, tanpa rentang tanggal.

| Method | Path | Data |
|---|---|---|
| GET | `/api/admin/analytics/summary` | sesi, klik WA, rasio, tren harian, kanal, menu, varian caption (satu request untuk Dashboard) |
| GET | `/api/admin/analytics/forecast` | menu terurut naik daun dari run prediksi terakhir; angka hanya bila cukup akurat (detail di bawah) |
| GET | `/api/admin/analytics/posting-time` | klik WA per jam & jam rekomendasi per kanal (`?channel=` opsional) |
| GET | `/api/admin/recommendations` | maks. 3 menu yang disarankan dipromosikan + alasan, jam posting, catatan (detail di bawah) |
| POST | `/api/admin/forecast/refresh` | Memicu workflow prediksi (202 Accepted); maks 1x per 10 menit |
| GET | `/api/admin/forecast/runs?limit=5` | status run terakhir |

Endpoint terpisah `analytics/menus`, `analytics/channels`, dan `analytics/variants` di rencana awal digabung ke
`summary` (keputusan 9 Des 2026), karena Dashboard memuat semuanya sekaligus.

`GET /api/admin/analytics/summary?from=2026-12-10&to=2026-12-16&include_synthetic=false` respons:
```json
{
  "status": "success",
  "data": {
    "from": "2026-12-10", "to": "2026-12-16", "include_synthetic": false,
    "sessions": 120, "wa_clicks": 18, "wa_click_rate": 0.15,
    "trend": [ { "date": "2026-12-10", "sessions": 20, "wa_clicks": 3 } ],
    "channels": [ { "source": "instagram", "sessions": 70, "wa_clicks": 12 } ],
    "menus": [ { "menu_id": "uuid", "name": "Classic Mac", "views": 40, "wa_clicks": 9 } ],
    "variants": [
      {
        "group_id": "uuid", "variant": "a", "style": "promo", "channel": "instagram",
        "menu_id": "uuid", "menu_name": "Classic Mac", "created_at": "2026-12-10T03:00:00.000Z",
        "sessions": 15, "wa_clicks": 4
      }
    ]
  }
}
```
- `from`/`to` wajib, tanggal kalender Asia/Jakarta (keduanya inklusif, paling awal 2000-01-01), maksimal 366 hari. `include_synthetic`
  default `false`; bila `true` data sintetis ikut dihitung (Dashboard wajib memberi label).
- `sessions`: jumlah `session_id` unik yang punya event dalam rentang. `wa_clicks`: jumlah event `wa_click`.
  `wa_click_rate` = `wa_clicks / sessions`, `null` bila belum ada sesi.
- `trend`: satu baris per hari dalam rentang, hari tanpa data bernilai 0. Sesi yang melewati tengah malam
  terhitung di kedua hari, jadi jumlah `trend[].sessions` bisa sedikit lebih besar dari `sessions`.
- `channels` (**atribusi first-touch**): tiap sesi masuk ke `utm_source` event pertamanya dalam rentang, dan semua
  klik WA sesi itu ikut ke kanal yang sama. Jumlah `channels[].sessions` = `sessions`. Tanpa UTM = `direct`. Urut
  sesi terbanyak.
- `menus`: semua menu yang belum dihapus, termasuk yang belum punya event. `views` = jumlah `menu_view`. Urut klik
  WA terbanyak, lalu `views`.
- `variants`: 10 grup caption terbaru yang **dibuat** dalam rentang, satu baris per varian (urut grup terbaru, lalu
  `variant`). Kunjungan dicocokkan lewat `utm_content` caption (`<8 karakter group_id>-<varian>`), dihitung dari
  event dalam rentang. Varian yang belum dikunjungi tetap muncul dengan 0.
- Semua angka dalam satu respons dihitung dari satu snapshot database (transaksi `REPEATABLE READ`), jadi event yang
  masuk saat laporan dihitung ikut di semua angka atau tidak sama sekali.
- 400: tanggal tidak valid atau sebelum 2000-01-01, `from` setelah `to`, atau rentang > 366 hari.

`GET /api/admin/analytics/posting-time?channel=instagram` respons:
```json
{
  "status": "success",
  "data": {
    "run": { "finished_at": "2026-12-11T09:00:00.000Z", "data_days": 30, "used_synthetic": true },
    "timezone": "Asia/Jakarta",
    "channels": [
      {
        "channel": "instagram",
        "recommended_hours": [19, 20, 21],
        "hours": [ { "hour": 0, "clicks": 0 }, { "hour": 1, "clicks": 0 } ]
      }
    ]
  }
}
```
- Sumber: `posting_time_stats` dari run terbaru berstatus `success` yang punya baris di tabel itu.
- `channel` opsional: `utm_source` huruf kecil (`a-z`, `0-9`, `-`, `_`, maksimal 50 karakter). Tanpa `channel` semua kanal
  dikirim. Kanal tanpa data → `channels: []`.
- `hours` selalu 24 baris (jam Asia/Jakarta 0–23), jam tanpa klik bernilai 0. `recommended_hours` = jam dengan
  `is_recommended` (maks. 3 jam teratas, urut jam). Kanal urut total klik terbanyak.
- Belum ada run → `run: null`, `channels: []` (200, bukan error). `run.used_synthetic = true` wajib diberi label.
- 400: `channel` tidak valid atau dikirim lebih dari sekali.

`GET /api/admin/analytics/forecast` respons:
```json
{
  "status": "success",
  "data": {
    "run": { "finished_at": "2026-12-11T09:00:00.000Z", "data_days": 60, "wape": 0.21, "used_synthetic": true },
    "show_numbers": true,
    "horizon_days": 7,
    "menus": [
      {
        "rank": 1, "menu_id": "uuid", "name": "Signature Mac", "slug": "signature-mac", "trend_score": 0.42,
        "display_mode": "number", "predicted_clicks_7d": 18.5, "wape": 0.18
      },
      { "rank": 2, "menu_id": "uuid", "name": "Deluxe Mac", "slug": "deluxe-mac", "trend_score": 0.1, "display_mode": "rank" }
    ]
  }
}
```
- Sumber: `menu_forecast` dari run terbaru berstatus `success` yang punya baris di tabel itu. Menu yang sudah dihapus
  tidak ikut.
- `predicted_clicks_7d` = jumlah `predicted_clicks` pada 7 tanggal prediksi pertama run itu. Model v1 memprediksi
  event `menu_view`, jadi tampilkan sebagai **"perkiraan dilihat"**, bukan klik WhatsApp (lihat `docs/AI_SPEC.md`).
- Urut `trend_score` tertinggi (`null` di akhir), lalu `predicted_clicks_7d`, lalu nama. `rank` mulai dari 1.
- `show_numbers` = `run.wape` ≤ 0.25. Bila `false` (WAPE > 0.25 atau `null`) semua menu `display_mode: "rank"`.
  Selain itu `display_mode` mengikuti `menu_forecast.display_mode` (lihat `docs/AI_SPEC.md`, "Prediksi").
- `predicted_clicks_7d` dan `wape` menu **hanya** ada bila `display_mode` = `"number"`.
- Belum ada run → `run: null`, `show_numbers: false`, `menus: []` (200, bukan error).

`POST /api/admin/forecast/refresh` (tanpa body) memicu workflow `forecast.yml` di branch `main` lewat GitHub API, memakai
nilai default input workflow. Respons 202:
```json
{ "status": "success", "data": { "requested_at": "2026-12-12T15:00:00.000Z" } }
```
- 202 hanya berarti workflow sudah diminta jalan. Hasilnya muncul di `forecast` dan `posting-time` beberapa menit
  kemudian, setelah run selesai.
- Maks. 1 permintaan berhasil per 10 menit untuk seluruh aplikasi (bukan per admin) → 429. Permintaan yang gagal (503)
  tidak dihitung.
- 503 `"Pembaruan prediksi belum diaktifkan."` bila `GITHUB_DISPATCH_TOKEN` kosong. Di production token ini sengaja
  dikosongkan selama workflow masih menulis ke database dev.
- 503 `"Gagal meminta pembaruan prediksi. Coba lagi nanti."` bila GitHub menolak atau tidak bisa dihubungi (batas 10 detik).

`GET /api/admin/recommendations?include_synthetic=false` respons:
```json
{
  "status": "success",
  "data": {
    "run": { "run_id": "uuid", "finished_at": "2026-12-11T09:00:00.000Z", "wape": 0.17, "used_synthetic": true },
    "recommendations": [
      {
        "menu": { "id": "uuid", "slug": "signature-mac", "name": "Signature Mac", "price": 25000, "image_url": null },
        "trend_score": 0.42, "display_mode": "number", "predicted_views": 19,
        "wa_clicks_this_week": 8, "wa_clicks_last_week": 5, "wa_clicks_change_percent": 60,
        "reasons": [
          "Prediksi tren naik (skor +0,42), perkiraan dilihat 19 kali di periode prediksi.",
          "Klik WhatsApp 7 hari terakhir 8, naik dari 5 pada 7 hari sebelumnya (+60%)."
        ],
        "caption_request": { "menu_id": "uuid", "trend_hint": true }
      }
    ],
    "posting_times": [{ "channel": "instagram", "hours": [{ "hour": 19, "clicks": 12 }, { "hour": 12, "clicks": 9 }] }],
    "notes": ["Prediksi terakhir masih memakai data sintetis."]
  }
}
```
- Pemilihan menu deterministik di backend (`docs/AI_SPEC.md` §3), tanpa LLM: kandidat = menu tersedia dengan
  `trend_score` > 0 atau klik WA naik dari minggu sebelumnya. Urut `trend_score`, lalu kenaikan klik, lalu klik minggu
  ini, lalu nama. Maksimal 3 menu.
- `run` = run prediksi menu yang sama dengan `analytics/forecast` (`null` bila belum ada run sukses). `used_synthetic`
  true → dashboard wajib memberi label data sintetis.
- `predicted_views` = perkiraan **dilihat** (`menu_view`) 7 hari, bukan klik WhatsApp; tampilkan sebagai
  "perkiraan dilihat". Hanya terisi bila `run.wape` ≤ 0.25 **dan** menu ber-`display_mode` `"number"`; selain itu
  `null` dan `display_mode: "rank"`.
- Klik WA dihitung per hari kalender Asia/Jakarta: `wa_clicks_this_week` = 7 hari penuh terakhir sampai kemarin,
  `wa_clicks_last_week` = 7 hari sebelumnya. Hari berjalan tidak dihitung. `include_synthetic` (default `false`) hanya
  berlaku untuk klik WA.
- `wa_clicks_change_percent` = `null` bila `wa_clicks_last_week` < 5 (termasuk 0), karena persen dari angka kecil
  menyesatkan; angka absolut tetap dikirim dan `reasons` juga tanpa persen.
- `posting_times` = jam rekomendasi dari run `posting-time` terakhir, urut klik terbanyak.
- `caption_request` untuk tombol "Buat caption": tombol membuka Studio Caption dengan menu `menu_id` sudah terpilih.
  `caption_request` bukan body siap kirim, karena `POST /api/admin/ai/captions` juga mewajibkan `channel`. Frontend
  mengirim `menu_id`, `channel` pilihan owner, dan `trend_hint: true` setelah owner memilih kanal.
- `notes` = kalimat siap tampil (data sintetis, angka disembunyikan, prediksi lama, belum ada klik).
- Belum ada run sukses atau tidak ada menu yang naik → tetap 200 (`run: null` dan/atau `recommendations: []`) dengan
  `notes`. 400 bila `include_synthetic` bukan `true`/`false`. Respons tidak pernah memuat `cost_price`.
