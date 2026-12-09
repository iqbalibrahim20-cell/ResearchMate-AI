# Panduan Validasi Ilmiah ResearchMate AI

**Status:** protokol pilot; belum merupakan hasil validasi  
**Cakupan:** kualitas penemuan literatur dan keterlacakan metadata pada empat sumber artikel: OpenAlex, PubMed, Europe PMC, dan DOAJ.

## 1. Tujuan dan batas klaim

Validasi ini menilai apakah ResearchMate:

1. menerjemahkan maksud query pengguna secara konsisten;
2. mengambil artikel yang relevan dari sumber yang dipilih;
3. menemukan kembali artikel acuan yang telah ditetapkan sebelumnya;
4. mempertahankan tautan dan identitas rekaman yang dapat ditelusuri;
5. menyampaikan kegagalan, timeout, batas kandidat, dan perbedaan cakupan secara jujur.

Validasi ini **tidak** membuktikan bahwa seluruh literatur dunia telah ditemukan, tidak menilai risiko bias atau mutu metodologi artikel, dan tidak menggantikan appraisal kritis maupun strategi pencarian sistematik yang disusun oleh peneliti.

Crossref diperlakukan sebagai layanan metadata/DOI tambahan, bukan sebagai database pencarian artikel kelima.

## 2. Desain pilot

Gunakan benchmark 20 topik klinis pada `validation/clinical-query-benchmark-v1.json`. Topik mencakup gizi klinik dan beberapa topik klinis lintas bidang agar pengujian tidak hanya cocok untuk satu kelompok istilah.

Untuk setiap topik, lakukan pengujian berikut:

- **Broad query:** menguji pencarian dengan bahasa yang lebih umum.
- **Focused Boolean query:** menguji kombinasi konsep dengan AND/OR dan tanda kurung.
- **Phrase probe:** bila tersedia, menguji frasa klinis spesifik atau istilah penting dalam tanda kutip.

Jalankan setiap varian pada setiap sumber secara terpisah, lalu pada mode gabungan. Dengan demikian, kegagalan satu sumber tidak tertutupi oleh keberhasilan sumber lain.

### Aturan konsistensi

- Catat tanggal dan waktu lokal (Asia/Jakarta), build aplikasi, versi Worker, query yang diketik, query hasil preview per sumber, sumber yang dipilih, filter, dan status pagination.
- Jangan mengubah filter di tengah perbandingan. Catat nilai default aplikasi yang aktif; jangan menganggap filter yang tampak sama mempunyai arti identik pada semua database.
- Untuk baseline, gunakan rentang tahun yang sama dan catat secara eksplisit. Setelah baseline, uji filter satu per satu.
- Kumpulkan semua halaman yang tersedia pada setiap sumber sampai tidak ada halaman berikutnya atau batas/galat dinyatakan.
- Jika sumber timeout, mengembalikan HTTP error, atau hanya sebagian hasil, tandai sebagai **partial/failed**, bukan complete.
- Simpan query preview dan tautan rekaman asal. Jangan hanya menyalin judul.
- Jangan memasukkan data pasien, identitas pribadi, atau informasi klinis rahasia ke dalam query.

## 3. Penyusunan seed set (artikel acuan)

Seed set adalah kumpulan artikel relevan yang dipilih secara independen sebelum hasil ResearchMate dinilai. Untuk setiap topik, target awal **3–5 artikel acuan** dengan variasi tipe publikasi yang memang sesuai dengan pertanyaan, misalnya systematic review, guideline, RCT, kohort, atau studi diagnostik.

Prinsip pemilihan:

1. Cari artikel melalui sumber bibliografi atau pedoman yang kredibel secara independen dari hasil ResearchMate.
2. Pastikan judul, penulis, tahun, DOI/PMID/PMCID, dan tautan rekaman asal benar.
3. Catat alasan mengapa artikel merupakan acuan untuk topik tersebut.
4. Jangan memilih seed hanya karena artikel mudah ditemukan oleh ResearchMate.
5. Bila memungkinkan, dua penilai meninjau seed set secara independen dan menyepakati relevansinya sebelum pengujian.
6. Seed set harus dibekukan sebelum hasil pencarian dinilai. Setiap perubahan setelah pengujian harus diberi versi dan alasan.

Seed set **bukan** daftar seluruh artikel relevan. Karena itu, metriknya disebut *known-item/seed retrieval rate*, bukan recall absolut.

### Kelayakan seed per database

Sebelum menghitung retrieval rate, verifikasi apakah setiap seed memang terindeks pada setiap database yang diuji. Catat status per seed dan per provider:

- `present`: rekaman yang sama ditemukan secara eksplisit di indeks provider melalui DOI/PMID/identifier atau direct-record lookup.
- `absent`: pemeriksaan identifier/rekaman provider dilakukan dan menunjukkan artikel tidak ada di indeks provider tersebut.
- `not_assessed`: belum diperiksa pada provider tersebut.
- `uncertain`: pemeriksaan tidak konklusif, gagal, atau metadata tidak cukup untuk memastikan identitas.

Hanya seed berstatus `present` yang masuk denominator *source-specific known-item retrieval rate*. Seed yang terkonfirmasi `absent` tidak boleh dianggap sebagai retrieval miss provider tersebut. Status `not_assessed` dan `uncertain` juga tidak boleh dihitung sebagai miss; selesaikan pemeriksaan atau laporkan metrik provider sebagai belum dapat dinilai.

Ini penting karena cakupan OpenAlex, PubMed, Europe PMC, dan DOAJ berbeda. Keberadaan PMCID tidak otomatis membuktikan bahwa integrasi Europe PMC di aplikasi telah mengambil record tersebut, dan jurnal open-access tidak otomatis membuktikan bahwa artikelnya terdaftar di DOAJ.

Paket pilot awal tersedia di `validation/seed-set-pilot-v1.json`. Semua item di dalamnya adalah kandidat sementara yang ditemukan melalui rekaman PubMed independen, bukan hasil peringkat ResearchMate. Statusnya belum dibekukan; DOI/PMID, relevansi topik, jenis publikasi, dan kelayakan per provider wajib ditinjau sebelum dipakai sebagai seed positif. Item bertipe `boundary_probe` dipakai menguji ketepatan batas topik, bukan sebagai seed positif pada perhitungan retrieval.

## 4. Penilaian relevansi hasil

Gunakan satu rubrik yang sama untuk seluruh sumber:

- **Relevant:** artikel secara substansial membahas populasi/kondisi dan konsep utama yang diminta; tidak harus identik dengan seluruh elemen PICO jika pertanyaannya bersifat eksploratif.
- **Not relevant:** artikel tidak menjawab konsep inti, hanya kebetulan memuat kata yang sama, atau populasinya jelas tidak sesuai.
- **Unclear:** judul/abstrak/metadata yang tersedia belum cukup untuk memutuskan; perlu membuka rekaman atau full text.

Jangan menyamakan kemunculan kata kunci dengan relevansi ilmiah. Untuk pertanyaan intervensi, pertimbangkan populasi, intervensi/paparan, pembanding (bila ada), dan outcome yang dituju. Untuk pertanyaan etiologi/prognosis, nilai kesesuaian paparan, populasi, dan outcome.

Idealnya dua reviewer menilai hasil secara independen. Perbedaan diselesaikan melalui diskusi/adjudikasi; simpan label awal dan label akhir. Jangan menghapus label *unclear* hanya untuk menaikkan angka precision.

## 5. Metrik

Laporkan setiap database secara terpisah dan mode gabungan. Sertakan jumlah kasus yang benar-benar selesai; jangan menghitung sumber gagal sebagai nol relevansi tanpa membedakan kegagalan teknis.

### A. Precision@10 dan Precision@20

\[
P@k = \frac{\text{jumlah artikel relevant pada posisi 1 sampai k}}{\text{jumlah posisi yang benar-benar tersedia dan dinilai sampai k}}
\]

Laporkan juga jumlah label *unclear* dan jumlah hasil yang belum dinilai. Bila hasil yang tersedia kurang dari k, denominator adalah jumlah hasil yang tersedia dan dinilai; laporkan nilai denominator agar pembaca tidak salah menafsirkan angka.

### B. Known-item / seed retrieval rate

\[
\text{Seed retrieval rate} = \frac{\text{jumlah seed unik yang ditemukan}}{\text{jumlah seed valid dalam seed set}}
\]

Sebuah seed dianggap ditemukan bila DOI, PMID, PMCID, atau identitas rekaman lain yang tervalidasi cocok. Kecocokan judul saja harus diperiksa manual. Nilai ini mengukur kemampuan menemukan artikel acuan yang sudah diketahui, **bukan** proporsi seluruh literatur relevan yang berhasil ditemukan. Hitung terpisah per provider dan hanya gunakan seed positif yang status keterindeksannya `present` pada provider tersebut. Jika belum ada denominator yang tervalidasi, tulis `not assessable`, bukan 0%. Item `boundary_probe` tidak dimasukkan ke numerator maupun denominator positive-seed retrieval.

### C. Duplikasi lintas sumber

Gabungkan daftar hasil dari pencarian per sumber, lalu kelompokkan rekaman yang merujuk ke artikel yang sama berdasarkan identifier kuat terlebih dahulu (DOI, PMID, PMCID, OpenAlex Work ID). Cocokkan judul/tahun secara manual bila identifier tidak tersedia.

\[
\text{Duplicate prevalence} = \frac{N_{pooled} - N_{unique}}{N_{pooled}} \times 100\%
\]

Laporkan juga *false merge*: dua artikel berbeda yang keliru digabung. False merge harus ditinjau per kasus; angka duplikasi rendah tidak membenarkan penggabungan yang salah.

### D. Akurasi identifier

Ambil sampel hasil yang memiliki DOI/PMID/PMCID dan cocokkan ke rekaman asal. Catat apakah identifier benar-benar menunjuk artikel yang sama, bukan sekadar bisa dibuka. Laporkan numerator dan denominator, serta kasus konflik.

### E. Ketahanan sumber

Untuk tiap sumber, laporkan jumlah permintaan complete, partial, timeout, gagal, jumlah hasil, latency bila tersedia, dan apakah pagination selesai. Uji koneksi sukses satu kali tidak membuktikan uptime jangka panjang.

## 6. Rencana analisis

Tampilkan sekurang-kurangnya:

- tabel hasil per topik × sumber;
- P@10, P@20, dan jumlah *unclear*;
- seed retrieval rate beserta jumlah seed yang dipakai;
- duplicate prevalence dan false merge yang ditemukan;
- akurasi identifier;
- proporsi request complete/partial/failed dan alasan kegagalan;
- perbedaan hasil antara query broad, focused, dan phrase;
- contoh kegagalan yang penting, bukan hanya rata-rata.

Jangan menggabungkan semua metrik menjadi satu skor tunggal sebelum bobot dan ambang keberhasilan ditentukan secara tertulis. Tampilkan angka per sumber karena jumlah dan relevansi hasil dapat berbeda akibat indeks, field, thesaurus, filter, serta aturan query masing-masing database.

## 7. Kriteria pilot dan keputusan rilis

Tahap pertama adalah **baseline pengukuran**, bukan kompetisi mengejar skor. Tetapkan ambang kelulusan setelah baseline dan tinjauan reviewer, sebelum melakukan perbaikan dan mengukur ulang. Jangan mengubah ambang setelah melihat hasil hanya agar dinyatakan lulus.

Kriteria minimum yang bersifat non-kompromi:

- tidak ada query salah yang diam-diam diterjemahkan tanpa penjelasan;
- rekaman yang ditampilkan memiliki jalur kembali ke sumber asal;
- kegagalan dan hasil parsial dilaporkan secara eksplisit;
- identifier yang dinyatakan cocok telah diperiksa terhadap artikel yang sama;
- tidak ada false merge yang diketahui dibiarkan tanpa penanganan;
- dokumentasi menyatakan cakupan dan keterbatasan sumber.

Setelah baseline, buat daftar prioritas perbaikan berdasarkan dampak: query salah, artikel seed tidak ditemukan, hasil tidak relevan karena pemetaan istilah, salah identitas artikel, duplikasi, atau kegagalan upstream.

## 8. Pengulangan dan reproduksibilitas

Setiap pengujian harus memiliki ID run. Simpan salinan benchmark, seed set, hasil penilaian, konfigurasi, dan versi aplikasi/Worker. Setelah perubahan parser, query translation, deduplikasi, atau integrasi sumber, ulangi kasus yang terdampak dan sebagian kasus kontrol yang tidak berubah.

Jangan menyimpulkan bahwa perubahan meningkatkan kualitas hanya dari satu pencarian langsung. Bandingkan run sebelum/sesudah dengan query, filter, waktu, serta prosedur yang sama sejauh mungkin.

## 9. File kerja

- Benchmark topik: `validation/clinical-query-benchmark-v1.json`
- Template catatan run: `validation/results-template.json`
- Instruksi operasional: `validation/README.md`

**Status saat dokumen dibuat:** protokol dan kasus uji awal disiapkan. Seed set, penilaian reviewer, hasil metrik, dan kesimpulan validasi belum diisi.