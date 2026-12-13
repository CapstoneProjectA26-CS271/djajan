# Data uji AI Vision

Bahan untuk `docs/eval/vision-eval.mjs` (docs/AI_SPEC.md §4: 10 foto, target ≥ 80% nama & harga benar). PJ: AI-2.

## Foto (`photos/`)

Minimal **10 foto** daftar menu, campuran:

- **Cetak:** banner, buku menu, atau daftar harga yang dicetak.
- **Tulisan tangan:** papan tulis, kertas, atau menu yang ditulis spidol.
- Variasi kondisi: lurus dan agak miring, terang dan agak gelap, satu foto dengan beberapa ukuran/varian (S/L),
  dan satu foto dengan harga format campuran (`25k`, `25rb`, `Rp25.000`).

Format JPG, PNG, atau WEBP, maksimal 2 MB (batas unggahan admin). Nama file bebas, misalnya `01-cetak-banner.jpg`.
Pakai foto menu DJAJAN dari owner bila ada, atau foto menu sendiri. Jangan pakai foto yang memuat wajah atau nomor HP
pribadi, karena foto dikirim ke Gemini.

## Kunci jawaban (`answers.json`)

Salin `answers.example.json` menjadi `answers.json`, lalu tulis **semua** menu yang terbaca manusia di tiap foto,
dengan harga dalam rupiah penuh:

```json
{
  "01-cetak-banner.jpg": {
    "type": "cetak",
    "items": [
      { "name": "Classic Mac", "price": 15000 },
      { "name": "Royale Mac", "price": 15000 }
    ]
  }
}
```

- Menu dengan beberapa ukuran ditulis terpisah: `Es Teh S`, `Es Teh L`.
- Abaikan teks yang bukan menu (alamat, nomor HP, slogan): AI juga diminta mengabaikannya.
- Harga yang memang tidak terbaca di foto jangan dimasukkan ke kunci jawaban.

## Menjalankan

```
node docs/eval/vision-eval.mjs backend v1
```

Butuh `GEMINI_API_KEY` dan `GEMINI_MODEL` di `backend/.env`. Hasil: `docs/eval/vision-v1-results.json`. Ringkasan di
layar dipindah ke laporan `docs/eval/vision-v1.md`.
