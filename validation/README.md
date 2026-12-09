# Paket Validasi Ilmiah ResearchMate

Paket ini adalah alat kerja untuk menguji kualitas pencarian. Paket ini bukan fitur filter aplikasi, bukan daftar artikel yang boleh muncul, dan bukan klaim bahwa kualitas pencarian sudah tervalidasi.

## Prinsip yang wajib dipahami

**Artikel acuan hanya dipakai untuk menguji apakah ResearchMate dapat menemukan kembali publikasi yang identitasnya telah diketahui.** Artikel acuan tidak membatasi query, tidak menjadi allowlist/whitelist hasil, dan tidak menentukan artikel apa yang boleh ditampilkan oleh aplikasi.

ResearchMate tetap menelusuri sumber artikel yang dipilih pengguna (OpenAlex, PubMed, Europe PMC, dan DOAJ) dan menampilkan rekaman yang cocok dengan query sesuai field, filter, pagination, batas API, dan keterbatasan sumber masing-masing. Artikel yang tidak tercantum dalam reference set tetap boleh muncul dan tidak boleh disembunyikan hanya karena tidak ada di file validasi.

## Mulai

1. Baca `docs/PANDUAN_VALIDASI_ILMIAH.md`.
2. Gunakan 20 topik dalam `clinical-query-benchmark-v1.json`. Ini adalah skenario uji query, bukan daftar artikel.
3. Tinjau `known-item-reference-set-v1.json`, yang berisi 20 artikel acuan sementara untuk lima topik pertama. Artikel ini hanya untuk uji retrieval; bukan batas koleksi hasil pencarian. Untuk topik lain, pilih 3–5 artikel acuan secara independen bila diperlukan.
4. Verifikasi judul, tahun, DOI/PMID/PMCID, tautan sumber, jenis publikasi, dan kesesuaian artikel terhadap topik sebelum membekukan reference set.
5. Verifikasi apakah setiap artikel benar-benar terindeks pada setiap provider yang akan dinilai. Jangan menganggap artikel yang belum diperiksa sebagai artikel yang tidak tersedia.
6. Gandakan `results-template.json` untuk setiap putaran uji; jangan menimpa data run sebelumnya.
7. Jalankan broad query, focused query, dan phrase probe (bila tersedia) pada OpenAlex, PubMed, Europe PMC, dan DOAJ secara terpisah, lalu mode gabungan.
8. Catat query mentah, query preview per database, filter, status sumber, pagination, hasil, dan penilaian relevansi.
9. Minta reviewer kedua menilai secara independen bila memungkinkan.
10. Hitung metrik dan catat kegagalan sebelum menyimpulkan hasil.

## Status retrieval

- `complete`: permintaan sumber berhasil dan semua halaman yang dilaporkan telah diambil.
- `partial`: ada timeout, kegagalan halaman, batas kandidat, atau sebagian sumber belum selesai.
- `failed`: sumber tidak memberikan hasil yang dapat digunakan.
- `not_assessed`: relevansi belum dinilai.
- `relevant`, `not_relevant`, `unclear`: label reviewer.

Jangan ubah status `partial` menjadi `complete` hanya karena beberapa artikel tetap muncul. Untuk metrik known-item per database, hanya artikel acuan yang terbukti terindeks di provider tersebut boleh masuk denominator. `not_assessed` dan `uncertain` bukan retrieval miss.

## Disiplin pencatatan

Simpan query mentah dan query preview per database. Catat DOI/PMID/PMCID serta tautan rekaman sumber, bukan judul saja. Untuk duplikasi, gunakan `dedupe_group` yang sama bagi rekaman yang merujuk ke artikel identik. Untuk pencocokan artikel acuan, isi `reference_match_id` dengan ID referensi yang benar-benar cocok setelah pemeriksaan identifier.

Template mencakup satu record contoh kosong sebagai petunjuk struktur. Hapus contoh itu sebelum memasukkan data run sesungguhnya. Reference set bukan allowlist artikel; tidak ada batas hasil aplikasi yang diturunkan dari file referensi ini.

## Audit keterindeksan artikel acuan

Gunakan `validation/audit-reference-presence.mjs` untuk memeriksa apakah setiap artikel acuan dapat ditemukan secara independen pada indeks provider:

- OpenAlex: pencarian exact PMID.
- Europe PMC: pencarian `EXT_ID:PMID AND SRC:MED`.
- DOAJ: pencarian exact DOI. Jika artikel tidak memiliki DOI, title/year lookup hanya menghasilkan status `uncertain` dan memerlukan pemeriksaan manual.

Audit ini hanya memeriksa **keberadaan rekaman dalam indeks provider**, bukan apakah query umum ResearchMate berhasil menemukan artikel itu. Kedua hal tersebut perlu diuji terpisah.

Workflow `Known-item reference provider presence audit` berjalan ketika file reference set atau skrip audit diperbarui ke `main`, dan dapat dijalankan ulang melalui tab Actions dengan `workflow_dispatch`. Laporan JSON diunggah sebagai artifact bernama `known-item-provider-presence-report` selama 30 hari.

Jangan memperlakukan timeout, HTTP 429/5xx, kesalahan jaringan, kecocokan judul yang belum pasti, atau pencarian tanpa identifier kuat sebagai `absent`. Status `uncertain` tidak masuk denominator. Perbarui status dalam reference set hanya setelah memeriksa laporan dan bukti provider.

## Status reference set awal

`known-item-reference-set-v1.json` berisi 20 artikel acuan pengujian sementara untuk NUTR-01 sampai NUTR-05. Artikel ditemukan melalui rekaman PubMed independen dan bukan diambil dari ranking ResearchMate. Semua memiliki record PubMed yang diperiksa, tetapi status OpenAlex, Europe PMC, dan DOAJ masih `not_assessed`. Satu item adalah boundary probe dan bukan referensi positif. Jangan membekukan reference set sebelum review manusia dan pemeriksaan presence per provider selesai.

## Ruang lingkup

Hasil validasi hanya berlaku untuk benchmark, tanggal, build, konfigurasi, dan sumber yang benar-benar diuji. Hasil tidak membuktikan recall absolut, kelengkapan seluruh literatur, mutu metodologi artikel, atau validitas kesimpulan klinis.


## Hasil audit keterindeksan provider (9 Desember 2026)

Workflow audit provider berhasil dijalankan: [run #1](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48218577527).

| Provider | Present (20 total) | Absent | Uncertain | Positive references eligible for retrieval test |
|---|---:|---:|---:|---:|
| OpenAlex | 20 | 0 | 0 | 19 |
| Europe PMC | 19 | 0 | 1 | 18 |
| DOAJ | 4 | 15 | 1 | 3 |

Angka pada tiga kolom status mencakup 19 `positive_reference` dan satu `boundary_probe`. Boundary probe NUTR-03-R05 ditemukan di ketiga provider, tetapi harus dikeluarkan dari denominator penilaian retrieval positif. Europe PMC NUTR-03-R02 tetap `uncertain` karena request mengalami gangguan jaringan; DOAJ NUTR-02-R02 tetap `uncertain` karena DOI belum terverifikasi. Keduanya bukan hasil `absent`.

Hasil lengkap dan status per artikel: [provider-presence-audit-2026-12-09.json](provider-presence-audit-2026-12-09.json). Audit ini mengukur keterindeksan artikel acuan, bukan keberhasilan query pengguna atau recall ResearchMate. Hanya artikel positif yang berstatus `present` pada provider terkait boleh menjadi denominator uji retrieval berikutnya. Dengan tiga artikel positif yang memenuhi syarat, DOAJ belum layak diberi skor retrieval tersendiri.
