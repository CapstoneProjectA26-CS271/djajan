# Deploy produksi (pilot 10–20 Des 2026)

| Bagian | Layanan | Catatan |
|---|---|---|
| Database & foto | Supabase `djajan-prod`, region Singapore (ap-southeast-1) | Terpisah dari `djajan-dev` agar data pilot bersih |
| Backend | Render, satu web service `djajan-backend` (paket gratis, Singapore) | `render.yaml` di root repo |
| Frontend | Vercel, folder `frontend/` | `frontend/vercel.json` |
| Keep-alive | GitHub Actions `.github/workflows/keep-alive.yml` | Hanya selama pilot |

Urutan: siapkan `djajan-prod` → backend Render → frontend Vercel → isi `FRONTEND_URL` → smoke test → keep-alive.
Semua nilai rahasia hanya di dashboard Render/Vercel/Supabase dan `backend/.env.prod` lokal FS-1, tidak di repo.

## 1. Supabase `djajan-prod` (sekali, oleh FS-1)

1. **Buat project** di organisasi tim: nama `djajan-prod`, region **Southeast Asia (Singapore)**, password
   database kuat (simpan di password manager; ini user `postgres`, hanya untuk FS-1).
2. **Keamanan**, di dashboard project:
   - **Data API dimatikan** (Project Settings → Data API). Backend terhubung langsung ke Postgres; Data API tidak
     dipakai. Migrasi `002_roles.sql` tetap mencabut hak `anon`/`authenticated` sebagai lapisan kedua.
   - **Enforce SSL on incoming connections** dinyalakan (Project Settings → Database → SSL Configuration). Backend
     dan skrip sudah memakai TLS terverifikasi dengan `backend/certs/prod-ca-2021.crt`.
3. **Migrasi**, dari laptop dengan user `postgres` lewat `backend/.env.prod`: isi `NODE_ENV=production`,
   `DATABASE_URL` Session pooler `postgres.<ref-prod>`, dan password role `APP_BACKEND_DB_PASSWORD`,
   `FORECAST_JOB_DB_PASSWORD`, `SYNTHETIC_LOADER_DB_PASSWORD` yang **berbeda dari dev**.

   ```bash
   cd backend
   node --env-file=.env.prod scripts/migrate.js --production
   node --env-file=.env.prod scripts/migrate.js status
   ```

   Dengan `NODE_ENV=production`, `migrate.js` (dan `seed-menus.js`) menolak jalan tanpa `--production` dan meminta
   project ref diketik ulang sebelum menyentuh database. `status` hanya membaca, jadi tidak meminta konfirmasi.

4. **Bucket foto**: isi `SUPABASE_URL` dan `SUPABASE_SERVICE_KEY` prod di `.env.prod`, lalu jalankan
   `node --env-file=.env.prod scripts/setup-storage.js`.
5. **Menu resmi** (4 menu owner, tanpa data contoh; idempotent). Skrip meminta flag `--production` dan meminta
   project ref diketik ulang:

   ```bash
   node --env-file=.env.prod scripts/seed-menus.js --production
   ```

6. **Akun admin owner** (setelah email owner diputuskan): isi `ADMIN_EMAIL` dan `ADMIN_PASSWORD` di `.env.prod`,
   lalu jalankan `node --env-file=.env.prod scripts/seed-admin.js --production` (diminta mengetik project ref).
   Owner mengganti password setelah login pertama.

Sebelum langkah 3–6, cek bahwa `DATABASE_URL` di `.env.prod` memakai ref **djajan-prod**, bukan ref `djajan-dev`.
Kalau project prod dibuat ulang, ref-nya berubah: perbarui `DATABASE_URL`, `SUPABASE_URL`, dan
`SUPABASE_SERVICE_KEY` di `.env.prod` dan di Render.

## 2. Backend di Render

1. Render Dashboard → **New** → **Blueprint** → repo `CapstoneProjectA26-CS271/djajan`, branch `main`.
2. Isi env yang diminta (`sync: false`). Env lengkap service:

| Env | Nilai | Sumber |
|---|---|---|
| `NODE_ENV` | `production` | otomatis dari `render.yaml` |
| `NODE_VERSION` | `22` (sama dengan CI dan `engines.node`) | otomatis dari `render.yaml` |
| `DATABASE_URL` | Session pooler **djajan-prod** dengan user `app_backend.<ref-prod>`, password URL-encoded, tanpa `?sslmode=` | diisi |
| `JWT_SECRET` | acak 256 bit, berbeda dari dev | dibuat Render (`generateValue`) |
| `FRONTEND_URL` | domain Vercel, mis. `https://<project>.vercel.app` (koma bila lebih dari satu) | diisi setelah bagian 3 |
| `SUPABASE_URL` | `https://<ref-prod>.supabase.co` | diisi |
| `SUPABASE_SERVICE_KEY` | secret key djajan-prod (Project Settings → API Keys) | diisi |
| `SUPABASE_STORAGE_BUCKET` | `menu-images` | otomatis dari `render.yaml` |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | key dan nama model Gemini | diisi (dipakai mulai T16) |
| `GROQ_API_KEY`, `GROQ_MODEL` | key dan nama model Groq (cadangan) | diisi (dipakai mulai T16) |

3. **Apply**. Deploy berikutnya otomatis dari `main`, hanya bila CI commit itu hijau (`autoDeployTrigger: checksPass`).
   Tanpa `SUPABASE_URL` dan `SUPABASE_SERVICE_KEY` server gagal start (wajib di production).

## 3. Frontend di Vercel

1. Vercel → **Add New Project** → repo yang sama. **Root Directory: `frontend`**, framework **Vite** (build
   `npm run build`, output `dist`).
2. Environment Variables (Production):

| Env | Nilai |
|---|---|
| `VITE_API_URL` | URL Render tanpa garis miring di akhir, mis. `https://djajan-backend.onrender.com` |
| `VITE_WA_NUMBER` | nomor WhatsApp bisnis owner, format `62…` |
| `VITE_SITE_URL` | domain Vercel, mis. `https://<project>.vercel.app` |

3. Deploy. Nilai `VITE_*` ikut ter-bundle ke JavaScript publik, jadi jangan pernah menaruh rahasia di sini.
   `frontend/vercel.json` mengarahkan semua path ke `index.html`, sehingga link langsung seperti `/menu/classic-mac`
   (dari caption) tidak 404.
4. Kembali ke Render: isi `FRONTEND_URL` dengan domain Vercel, lalu redeploy.

## 4. Smoke test (setelah setiap deploy produksi)

- [ ] `GET <render>/health` → `{"status":"ok"}`
- [ ] `GET <render>/health/db` → `{"status":"ok"}`
- [ ] Katalog `<vercel>/` tampil dengan 4 menu dan harga `Rp15.000`, `Rp25.000`, `Rp30.000`
- [ ] Buka langsung `<vercel>/menu/classic-mac` (ketik di address bar lalu refresh): halaman detail, bukan 404
- [ ] Tombol "Pesan via WhatsApp" membuka `wa.me/62…` dengan pesan berisi nama dan harga menu
- [ ] Event tercatat: buka `<vercel>/?utm_source=smoketest`, buka menu, klik WhatsApp, lalu cek tabel `events`;
      hapus baris uji dengan `DELETE FROM events WHERE utm_source = 'smoketest'`
- [ ] Login admin `POST <render>/api/auth/login` dengan akun owner → 200 dan token
- [ ] CORS: di DevTools katalog Vercel tidak ada error CORS, dan respons API memuat
      `Access-Control-Allow-Origin: <domain Vercel>`

## 5. Keep-alive selama pilot

- Isi repository variable `BACKEND_URL` dengan URL Render (Settings → Secrets and variables → Actions →
  **Variables**; bukan secret karena URL-nya publik).
- Workflow `keep-alive.yml` ping `/health` tiap 10 menit pada **06.00–24.00 WIB** dan berhenti sendiri setelah
  **20 Des 2026**. Bisa dijalankan manual lewat `workflow_dispatch`. Setelah pilot, file workflow boleh dihapus.
- Ini **mengurangi** cold start, **tidak menghilangkannya**: jadwal GitHub Actions bisa terlambat beberapa menit, dan
  di luar 06.00–24.00 WIB service tetap tidur. Pemakaian sekitar 18 jam × 31 hari ≈ 560 jam, di bawah jatah 750 jam.

## Catatan paket gratis

- Service tidur setelah 15 menit tanpa request; request pertama setelahnya butuh ±1 menit. Buka `/health`
  sebelum demo.
- Jatah 750 jam/bulan per workspace; hanya satu service yang dibuat selalu menyala.
- Rate limiter memakai memori: hitungannya ter-reset saat service restart atau tidur.
- Mengganti `JWT_SECRET` membuat semua token yang sudah dibagikan tidak berlaku (owner harus login ulang).
