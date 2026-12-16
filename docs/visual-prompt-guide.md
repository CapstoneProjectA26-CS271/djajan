# Panduan & Template Generator Prompt Visual — Djajan.idn

## 1. Ringkasan Konsep & Arsitektur Solusi
Fitur **Salin Prompt Visual** membantu pelaku UMKM menghasilkan materi promosi gambar dan video berkualitas tinggi secara konsisten tanpa mengubah bentuk asli produk mereka.

* **Pendekatan *Image-to-Image* (Referensi Foto Asli):** Setiap template prompt mewajibkan AI image/video generator menggunakan foto asli produk UMKM sebagai referensi utama agar tampilan menu di katalog tetap akurat bagi pelanggan.
* **Efisiensi Biaya & Kuota (*Rule-Based Template*):** Generator menyusun prompt secara otomatis menggunakan variabel data menu yang sudah ada di database, sehingga tidak memerlukan panggilan API LLM tambahan maupun biaya generasi gambar di sisi backend.
* **Catatan Pengembangan Lanjutan (*Future Enhancement*):** Integrasi *direct image generation* langsung di dalam sistem backend dicatat sebagai pengembangan tahap berikutnya setelah fase UAT.

---

## 2. Pemetaan Variabel Data Menu
Template menarik variabel langsung dari skema data menu (`menuValidator.js`) dan profil toko:

| Variabel Template | Sumber Field Database | Keterangan & Aturan *Fallback* |
| :--- | :--- | :--- |
| `{name}` | `menu.name` | Nama menu (wajib diisi, 1–100 karakter). |
| `{category}` | `menu.category` | Kategori menu dalam huruf kecil (misal: *mac & cheese*, *minuman*). |
| `{description}` | `menu.description` | Deskripsi menu (opsional). Jika bernilai `null`/kosong, otomatis diisi `"menu andalan pilihan pelanggan"`. |
| `{brand_color}` | `brand_color` (Profil Toko) | Warna identitas brand UMKM (default: `"kuning dan orange cerah yang ceria dan playful"`). |

---

## 3. Template Prompt Visual Multi-Kanal

### A. Feed Instagram (Rasio 4:5 — Foto Katalog & Promo)
Cocok untuk unggahan katalog utama, menu baru, atau poster promo dengan ruang kosong (*negative space*) untuk teks.

> **Template:**
> `Gunakan foto produk terlampir sebagai referensi utama dan pertahankan bentuk, tekstur, serta tampilan asli dari {name}. Buat foto produk komersial bergaya {category} yang menggugah selera untuk Feed Instagram (rasio 4:5). Detail produk: {description}. Gunakan pencahayaan studio hangat yang alami, tata letak meja estetis, serta sentuhan elemen visual atau latar bernuansa {brand_color}. Sisakan ruang kosong (negative space) di bagian atas untuk teks promo, tajam, fotorealistik, tanpa mengubah bentuk asli makanan/minuman.`

### B. Story / Reels (Rasio 9:16 — Video Pendek / Cover Dinamis)
Cocok digunakan pada *AI Video Generator* (seperti Kling AI, Runway, Luma Dream Machine) atau *AI Image Generator* untuk sampul Reels.

> **Template:**
> `Gunakan foto produk terlampir sebagai referensi utama agar bentuk asli {name} tetap akurat. Buat visual vertikal sinematik (rasio 9:16) untuk konten Instagram Reels/Story produk {category}. Detail produk: {description}. Tampilkan sudut pandang close-up yang dinamis dengan efek pencahayaan dramatis, uap hangat atau kilau segar yang menggugah selera, dan aksen warna {brand_color} di latar belakang. Gaya visual estetis ala konten kreator kuliner lokal, ultra-realistic.`

### C. Threads (Rasio 4:5 — Gaya Kasual & Autentik)
Cocok untuk konten *storytelling* ringan dan interaksi organik di lini masa Threads dengan gaya foto natural seperti ulasan pelanggan.

> **Template:**
> `Gunakan foto produk terlampir sebagai referensi utama dan jaga keaslian bentuk {name}. Buat foto kuliner bergaya natural dan candid untuk postingan Threads (rasio 4:5). Produk {category}: {description}. Ambil angle dari atas meja kedai lokal dengan pencahayaan matahari alami dari samping (natural window light), suasana hangat dan santai seperti foto ulasan pelanggan asli, dengan sentuhan warna {brand_color} pada properti meja.`

---

## 4. Panduan Penggunaan untuk Owner UMKM
1. Buka halaman **Manajemen Menu** pada dashboard admin **Djajan.idn**.
2. Pilih menu yang ingin dipromosikan, lalu klik tombol **"Salin prompt visual"** dan pilih kanal tujuan (**Feed IG**, **Story/Reels**, atau **Threads**).
3. Buka platform AI eksternal pilihan Anda (misalnya **Gemini**, **ChatGPT**, **Bing Image Creator**, atau **Kling AI** untuk video).
4. Unggah (**Upload**) foto asli menu Anda terlebih dahulu, tempel (**Paste**) teks prompt yang sudah disalin, lalu klik **Generate**.

---

## 5. Contoh Simulasi Hasil (*Before – After*)
* **Data Menu Uji (Berdasarkan Katalog DJAJAN):**
  * `name`: Deluxe Mac
  * `category`: mac & cheese
  * `description`: Mac & cheese dengan chicken dan lettuce, perpaduan creamy, gurih, dan segar dalam satu sajian
  * `brand_color`: kuning dan orange cerah yang ceria dan playful

* **Contoh Prompt Terbentuk per Kanal:**
  1. **Kanal Feed IG (Rasio 4:5):**
     > *Gunakan foto produk terlampir sebagai referensi utama dan pertahankan bentuk, tekstur, serta tampilan asli dari Deluxe Mac. Buat foto produk komersial bergaya mac & cheese yang menggugah selera untuk Feed Instagram (rasio 4:5). Detail produk: Mac & cheese dengan chicken dan lettuce, perpaduan creamy, gurih, dan segar dalam satu sajian. Gunakan pencahayaan studio hangat yang alami, tata letak meja estetis, serta sentuhan elemen visual atau latar bernuansa kuning dan orange cerah yang ceria dan playful. Sisakan ruang kosong (negative space) di bagian atas untuk teks promo, tajam, fotorealistik, tanpa mengubah bentuk asli makanan/minuman.*
  2. **Kanal Story / Reels (Rasio 9:16):**
     > *Gunakan foto produk terlampir sebagai referensi utama agar bentuk asli Deluxe Mac tetap akurat. Buat visual vertikal sinematik (rasio 9:16) untuk konten Instagram Reels/Story produk mac & cheese. Detail produk: Mac & cheese dengan chicken dan lettuce, perpaduan creamy, gurih, dan segar dalam satu sajian. Tampilkan sudut pandang close-up yang dinamis dengan efek pencahayaan dramatis, uap hangat atau kilau segar yang menggugah selera, dan aksen warna kuning dan orange cerah yang ceria dan playful di latar belakang. Gaya visual estetis ala konten kreator kuliner lokal, ultra-realistic.*
  3. **Kanal Threads (Rasio 4:5):**
     > *Gunakan foto produk terlampir sebagai referensi utama dan jaga keaslian bentuk Deluxe Mac. Buat foto kuliner bergaya natural dan candid untuk postingan Threads (rasio 4:5). Produk mac & cheese: Mac & cheese dengan chicken dan lettuce, perpaduan creamy, gurih, dan segar dalam satu sajian. Ambil angle dari atas meja kedai lokal dengan pencahayaan matahari alami dari samping (natural window light), suasana hangat dan santai seperti foto ulasan pelanggan asli, dengan sentuhan warna kuning dan orange cerah yang ceria dan playful pada properti meja.*
