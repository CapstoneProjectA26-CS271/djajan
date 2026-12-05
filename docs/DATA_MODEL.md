# Data Model (PostgreSQL)

Kontrak antar tim. Perubahan tabel = migrasi baru + update dokumen ini di PR yang sama.
Semua waktu `timestamptz` (UTC). Uang dalam integer rupiah.

## Tabel inti (ditulis backend)

```sql
CREATE TABLE admins (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email           text UNIQUE NOT NULL,
  password_hash   text NOT NULL,
  failed_attempts int  NOT NULL DEFAULT 0,
  locked_until    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE menus (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          text UNIQUE NOT NULL,           -- dipakai di URL & utm_campaign
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  category      text NOT NULL,                  -- mis. 'makanan', 'minuman', 'snack'
  price         integer NOT NULL CHECK (price > 0),
  cost_price    integer CHECK (cost_price >= 0),-- opsional, untuk kalkulator promo
  description   text CHECK (length(description) <= 500),
  image_url     text,
  is_available  boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz                     -- soft delete agar histori event tetap utuh
);

CREATE TYPE channel AS ENUM ('instagram', 'threads', 'whatsapp', 'facebook');

CREATE TABLE captions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_id         uuid NOT NULL REFERENCES menus(id),
  channel         channel NOT NULL,
  variant         char(1) NOT NULL CHECK (variant IN ('a','b','c')),
  style           text NOT NULL,                -- 'promo' | 'soft_selling' | 'interaksi' (docs/AI_SPEC.md)
  content         text NOT NULL,
  promo_price     integer,
  provider        text NOT NULL CHECK (provider IN ('gemini','groq','template')),
  utm_url         text NOT NULL,
  utm_content     text NOT NULL,                -- '<captionGroupId>-<variant>'
  feedback        text CHECK (feedback IN ('like','dislike','edited')),
  edited_content  text,
  group_id        uuid NOT NULL,                -- 3 varian dari satu permintaan berbagi group_id
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TYPE event_type AS ENUM ('page_view', 'menu_view', 'wa_click');

CREATE TABLE events (
  id            bigserial PRIMARY KEY,
  session_id    text NOT NULL,                  -- acak, tanpa identitas
  event_type    event_type NOT NULL,
  menu_id       uuid REFERENCES menus(id),      -- null untuk page_view beranda
  utm_source    text NOT NULL DEFAULT 'direct',
  utm_medium    text,
  utm_campaign  text,
  utm_content   text,                           -- penanda varian caption
  is_synthetic  boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_created_at_idx ON events (created_at);
CREATE INDEX events_menu_type_idx  ON events (menu_id, event_type);
CREATE INDEX events_source_idx     ON events (utm_source, utm_content);
```

## Tabel hasil pipeline (ditulis ml-pipeline, dibaca backend)

```sql
CREATE TABLE forecast_runs (
  run_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  status       text NOT NULL CHECK (status IN ('running','success','failed','insufficient_data')),
  data_days    int,                              -- jumlah hari data yang dipakai
  wape         numeric(6,4),                     -- WAPE gabungan semua menu di holdout, pecahan (0.25 = 25%)
  used_synthetic boolean NOT NULL DEFAULT false,
  note         text
);

CREATE TABLE menu_forecast (
  run_id            uuid NOT NULL REFERENCES forecast_runs(run_id) ON DELETE CASCADE,
  menu_id           uuid NOT NULL REFERENCES menus(id),
  forecast_date     date NOT NULL,               -- tanggal Asia/Jakarta
  predicted_clicks  numeric(8,2) NOT NULL,
  trend_score       numeric(6,3),                -- >0 naik daun, <0 turun
  wape              numeric(6,4),                -- WAPE menu ini di holdout, pecahan; NULL bila data kurang (004)
  display_mode      text NOT NULL DEFAULT 'rank' -- 'number' | 'rank' (004)
                    CHECK (display_mode IN ('number','rank')),
  PRIMARY KEY (run_id, menu_id, forecast_date)
);

CREATE TABLE posting_time_stats (
  run_id          uuid NOT NULL REFERENCES forecast_runs(run_id) ON DELETE CASCADE,
  channel         text NOT NULL,                 -- utm_source
  hour            smallint NOT NULL CHECK (hour BETWEEN 0 AND 23),  -- jam Asia/Jakarta
  clicks          int NOT NULL,
  is_recommended  boolean NOT NULL DEFAULT false,
  PRIMARY KEY (run_id, channel, hour)
);
```

Akurasi dan cara tampil prediksi (aturan lengkap di `docs/AI_SPEC.md`, bagian "Prediksi"):

- Semua WAPE disimpan sebagai **pecahan** (`0.25` = 25%), bukan persen.
- `forecast_runs.wape`: WAPE gabungan semua menu di periode holdout. Target `< 0.25`.
- `menu_forecast.wape`: WAPE per menu, `NULL` bila data holdout menu itu kurang.
- `menu_forecast.predicted_clicks` **selalu** diisi angka prediksi (dipakai untuk ranking), apa pun `display_mode`.
- `menu_forecast.display_mode` diisi ml-pipeline: `'number'` bila angka menu itu layak ditampilkan, selain itu
  `'rank'` (default). Backend yang menyembunyikan angka; ml-pipeline tidak mengosongkan kolom apa pun.

## Hak akses database

| Role | Dipakai oleh | Hak |
|---|---|---|
| owner Supabase | migrasi (FS-1) | semua |
| `app_backend` | backend Node.js | CRUD tabel inti; SELECT tabel hasil pipeline |
| `forecast_job` | GitHub Actions (ml-pipeline) | SELECT `events`, `menus`; SELECT/INSERT/UPDATE `forecast_runs`, `menu_forecast`, `posting_time_stats` |
| `synthetic_loader` | generator data sintetis (DS-1), hanya di `djajan-dev` | SELECT `menus`; SELECT/INSERT/DELETE `events`, dibatasi ke data sintetis oleh trigger |

Catatan:

- `synthetic_loader` dibuat oleh `backend/migrations/003_synthetic_loader.sql`. Trigger
  `events_synthetic_loader_guard` memaksa setiap baris yang ia INSERT menjadi `is_synthetic = true`, dan
  DELETE atas event non-sintetis membatalkan seluruh statement (`42501`). Contoh hapus ulang data sintetis:
  `DELETE FROM events WHERE is_synthetic`. Tidak ada UPDATE/TRUNCATE. `forecast_job` tetap read-only pada
  `events`, sehingga kredensial di GitHub Actions tidak bisa menulis event.

- Role dan GRANT dibuat oleh `backend/migrations/002_roles.sql`. `app_backend` juga mendapat `USAGE` pada
  sequence `events_id_seq`. Tidak ada role aplikasi yang boleh membaca `schema_migrations`.
- `forecast_job` butuh SELECT pada tabel hasil pipeline karena `UPDATE ... WHERE`, `INSERT ... RETURNING`,
  dan `ON CONFLICT DO UPDATE` membaca tabel yang sama. Tidak ada DELETE.
- Di Supabase, hak tabel aplikasi dicabut dari role `anon` dan `authenticated` (Data API/PostgREST), sehingga
  data hanya bisa diakses lewat backend.
- **Koneksi role kustom lewat Supabase Session pooler** memakai username `<role>.<project-ref>`, bukan nama
  role saja. Contoh: `app_backend.xxxx` dan `forecast_job.xxxx` (`xxxx` = project ref `djajan-dev` atau
  `djajan-prod`). Format URL: `postgresql://app_backend.xxxx:<password>@<host-pooler>:5432/postgres`.
  Koneksi langsung (bukan pooler) memakai nama role saja.

## Tabel `schema_migrations`

Dibuat dan diisi oleh `backend/scripts/migrate.js` (bukan bagian kontrak antar tim): `filename` (PK),
`checksum` (SHA-256 isi file), `applied_at`.

## Konvensi UTM

| Parameter | Nilai |
|---|---|
| `utm_source` | `instagram` / `threads` / `whatsapp` / `facebook` (tanpa UTM → `direct`) |
| `utm_medium` | `social` |
| `utm_campaign` | slug menu, mis. `dimsum-mentai` |
| `utm_content` | `<group_id 8 karakter>-<variant>`, mis. `3f9a1c2e-b` |

## Data sintetis

DS-1 menyediakan generator data `events` 60 hari dengan skema yang **sama persis**, `is_synthetic = true`.
Saat pilot dimulai (10 Des), pipeline memakai data riil bila `data_days` cukup; bila tidak, status
`insufficient_data` dan dashboard menampilkan ranking pertumbuhan saja.
