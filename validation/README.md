# Paket Validasi Ilmiah ResearchMate

Paket ini adalah alat kerja untuk menguji kualitas pencarian, bukan klaim bahwa kualitas pencarian sudah tervalidasi.

## Mulai

1. Baca `docs/PANDUAN_VALIDASI_ILMIAH.md`.
2. Gunakan 20 kasus dalam `clinical-query-benchmark-v1.json`.
3. Tinjau artikel acuan awal di `known-item-reference-set-v1.json` untuk lima kasus pertama. Artikel tersebut merupakan referensi uji sementara, belum menjadi gold standard, dan harus disetujui reviewer. Untuk kasus lain, pilih 3–5 artikel acuan independen per kasus. Verifikasi identitas dan relevansinya sebelum membekukan reference set.
4. Gandakan `results-template.json` untuk setiap putaran uji; jangan menimpa data run sebelumnya.
5. Jalankan broad, focused, dan phrase probe (bila tersedia) pada OpenAlex, PubMed, Europe PMC, DOAJ secara terpisah, lalu mode gabungan.
6. Catat semua filter, query preview, status sumber, pagination, hasil, dan label relevansi.
7. Minta reviewer kedua menilai secara independen bila memungkinkan.
8. Hitung metrik dan tulis daftar kegagalan sebelum menyimpulkan hasil.

## Status yang harus dipakai

- `complete`: permintaan sumber berhasil dan semua halaman yang dilaporkan telah diambil.
- `partial`: ada timeout, kegagalan halaman, batas kandidat, atau sebagian sumber belum selesai.
- `failed`: sumber tidak memberikan hasil yang dapat digunakan.
- `not_assessed`: relevansi belum dinilai.
- `relevant`, `not_relevant`, `unclear`: label reviewer.

Jangan ubah status `partial` menjadi `complete` hanya karena beberapa artikel tetap muncul. Untuk metrik known-item per database, hanya artikel yang terbukti terindeks di provider tersebut boleh masuk denominator. `not_assessed` dan `uncertain` bukan retrieval miss.

## Disiplin pencatatan

Simpan query mentah dan query preview per database. Catat DOI/PMID/PMCID serta tautan rekaman sumber, bukan judul saja. Untuk duplikasi, gunakan `dedupe_group` yang sama bagi rekaman yang merujuk ke artikel identik. Untuk pencocokan artikel acuan, isi `reference_match_id` dengan ID referensi yang benar-benar cocok setelah pemeriksaan identifier.

Template mencakup satu record contoh kosong sebagai petunjuk struktur. Reference set bukan allowlist artikel; tidak ada batas hasil aplikasi yang diturunkan dari file referensi ini. Hapus contoh itu sebelum memasukkan data run sesungguhnya.

## Ruang lingkup

Hasil validasi hanya berlaku untuk benchmark, tanggal, build, konfigurasi, dan sumber yang benar-benar diuji. Hasil tidak membuktikan recall absolut, kelengkapan seluruh literatur, mutu metodologi artikel, atau validitas kesimpulan klinis.

## Artikel acuan pengujian awal

`known-item-reference-set-v1.json` berisi 20 kandidat untuk NUTR-01 sampai NUTR-05. Kandidat ditemukan melalui pencarian/rekaman PubMed independen dan bukan diambil dari hasil ranking ResearchMate. Semua sudah memiliki record PubMed yang diperiksa, tetapi status OpenAlex, Europe PMC, dan DOAJ masih `not_assessed`. Beberapa kandidat merupakan boundary probe, bukan seed positif. Jangan mengubah status menjadi frozen sebelum review manusia dan pemeriksaan presence per provider selesai.
