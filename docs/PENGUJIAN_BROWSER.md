# Pengujian browser end-to-end ResearchMate

## Tujuan

Tes browser menjalankan aplikasi HTML/ES modules sebenarnya di Chromium, bukan hanya memeriksa keberadaan teks pada source code. Tes ini memeriksa interaksi dari pengisian form sampai hasil dirender, halaman berikutnya dimuat, atau kegagalan provider dapat dicoba ulang.

## Skenario yang dicakup

1. Pencarian satu provider menghasilkan 20 kartu artikel dan pratinjau query terlihat.
2. Pagination menggunakan cursor provider untuk memuat hasil berikutnya; halaman berubah dan tidak menampilkan artikel halaman pertama sebagai hasil halaman kedua.
3. Kegagalan provider ditampilkan dengan pesan yang dapat dibaca; tombol retry mengulang request dan memulihkan hasil.
4. Mode All-source menggabungkan satu DOI yang sama dari OpenAlex, PubMed, Europe PMC, dan DOAJ menjadi satu kartu sambil mempertahankan badge sumber.
5. Halaman pencarian dapat digunakan pada viewport ponsel tanpa overflow horizontal.

Browser yang diuji pada CI: Chromium headless.

## Menjalankan secara lokal

Persyaratan: Node.js 22 atau yang kompatibel dengan versi Playwright yang dipatok pada package.json.

```bash
npm install
npx playwright install chromium
npm run test:browser
```

Tes menggunakan server static lokal dan fixture JSON deterministik. Network interception menggantikan respons API untuk membuat hasil dapat diulang dan menghindari ketergantungan pada ranking live, rate limit, atau perubahan indeks provider.

## CI

Workflow .github/workflows/browser-e2e.yml menjalankan tes pada setiap pull request ke main dan dapat dijalankan manual melalui GitHub Actions. Job memasang Chromium serta dependensi sistem, kemudian menjalankan npm run test:browser.

## Batas interpretasi

Tes ini membuktikan bahwa alur UI browser bekerja terhadap bentuk respons fixture yang disiapkan. Tes ini **bukan**:
- pemeriksaan kebenaran klinis atau relevansi artikel;
- validasi kelengkapan indeks OpenAlex/PubMed/Europe PMC/DOAJ;
- tes ketahanan jaringan/provider secara statistik;
- pengganti live provider smoke tests pada workflow audit;
- simulasi visual lintas-browser (saat ini hanya Chromium).

Live provider smoke tests dan benchmark known-item tetap dijalankan pada workflow terpisah. Browser tests tidak mengubah source query, Worker, maupun reference set.