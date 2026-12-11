# Paket adjudikasi independen — 75 kandidat

Paket ini dibuat agar Reviewer 1 dan Reviewer 2 dapat melakukan penilaian secara independen sebelum melihat keputusan satu sama lain.

## Cara menggunakan

1. Berikan file **Reviewer 1** hanya kepada Reviewer 1 dan file **Reviewer 2** hanya kepada Reviewer 2. Setiap file memuat 75 kandidat yang sama, metadata bibliografi dan konteks provider, tetapi hanya kolom penilaian reviewer yang bersangkutan.
2. Minta masing-masing reviewer bekerja pada salinan terpisah. Jangan berbagi file yang sudah terisi atau hasil keputusan awal sebelum kedua reviewer menyelesaikan penilaian.
3. Gunakan protokol di [reference-set-expansion-protocol.md](../reference-set-expansion-protocol.md). Keputusan yang diperbolehkan: `include_positive`, `include_boundary`, `exclude`, atau `uncertain`. Gunakan status identitas/relevansi/publikasi dan catatan untuk menjelaskan dasar keputusan.
4. Jangan mengubah bibliografi dasar tanpa menyimpan bukti sumber dan alasan koreksi. Jika ditemukan koreksi, erratum, expression of concern, retraction, versi ganda, atau konflik identifier, dokumentasikan pada catatan reviewer dan minta verifikasi.
5. Setelah kedua reviewer menyelesaikan file secara terpisah, gabungkan keputusan mereka ke [CSV adjudikasi gabungan](../reference-candidate-adjudication-all-2026-12-10.csv). Simpan file asli yang dikembalikan sebagai arsip immutable; jangan menimpa salinan blank.
6. Perbedaan keputusan harus dibahas berdasarkan kriteria dan bukti. Jika tidak ada kesepakatan, adjudicator ketiga menetapkan keputusan final dan alasannya.

## File

- [Paket Reviewer 1 — 75 kandidat](reviewer-1-independent-review-75-2026-12-10.csv)
- [Paket Reviewer 2 — 75 kandidat](reviewer-2-independent-review-75-2026-12-10.csv)
- [Lembar rekap gabungan — 75 kandidat](../reference-candidate-adjudication-all-2026-12-10.csv)

Kedua paket reviewer tidak memuat kolom reviewer lain, adjudicator, atau keputusan final. Semua keputusan awal tetap `pending`. Keberadaan kandidat di OpenAlex, PubMed, Europe PMC, atau DOAJ bukan keputusan inklusi dan bukan bukti mutu metodologis.
## Menggabungkan hasil setelah review selesai

Setelah kedua reviewer mengembalikan paket terisi, jalankan [petunjuk merge di Validation README](../README.md#menggabungkan-hasil-reviewer-secara-aman). Tool membuat file output baru, memverifikasi seluruh 75 ID dan metadata bersama, lalu hanya mengisi kolom reviewer yang bersangkutan. Keputusan final tetap menjadi tugas adjudicator. Jangan jalankan pada paket blank karena semua keputusan masih `pending`; jangan menimpa paket asli reviewer.
