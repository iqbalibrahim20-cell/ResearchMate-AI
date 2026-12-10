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

### Cakupan runner otomatis saat ini

Workflow known-item retrieval menjalankan baris provider-specific dan benchmark gabungan Semua sumber secara terpisah. Baris gabungan dibentuk dari respons awal empat provider yang sama, lalu menerapkan deduplikasi identitas lintas provider dan pemilihan halaman pertama menurut sort yang digunakan. Untuk relevance, digunakan Reciprocal Rank Fusion (RRF). Baris error atau incomplete tidak diberi retrieval score.

### Aturan konsistensi

- Catat tanggal dan waktu lokal (Asia/Jakarta), build aplikasi, versi Worker, query yang diketik, query hasil preview per sumber, sumber yang dipilih, filter, dan status pagination.
- Jangan mengubah filter di tengah perbandingan. Catat nilai default aplikasi yang aktif; jangan menganggap filter yang tampak sama mempunyai arti identik pada semua database.
- Untuk baseline, gunakan rentang tahun yang sama dan catat secara eksplisit. Setelah baseline, uji filter satu per satu.
- Kumpulkan semua halaman yang tersedia pada setiap sumber sampai tidak ada halaman berikutnya atau batas/galat dinyatakan.
- Jika sumber timeout, mengembalikan HTTP error, atau hanya sebagian hasil, tandai sebagai **partial/failed**, bukan complete.
- Simpan query preview dan tautan rekaman asal. Jangan hanya menyalin judul.
- Jangan memasukkan data pasien, identitas pribadi, atau informasi klinis rahasia ke dalam query.

## 3. Artikel acuan pengujian (known-item reference set)

Artikel acuan pengujian adalah publikasi yang identitasnya sudah diketahui dan dipilih secara independen untuk menguji apakah ResearchMate dapat menemukannya kembali. Kumpulan ini disebut *known-item reference set*.

**Penting: daftar artikel acuan bukan batas pencarian ResearchMate.** Daftar ini hanya dipakai oleh protokol evaluasi. Aplikasi produksi tidak mengimpor atau menggunakan daftar ini untuk menyaring hasil. Ketika pengguna menjalankan pencarian, ResearchMate tetap meminta rekaman yang cocok dari database terpilih dan dapat menampilkan artikel mana pun yang memenuhi query serta aturan sumber, filter, pagination, dan batas teknis yang sedang berlaku. Artikel yang tidak tercantum dalam daftar acuan tetap boleh dan diharapkan muncul.

Untuk setiap topik, target awal **3–5 artikel acuan** dengan variasi tipe publikasi yang sesuai, misalnya systematic review, guideline, RCT, kohort, atau studi diagnostik. Daftar referensi bukan daftar seluruh literatur relevan dan bukan gold standard yang sudah tervalidasi.

Prinsip penyusunan:

1. Pilih artikel dari sumber bibliografi atau pedoman yang kredibel secara independen dari hasil peringkat ResearchMate.
2. Pastikan judul, penulis, tahun, DOI/PMID/PMCID, dan tautan rekaman asal benar.
3. Catat alasan mengapa artikel tersebut menjadi acuan untuk pertanyaan uji.
4. Jangan memilih artikel hanya karena artikel itu mudah ditemukan oleh ResearchMate.
5. Bila memungkinkan, dua penilai memeriksa kesesuaian artikel secara independen sebelum pengujian.
6. Bekukan versi reference set sebelum hasil pencarian dinilai. Setiap perubahan setelah pengujian harus diberi versi dan alasan.

Reference set mengukur *known-item retrieval*, bukan recall absolut. Keberhasilan menemukan artikel acuan tidak membuktikan bahwa seluruh artikel relevan telah ditemukan; kegagalan menemukan satu artikel acuan juga perlu ditelusuri menurut sumber, indexing, query, filter, dan pagination.

### Kelayakan artikel acuan per database

Sebelum menghitung retrieval rate, verifikasi apakah setiap artikel acuan memang terindeks pada setiap database yang diuji. Catat status per artikel dan per provider:

- `present`: rekaman artikel yang sama ditemukan secara eksplisit di indeks provider melalui DOI/PMID/identifier atau direct-record lookup.
- `absent`: pemeriksaan identifier/rekaman provider dilakukan dan menunjukkan artikel tidak ada di indeks provider tersebut.
- `not_assessed`: belum diperiksa pada provider tersebut.
- `uncertain`: pemeriksaan tidak konklusif, gagal, atau metadata tidak cukup untuk memastikan identitas.

Hanya artikel acuan berstatus `present` yang masuk denominator *source-specific known-item retrieval rate*. Artikel yang terkonfirmasi `absent` tidak boleh dianggap sebagai retrieval miss provider tersebut. Status `not_assessed` dan `uncertain` juga tidak boleh dihitung sebagai miss; selesaikan pemeriksaan atau laporkan metrik provider sebagai belum dapat dinilai.

Ini penting karena cakupan OpenAlex, PubMed, Europe PMC, dan DOAJ berbeda. Keberadaan PMCID tidak otomatis membuktikan bahwa integrasi Europe PMC di aplikasi telah mengambil record tersebut, dan jurnal open-access tidak otomatis membuktikan bahwa artikelnya terdaftar di DOAJ.

Audit keterindeksan otomatis tersedia pada `validation/audit-reference-presence.mjs`. Audit tersebut menggunakan PMID untuk OpenAlex, PMID + SRC:MED untuk Europe PMC, dan DOI untuk DOAJ. Laporan dibangun sebagai artifact GitHub Actions; status `uncertain` tidak boleh diperlakukan sebagai `absent`. Untuk artikel tanpa DOI, pencarian judul saja memerlukan pemeriksaan manual.\n\nDaftar awal tersedia di `validation/known-item-reference-set-v1.json`. Daftar ini berisi 20 artikel acuan sementara untuk lima dari 20 topik benchmark. Semua ditemukan dari rekaman PubMed independen, bukan dari hasil peringkat ResearchMate. Statusnya belum dibekukan; identitas bibliografi, relevansi topik, jenis publikasi, dan keberadaan di masing-masing provider wajib ditinjau sebelum menghitung retrieval rate. Item bertipe `boundary_probe` dipakai menguji ketepatan batas topik dan tidak dimasukkan ke perhitungan retrieval positif.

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

### B. Known-item reference retrieval rate

\[
\text{Known-item retrieval rate} = \frac{\text{artikel acuan terverifikasi yang ditemukan}}{\text{artikel acuan yang terkonfirmasi terindeks pada provider}}
\]

Artikel acuan dianggap ditemukan bila DOI, PMID, PMCID, atau identitas rekaman lain yang tervalidasi cocok. Kecocokan judul saja harus diperiksa manual. Nilai ini mengukur kemampuan menemukan kembali artikel yang sudah diketahui, **bukan** proporsi seluruh literatur relevan yang berhasil ditemukan. Hitung terpisah per provider dan hanya gunakan artikel acuan positif yang status keterindeksannya `present` pada provider tersebut. Jika denominator belum tervalidasi, tulis `not assessable`, bukan 0%. Item `boundary_probe` tidak dimasukkan ke numerator maupun denominator retrieval positif.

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
- known-item retrieval rate beserta jumlah artikel acuan yang dipakai;
- duplicate prevalence dan false merge yang ditemukan;
- akurasi identifier;
- proporsi request complete/partial/failed dan alasan kegagalan;
- perbedaan hasil antara query broad, focused, dan phrase;
- contoh kegagalan yang penting, bukan hanya rata-rata.

Jangan menggabungkan semua metrik menjadi satu skor tunggal sebelum bobot dan ambang keberhasilan ditentukan secara tertulis. Tampilkan angka per sumber karena jumlah dan relevansi hasil dapat berbeda akibat indeks, field, thesaurus, filter, serta aturan query masing-masing database.

### Uji mode Semua sumber

Mode gabungan harus diuji terpisah dari setiap provider tunggal. Gabungkan respons awal OpenAlex, PubMed, Europe PMC, dan DOAJ, lalu terapkan kunci deduplikasi frontend (DOI, PMID, PMCID, OpenAlex Work ID, dan fallback judul+tahun+penulis pertama atau jurnal yang konservatif). Jangan menggabungkan rekaman ketika identifier kuat yang sama-sama tersedia saling bertentangan.

Untuk pengurutan relevance, hitung Reciprocal Rank Fusion dari posisi rekaman pada setiap provider: jumlahkan `1 / (60 + rank_provider)` untuk setiap sumber yang menyumbang rekaman tersebut. Pertahankan posisi mentah provider sebelum filter tahun/deduplikasi. Untuk year-desc, urutkan kandidat unik berdasarkan tahun publikasi menurun. Catat kebijakan tie-breaker dan ketidakpastian urutan tie akibat respons sumber paralel.

Gunakan hanya halaman respons pertama tiap provider untuk menyusun halaman gabungan. Jangan menggunakan halaman kedua atau berikutnya yang diambil oleh runner khusus provider tunggal. Untuk relevance, tandai incomplete bila deduplikasi halaman awal menyisakan kurang dari 20 artikel sementara sumber masih memiliki hasil. Untuk year-desc, tandai incomplete secara konservatif bila ada provider yang menghasilkan kurang dari 20 kandidat bertahun valid pada halaman awal tetapi masih memiliki hasil; kandidat dari halaman berikutnya dapat mengubah urutan global 20 artikel terbaru.

## 7. Kriteria pilot dan keputusan rilis

Tahap pertama adalah **baseline pengukuran**, bukan kompetisi mengejar skor. Tetapkan ambang kelulusan setelah baseline dan tinjauan reviewer, sebelum melakukan perbaikan dan mengukur ulang. Jangan mengubah ambang setelah melihat hasil hanya agar dinyatakan lulus.

Kriteria minimum yang bersifat non-kompromi:

- tidak ada query salah yang diam-diam diterjemahkan tanpa penjelasan;
- rekaman yang ditampilkan memiliki jalur kembali ke sumber asal;
- kegagalan dan hasil parsial dilaporkan secara eksplisit;
- identifier yang dinyatakan cocok telah diperiksa terhadap artikel yang sama;
- tidak ada false merge yang diketahui dibiarkan tanpa penanganan;
- dokumentasi menyatakan cakupan dan keterbatasan sumber.

Setelah baseline, buat daftar prioritas perbaikan berdasarkan dampak: query salah, artikel acuan tidak ditemukan, hasil tidak relevan karena pemetaan istilah, salah identitas artikel, duplikasi, atau kegagalan upstream.

## 8. Pengulangan dan reproduksibilitas

Setiap pengujian harus memiliki ID run. Simpan salinan benchmark, reference set, hasil penilaian, konfigurasi, dan versi aplikasi/Worker. Setelah perubahan parser, query translation, deduplikasi, atau integrasi sumber, ulangi kasus yang terdampak dan sebagian kasus kontrol yang tidak berubah.

Jangan menyimpulkan bahwa perubahan meningkatkan kualitas hanya dari satu pencarian langsung. Bandingkan run sebelum/sesudah dengan query, filter, waktu, serta prosedur yang sama sejauh mungkin.

## 9. File kerja

- Benchmark topik: `validation/clinical-query-benchmark-v1.json`
- Template catatan run: `validation/results-template.json`
- Instruksi operasional: `validation/README.md`

**Status saat dokumen dibuat:** protokol dan kasus uji awal disiapkan. Artikel acuan, penilaian reviewer, hasil metrik, dan kesimpulan validasi belum diisi.

### Snapshot historis audit keberadaan artikel di provider (9 Desember 2026)

Audit exact-identifier awal selesai di [GitHub Actions run #1](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48218577527) terhadap reference-set versi 1.0.0: OpenAlex 20/20 present; Europe PMC 19 present dan 1 uncertain; DOAJ 4 present, 15 absent dari indeks artikel DOAJ, dan 1 uncertain. Setelah boundary probe dikeluarkan, denominator positif pada snapshot awal adalah OpenAlex 19, Europe PMC 18, dan DOAJ 3.

Pada snapshot tersebut, Europe PMC NUTR-03-R02 belum dapat diperiksa karena gangguan request. DOAJ NUTR-02-R02 berstatus uncertain karena DOI belum dicatat pada reference-set versi 1.0.0. Ketidakpastian tidak boleh diubah menjadi absent tanpa pemeriksaan identifier provider.

### Audit ulang provider (10 Desember 2026)

Audit ulang [GitHub Actions run #3](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48434174669) dilakukan terhadap reference-set versi 1.0.1 dan seluruh 60 lookup (20 artikel × 3 provider) selesai dengan respons yang dapat dinilai.

| Provider | Present (20 total) | Absent | Uncertain | Positive references eligible |
|---|---:|---:|---:|---:|
| OpenAlex | 20 | 0 | 0 | 19 |
| Europe PMC | 20 | 0 | 0 | 19 |
| DOAJ | 4 | 16 | 0 | 3 |

Europe PMC NUTR-03-R02 (PMID 39163033) kini present: exact MED/PMID lookup menghasilkan rekaman dengan judul dan DOI yang sesuai. Dengan demikian, denominator positif Europe PMC meningkat dari 18 menjadi 19.

DOAJ NUTR-02-R02 (PMID 38013011; DOI 10.1016/j.cpcardiol.2023.102217) kini absent dari indeks artikel DOAJ: exact DOI lookup menghasilkan nol rekaman. Ini hanya menyatakan ketiadaan pada indeks artikel DOAJ pada waktu audit, bukan ketiadaan di PubMed, OpenAlex, Europe PMC, atau literatur ilmiah lain. Denominator positif DOAJ tetap 3 karena boundary probe tidak dihitung sebagai referensi positif.

Boundary probe NUTR-03-R05 tetap present pada keempat sumber dan dikeluarkan dari numerator maupun denominator known-item retrieval positif. Status PubMed present untuk seluruh 20 artikel berasal dari pemeriksaan record PubMed langsung yang digunakan untuk menyusun reference set; workflow run #3 sendiri mengulang pemeriksaan OpenAlex, Europe PMC, dan DOAJ.

Rincian per artikel dan bukti permintaan: validation/provider-presence-audit-2026-12-10.json. Snapshot audit 9 Desember dipertahankan sebagai arsip historis. Reference set versi 1.0.2 menerapkan status provider yang telah dikonfirmasi pada audit ulang ini.

### Uji retrieval known-item halaman pertama

Untuk memisahkan **keterindeksan provider** dari **keberhasilan query ResearchMate**, jalankan `validation/run-known-item-retrieval.mjs`. Workflow mengambil lima topik awal yang memiliki artikel acuan, lalu menjalankan broad dan focused query secara terpisah untuk keempat provider.

Uji meniru konfigurasi halaman pertama saat ini: tahun 2010–tahun berjalan, urutan terbaru, batch 20 untuk OpenAlex/PubMed/Europe PMC; DOAJ mengambil 100 kandidat awal, filter tahun, urutkan tahun terbaru, lalu memilih 20. OpenAlex dan PubMed menggunakan Worker produksi yang aktif, sedangkan Europe PMC dan DOAJ langsung ke API masing-masing.

Pencocokan known-item membutuhkan DOI atau PMID yang sama persis dan tidak bertentangan dengan identifier kuat lain. Judul/tahun tanpa identifier tidak cukup. Denominator hanya memuat `positive_reference` yang `present` pada provider; boundary probe, `absent`, `uncertain`, dan `not_assessed` dikeluarkan. Request yang gagal menghasilkan status error dan nilai metrik `not scored`, bukan nol atau daftar miss palsu.

Uji ini hanya memeriksa halaman pertama per query dan bukan pencarian exhaustive. Retrieval rate bukan precision, recall absolut, mutu metodologi, atau penilaian klinis. Laporkan hasil per topik dan per provider; hindari satu skor agregat tanpa adjudikasi reviewer. Dengan hanya tiga positive reference yang eligible pada DOAJ, hasil DOAJ harus diperlakukan sebagai deskriptif saja.

Untuk DOAJ, audit runner juga harus melaporkan secara terpisah jumlah kandidat yang dikeluarkan karena tahun sebelum batas bawah (2010), tahun setelah batas atas (tahun UTC berjalan), serta tahun kosong/tidak dapat diparsing. Ketiga kelompok ini harus membentuk partisi yang saling lepas dan jumlahnya harus sama dengan selisih antara kandidat diterima dan kandidat yang lolos rentang tahun. Angka ini menjelaskan perilaku filter, bukan retrieval miss.


### Interpretasi hasil retrieval sort terbaru vs relevance

Perbandingan 9 Desember 2026 menjalankan 80 kombinasi (lima topik, broad/focused, empat provider, dua mode sort) dan seluruhnya selesai tanpa error/incomplete.

Temuan deskriptif: relevance meningkatkan artikel acuan yang tampil pada halaman pertama OpenAlex (broad 1/19; focused 2/19) dan PubMed (broad 4/19; focused 2/19) dibanding year-desc (OpenAlex 0/19 dan 0/19; PubMed 0/19 dan 1/19). Europe PMC tidak berbeda (broad 0/18; focused 1/18 pada kedua mode). DOAJ tidak menemukan artikel positif dari denominator tiga artikel; sampel terlalu kecil untuk klaim performa.

Satu boundary probe NUTR-03-R05 muncul di PubMed relevance pada peringkat 15 dan 20 untuk query broad dan focused. Karena artikel ini membahas suplementasi besi pada wanita hamil dengan status besi normal, bukan referensi positif anemia defisiensi besi, artikel tersebut tetap tidak dihitung sebagai hit positif. 

Hasil lengkap dan rincian tiap kandidat tersedia sebagai artifact GitHub Actions [run #4](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48224705928); ringkasan permanen: `validation/provider-retrieval-sort-comparison-2026-12-09.json`.

Angka ini adalah retrieval halaman pertama, bukan recall seluruh database. Jangan menyimpulkan kualitas global ResearchMate dari lima topik dan reference set yang belum diadjudikasi reviewer. Langkah berikutnya adalah review relevansi artikel acuan dan audit query topic-mapping sebelum memperluas uji.
