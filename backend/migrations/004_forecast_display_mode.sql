-- 004_forecast_display_mode: akurasi per menu dan cara tampil prediksi (lihat "Prediksi" di docs/AI_SPEC.md).
-- Hanya menambah kolom; data lama tidak diubah. forecast_runs.wape (sudah ada) dipakai sebagai WAPE gabungan.
--
-- Hak akses tidak perlu diubah: GRANT di 002_roles.sql berlaku per tabel, jadi forecast_job otomatis bisa
-- INSERT/UPDATE dan app_backend bisa SELECT kolom baru ini.

-- wape per menu dengan skala yang sama dengan forecast_runs.wape (pecahan: 0.25 = 25%); NULL bila data holdout
-- kurang untuk dihitung. display_mode default 'rank' supaya baris yang belum dinilai tidak pernah menampilkan angka.
ALTER TABLE menu_forecast
  ADD COLUMN wape numeric(6,4),
  ADD COLUMN display_mode text NOT NULL DEFAULT 'rank' CHECK (display_mode IN ('number', 'rank'));
