# Protokol perluasan reference set known-item ResearchMate

Versi protokol: 1.0.0  
Tanggal: 10 Desember 2026  
Status: protokol kerja; belum menghasilkan artikel acuan baru.

## 1. Tujuan dan batas penggunaan

Protokol ini mengatur cara memilih, memverifikasi, dan mengadjudikasi artikel acuan untuk menguji apakah ResearchMate dapat menemukan kembali publikasi yang identitasnya telah diketahui (*known-item retrieval*).

Reference set adalah **alat ukur**, bukan daftar artikel yang boleh ditampilkan aplikasi. Artikel yang tidak masuk reference set tetap boleh muncul di hasil ResearchMate. Reference set juga bukan *gold standard* untuk seluruh literatur dan tidak membuktikan recall absolut.

Reference set baru tidak boleh dibentuk hanya dari hasil pencarian/ranking ResearchMate. Itu akan menimbulkan *incorporation bias*: alat yang diuji ikut menentukan jawaban yang dipakai untuk menilai alat tersebut.

## 2. Cakupan ekspansi

Benchmark query saat ini memuat 20 kasus:
- NUTR-01 sampai NUTR-14: topik nutrisi klinik.
- CLIN-15 sampai CLIN-20: topik klinis terkait nutrisi dan perawatan pasien.

Reference set versi 1.0.2 baru memiliki artikel acuan untuk NUTR-01 sampai NUTR-05. Gelombang ekspansi yang disarankan adalah NUTR-06 sampai NUTR-14, kemudian CLIN-15 sampai CLIN-20. Jangan mengubah atau menghapus reference set 1.0.2; simpan versi baru setelah adjudikasi.

Target awal per kasus adalah **3–5 positive references**. Angka ini merupakan target operasional untuk memperluas cakupan, bukan jumlah yang menjamin validitas statistik. Kasus yang terlalu luas, memiliki literatur sangat heterogen, atau tidak memiliki 3 artikel yang dapat diverifikasi harus diberi catatan dan tidak perlu dipaksakan.

Sediakan 1–2 *boundary probes* bila ada contoh publikasi yang tampak relevan dari kata kunci tetapi sebenarnya berada di luar populasi, intervensi/eksposur, konteks, atau outcome kasus. Boundary probe dilaporkan terpisah dan tidak pernah menambah skor positive retrieval.

## 3. Seleksi dilakukan independen dari ResearchMate

Sebelum menjalankan benchmark pada ResearchMate:
1. Tetapkan pertanyaan dan batas konsep setiap kasus dari benchmark query yang sudah ada. Catat PICO/PECO/PICOT yang sesuai; jangan memaksakan PICO untuk pertanyaan paparan, prevalensi, diagnosis, atau prognosis.
2. Pilih artikel melalui sumber independen seperti PubMed, Europe PMC, OpenAlex, Cochrane Library, pedoman organisasi profesi, daftar pustaka artikel tinjauan, atau laman penerbit. Catat sumber dan query independen yang digunakan.
3. Jangan memakai posisi ranking atau hasil pencarian ResearchMate untuk memilih atau mengganti artikel acuan. Jangan mengubah query benchmark hanya agar artikel tertentu muncul.
4. Usahakan artikel acuan mewakili jenis bukti yang memang relevan dengan pertanyaan: pedoman, systematic review/meta-analysis, RCT, studi kohort, studi diagnostik, atau studi observasional. Tidak semua jenis harus ada pada setiap kasus; hindari pemilihan semua artikel dari satu jurnal, satu penulis, atau satu jenis desain tanpa alasan.
5. Simpan identitas bibliografi dan tautan rekaman sumber sebelum menilai hasil ResearchMate. Bila artikel dipilih melalui *citation chasing*, catat artikel atau pedoman asal rujukan tersebut.

## 4. Kriteria positive reference

Sebuah publikasi dapat diusulkan sebagai positive reference jika seluruh kondisi berikut terpenuhi:
- Merupakan publikasi ilmiah yang dapat ditelusuri melalui rekaman bibliografi sumber yang jelas.
- Secara substantif menjawab atau secara langsung relevan dengan pertanyaan kasus; kesesuaian hanya berdasarkan satu kata kunci tidak cukup.
- Populasi/konteks serta intervensi, paparan, fenomena, atau kondisi sesuai dengan batas kasus. Komparator dan outcome dinilai sesuai desain; tidak semua studi harus memiliki komparator eksplisit.
- Jenis publikasi sesuai tujuan kasus dan bukan editorial, berita, protokol tanpa hasil, abstrak konferensi, atau materi non-ilmiah yang tidak dimaksudkan untuk mewakili bukti hasil—kecuali kasus memang secara eksplisit menguji jenis publikasi tersebut.
- Judul, tahun, dan sekurang-kurangnya satu identifier kuat (DOI, PMID, PMCID, atau OpenAlex Work ID) dapat diverifikasi. Untuk pencocokan benchmark saat ini, DOI dan PMID menjadi identifier positive-match utama.
- Status publikasi, koreksi, ekspresi keprihatinan, penarikan kembali (*retraction*), dan versi artikel telah diperiksa sejauh informasi tersedia.
- Tidak merupakan duplikat dari artikel lain dalam reference set. Versi *online first*, versi issue, koreksi, atau duplikat indeks harus ditangani sebagai satu karya atau hubungan versi yang dijelaskan, bukan dihitung sebagai positive reference terpisah tanpa alasan.

### Batas tahun

Frontend/runner saat ini menerapkan batas minimal publikasi 2010 dan batas atas tahun berjalan UTC. Karena itu, positive reference untuk benchmark aktif sebaiknya terbit tahun 2010 atau lebih baru. Publikasi klasik sebelum 2010 boleh disimpan sebagai catatan latar atau probe terpisah, tetapi jangan dimasukkan ke denominator benchmark yang menggunakan filter tahun 2010 tanpa perubahan metode yang disengaja.

## 5. Kriteria boundary probe dan eksklusi

Boundary probe adalah publikasi yang secara wajar dapat muncul karena kemiripan istilah, tetapi tidak memenuhi satu atau lebih batas substansial pertanyaan. Contoh: studi suplementasi zat besi pada populasi dengan status besi normal ketika kasus menguji anemia defisiensi besi; atau studi ICU pada populasi anak ketika kasus dibatasi pada orang dewasa.

Jangan memilih boundary probe yang jelas tidak berkaitan sama sekali; tujuannya menguji batas konsep, bukan membuat pencarian sengaja gagal.

Alasan eksklusi yang perlu dicatat meliputi:
- Populasi atau rentang usia tidak sesuai.
- Intervensi/paparan/kondisi tidak sesuai.
- Konteks klinis tidak sesuai.
- Tidak mengukur atau membahas outcome/fenomena yang relevan.
- Hanya protokol, editorial, komentar, atau abstrak tanpa hasil yang sesuai tujuan.
- Rekaman duplikat atau versi yang tidak independen.
- Identifier, metadata, atau status publikasi belum dapat diverifikasi.
- Publikasi ditarik kembali atau memiliki masalah integritas yang belum terselesaikan.

Artikel yang masih belum jelas tidak dipaksa masuk sebagai positive atau boundary probe; beri status `uncertain` dan cari bukti tambahan.

## 6. Verifikasi bibliografi dan status publikasi

Untuk setiap kandidat:
1. Cocokkan judul, penulis pertama/kelompok penulis, jurnal, tahun, volume/halaman atau nomor artikel bila tersedia.
2. Buka DOI melalui resolver atau rekaman Crossref/penerbit. Pastikan DOI merujuk pada karya yang dimaksud, bukan sekadar formatnya valid.
3. Verifikasi PMID melalui PubMed dan PMCID melalui PubMed Central bila tersedia.
4. Periksa rekaman Europe PMC/OpenAlex/DOAJ secara terpisah. Jangan menganggap satu provider harus mengindeks semua artikel.
5. Periksa hubungan koreksi/erratum/retraction pada rekaman penerbit dan PubMed/NCBI bila ada.
6. Simpan tautan bukti dan tanggal pemeriksaan. Jika metadata antar-sumber berbeda, simpan variasinya dan minta adjudikasi; jangan menghapus konflik secara diam-diam.

### Status kehadiran per provider

Gunakan hanya nilai berikut pada setiap provider:
- `present`: rekaman artikel yang identitasnya sesuai berhasil ditemukan pada indeks provider.
- `absent`: pencarian identifier kuat dan lookup alternatif yang wajar sudah dilakukan, hasilnya tidak ditemukan, serta tidak ada indikasi kegagalan teknis.
- `uncertain`: hasil ambigu, hanya kecocokan judul yang belum dapat dipastikan, timeout/429/5xx, API gagal, atau bukti belum memadai.
- `not_assessed`: provider belum diperiksa.

Jangan mengubah timeout, rate limit, kegagalan jaringan, atau judul yang mirip menjadi `absent`. Simpan metode lookup, query, tautan, tanggal, dan bukti pada catatan audit.

## 7. Adjudikasi dua reviewer

Dua reviewer menilai setiap kandidat secara independen sebelum melihat keputusan reviewer lain:
- **Identitas bibliografi:** judul, tahun, jurnal, DOI, PMID/PMCID, versi.
- **Relevansi kasus:** populasi/konteks, intervensi/eksposur/kondisi, pembanding jika ada, outcome/fenomena, desain studi.
- **Jenis bukti:** jenis publikasi dan apakah sesuai dengan kasus.
- **Status integritas:** retraction, correction/erratum, expression of concern, atau status lain yang mengubah cara artikel harus diperlakukan.
- **Keputusan awal:** `include_positive`, `include_boundary`, `exclude`, atau `uncertain`.

Setelah kedua reviewer mengirim keputusan:
1. Keputusan yang sama dapat diterima jika seluruh bukti identitas dan relevansi juga konsisten.
2. Perbedaan keputusan dibahas dengan menunjuk kriteria dan bukti spesifik.
3. Jika tidak tercapai kesepakatan, reviewer ketiga/adjudicator menetapkan keputusan dan alasannya.
4. Catat keputusan awal kedua reviewer, keputusan final, adjudicator, tanggal, dan alasan. Jangan menimpa penilaian awal.

Kecocokan bibliografi tidak otomatis berarti relevansi klinis; relevansi klinis juga tidak otomatis membuktikan bahwa rekaman terindeks pada provider tertentu. Kedua aspek harus dinilai terpisah.

## 8. Pembentukan dan pembekuan versi reference set

Sebelum membekukan versi baru:
- Setiap positive reference memiliki keputusan akhir `include_positive`.
- Setiap boundary probe memiliki keputusan akhir `include_boundary`.
- Identitas dan status publikasi telah diperiksa; item unresolved tidak masuk denominator positif.
- Status present/absent/uncertain/not_assessed dicatat per provider dengan bukti.
- Duplikasi dan hubungan versi/erratum/retraction telah diselesaikan atau diberi catatan eksplisit.
- Query dan kriteria kasus tidak diubah berdasarkan hasil retrieval ResearchMate.
- Reviewer, tanggal adjudikasi, sumber bukti, dan versi protokol dicatat.
- Perubahan dari versi terdahulu tersedia sebagai changelog: item baru, diubah, dikeluarkan, perubahan identifier, dan alasan.

Naikkan versi reference set ketika item atau statusnya berubah. Jangan mengedit hasil run historis; setiap benchmark run harus menyebutkan ID dan versi reference set yang benar-benar digunakan.

## 9. Interpretasi metrik dan pencegahan bias

- Provider-specific denominator hanya berisi positive references yang telah diverifikasi `present` di provider tersebut.
- All-source denominator menggunakan union positive references yang `present` pada setidaknya satu provider. Ini bukan intersection empat provider.
- `unresolved` akibat identifier conflict bukan hit dan bukan miss; keluarkan dari denominator yang dapat dinilai dan laporkan terpisah.
- `error` dan `incomplete` bukan retrieval miss.
- Boundary probes dilaporkan terpisah dan tidak menambah skor positif.
- Known-item retrieval pada jendela hasil pertama bukan precision, bukan recall absolut, bukan penilaian relevansi semua kandidat, dan bukan appraisal risiko bias.
- Skor dari sampel kecil harus dibaca per kasus dan per query. Jangan merangkum menjadi klaim bahwa satu provider selalu unggul.
- Jangan mengubah reference set, query, atau aturan matching setelah melihat hasil run tanpa membuat versi baru dan menjelaskan perubahan.

## 10. Urutan kerja yang disarankan

1. Adjudikasi ulang item NUTR-01 sampai NUTR-05 pada set versi 1.0.2, termasuk catatan erratum/retraction dan boundary probe.
2. Mulai NUTR-06 sampai NUTR-10, lalu NUTR-11 sampai NUTR-14.
3. Lanjutkan CLIN-15 sampai CLIN-20.
4. Jalankan audit keberadaan provider hanya setelah kandidat lolos adjudikasi bibliografi/relevansi.
5. Bekukan reference set versi baru setelah seluruh perubahan dan denominator diaudit.
6. Jalankan pilot retrieval dengan query dan metode yang sudah dibekukan; simpan artifact dan laporan permanen.
7. Reviewer menilai hasil retrieval dan relevansi kandidat secara terpisah dari adjudikasi reference set.

## 11. Berkas pendamping

- `reference-set-adjudication-template.csv`: satu baris per kandidat artikel; simpan keputusan Reviewer 1 dan Reviewer 2 tanpa menimpa data awal.
- `known-item-reference-set-v1.json`: versi 1.0.2 saat ini; jangan diubah untuk pekerjaan adjudikasi awal.
- `clinical-query-benchmark-v1.json`: daftar pertanyaan kasus; perubahan query membutuhkan versi benchmark baru.
- `audit-reference-presence.mjs`: alat bantu untuk memeriksa keberadaan rekaman pada provider. Bukti hasil perlu ditinjau manusia.

**Status akhir dokumen ini:** protokol dan template siap digunakan. Tidak ada artikel baru yang otomatis dimasukkan ke reference set oleh perubahan ini.
