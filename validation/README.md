# Paket Validasi Ilmiah ResearchMate

Paket ini adalah alat kerja untuk menguji kualitas pencarian. Paket ini bukan fitur filter aplikasi, bukan daftar artikel yang boleh muncul, dan bukan klaim bahwa kualitas pencarian sudah tervalidasi.

## Audit terbaru

Lihat [audit rinci pilot #27 dan addendum validasi PR #61 sampai 30 Desember 2026](reports/pilot-27-hybrid-ranking-audit-2026-12-11.md) untuk hasil historis pilot #27, paired ranking, pengayaan PubMed EFetch, dan release gates. Pilot #27 asli tetap berstatus PARTIAL. Follow-up schema 1.9.0 terbaru (run #81) menyelaraskan benchmark All-source dengan pagination yang terlihat oleh frontend: 80/80 baris provider-specific dan 20/20 baris combined selesai tanpa error/incomplete. Recall known-item All-source year-desc 0/19 untuk broad maupun focused; relevance 1/19 broad dan 2/19 focused. PubMed Preview run #81 tidak tervalidasi: semua 20 baris diagnostik mendapat Cloudflare Error 1042 karena Preview Worker tidak diprovisioning; jangan membaca status job upload sebagai keberhasilan EFetch.

## Prinsip yang wajib dipahami

**Artikel acuan hanya dipakai untuk menguji apakah ResearchMate dapat menemukan kembali publikasi yang identitasnya telah diketahui.** Artikel acuan tidak membatasi query, tidak menjadi allowlist/whitelist hasil, dan tidak menentukan artikel apa yang boleh ditampilkan oleh aplikasi.

ResearchMate tetap menelusuri sumber artikel yang dipilih pengguna (OpenAlex, PubMed, Europe PMC, dan DOAJ) dan menampilkan rekaman yang cocok dengan query sesuai field, filter, pagination, batas API, dan keterbatasan sumber masing-masing. Artikel yang tidak tercantum dalam reference set tetap boleh muncul dan tidak boleh disembunyikan hanya karena tidak ada di file validasi.

## Batas validasi Worker pada pull request

Known-item pilot memakai endpoint yang ditetapkan oleh `RESEARCHMATE_WORKER_URL`. Di workflow GitHub saat ini, endpoint tersebut adalah Cloudflare Worker produksi `researchmate-api.baliemmm.workers.dev`. Karena itu, ketika sebuah pull request mengubah `worker.js`, pilot ini hanya mengukur perilaku endpoint produksi yang sedang aktif; ia **tidak** mengeksekusi kode Worker dari branch pull request. Validasi perubahan Worker harus dilakukan melalui unit/integration test Worker atau deployment preview yang secara eksplisit dipasang sebagai `RESEARCHMATE_WORKER_URL`. Field `worker_validation_scope` di laporan merekam batas ini agar tidak ada klaim validasi yang berlebihan.

## Interpretasi status workflow retrieval

Status GitHub Actions `success` menyatakan runner selesai, menghasilkan laporan, dan mengunggah artifact. Status itu tidak otomatis berarti seluruh permintaan provider sukses atau seluruh query memperoleh kandidat lengkap. Laporan sekarang menampilkan `Overall report status: COMPLETE` atau `PARTIAL`, disertai hitungan baris provider dan All-source yang `error` atau `incomplete`. Baris tersebut tidak boleh dihitung sebagai retrieval miss. Gangguan upstream seperti HTTP 429/5xx harus dicatat sebagai error/partial, lalu dinilai atau diuji ulang; bukan diubah menjadi skor nol.

## Parity query dan frontend

Benchmark known-item menggunakan query builder DOAJ yang sama dengan aplikasi, yaitu `retrieval-query.mjs`. Modul ini menerapkan rentang tahun pada query DOAJ sebelum jendela kandidat dibatasi; runner tetap melakukan validasi metadata tahun secara lokal sebagai lapisan defensif. Exact-phrase mode aplikasi juga diteruskan melalui modul yang sama. Jangan menambahkan filter tahun DOAJ secara terpisah di runner atau frontend.

Workflow known-item retrieval berjalan pada pull request dan push ke `main` ketika file yang memengaruhi query, retrieval, deduplikasi, sorting, Worker, reference set, atau benchmark berubah. Workflow ini juga dapat dijalankan manual. Hasilnya tetap merupakan benchmark known-item dengan cakupan yang dijelaskan di laporan, bukan skor recall absolut.

## Metadata untuk pemeringkatan

- OpenAlex: Worker memilih `abstract_inverted_index` dan `keywords`. Aplikasi merekonstruksi inverted index menjadi teks abstrak; keyword object `display_name` juga dipertahankan.
- Batas validasi saat Worker produksi dipakai: runner belum melihat field OpenAlex baru dari branch PR sampai `worker.js` dideploy ke preview/produksi. Laporan schema 1.7.0 mencatat batas ini pada `openalex_metadata_validation_scope`; hasil pilot sebelum deploy tidak boleh dianggap menguji abstrak OpenAlex yang baru.
- Europe PMC: permintaan pencarian artikel memakai `resultType=core` agar abstrak, tautan full text, dan MeSH dapat dipakai bila tersedia. Respons core lebih besar daripada lite, sehingga tetap dipantau dari sisi timeout dan performa.
- Provider lain: hanya metadata yang benar-benar dikembalikan oleh sumber yang dapat digunakan. PubMed ESummary tidak diasumsikan memuat abstrak.
- Ekstraksi metadata dilakukan oleh modul bersama `article-metadata.mjs` untuk browser dan benchmark. Abstrak yang tidak tersedia tetap kosong; sistem tidak mengarang metadata.

## Pemeringkatan relevansi di aplikasi dan benchmark

Mode **Perkiraan relevansi** menggabungkan dua sinyal secara deterministik:

- 70% kecocokan leksikal terhadap query pada judul, kata kunci, dan abstrak bila metadata tersebut tersedia.
- 30% Reciprocal Rank Fusion (RRF) dari posisi sumber. RRF memberi kontribusi lebih ketika artikel berada di posisi lebih tinggi atau ditemukan oleh beberapa provider.

Pemetaan konsep/sinonim menggunakan definisi yang sama dengan query engine agar variasi istilah klinis yang telah dipetakan dapat memperoleh skor konsep yang sama. Untuk komponen leksikal, judul diberi bobot tertinggi, disusul kata kunci dan abstrak. Jika metadata teks tidak tersedia, kontribusi leksikal menjadi nol dan RRF tetap menjadi fallback.

Penting: skor tersebut hanya **alat pengurutan kandidat**, bukan klasifikasi relevansi klinis, bukan penilaian kualitas jurnal, dan bukan appraisal metodologi. Skor tidak menilai sendiri kesesuaian populasi, intervensi, pembanding, outcome, desain penelitian, risiko bias, duplikasi cohort, correction/erratum, atau kepastian bukti. Artikel tidak dihapus berdasarkan skor; pengguna tetap dapat menelaah hasil dan membuka rekaman sumber.

Benchmark memakai modul yang sama dengan browser dan mengumpulkan abstrak/kata kunci dari rekaman provider bila tersedia. Perbandingan sebelum/sesudah harus menggunakan reference set yang sama, query dan filter yang sama, status provider complete, dan hasil yang sama-sama telah dinilai manusia. Laporkan recall@5, recall@10, recall@20, serta precision@k atau penilaian relevansi manusia jika denominator dan labelnya tersedia. Jangan mengubah bobot berdasarkan satu pilot kecil untuk mengejar angka 100%; gunakan holdout cases dan reviewer independen agar optimasi tidak overfit.

## Mulai

Untuk memperluas reference set, gunakan [Protokol perluasan dan adjudikasi dua reviewer](reference-set-expansion-protocol.md) dan salin [template adjudikasi CSV](reference-set-adjudication-template.csv). Jangan memilih artikel acuan dari ranking ResearchMate; pilih dan verifikasi secara independen sebelum menjalankan benchmark.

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

Gunakan `validation/audit-reference-presence.mjs` untuk memeriksa apakah setiap kandidat dapat ditemukan secara independen pada indeks provider menggunakan identifier yang kuat:

- OpenAlex: exact PMID lookup.
- PubMed: exact PMID ESummary lookup, dengan pemeriksaan judul dan DOI bila DOI tersedia.
- Europe PMC: exact `EXT_ID:PMID AND SRC:MED`.
- DOAJ: exact DOI lookup. Jika artikel tidak memiliki DOI, title/year lookup hanya menghasilkan status `uncertain` dan memerlukan pemeriksaan manual.

Audit ini memeriksa **keberadaan rekaman dalam indeks provider**, bukan apakah query umum ResearchMate berhasil menemukan artikel. Kedua hal tersebut adalah pengukuran yang berbeda.

Workflow `Known-item reference provider presence audit` memeriksa active reference set. Workflow `Proposed reference candidate provider presence audit` memeriksa longlist kandidat terpisah melalui input `RESEARCHMATE_REFERENCE_PATH`; hasil kandidat disimpan sebagai artifact JSON tersendiri. Keduanya dapat dijalankan ulang melalui `workflow_dispatch`; artifact disimpan 30 hari.

Jangan memperlakukan timeout, HTTP 429/5xx, kesalahan jaringan, kecocokan judul yang belum pasti, atau pencarian tanpa identifier kuat sebagai `absent`. Status `uncertain` tidak masuk denominator. Hasil audit tidak mengubah file reference set secara otomatis; reviewer harus memeriksa bukti dan mengesahkan setiap perubahan.

## Batch kandidat independen NUTR-06 sampai NUTR-08

File `reference-set-candidates-nutr-06-08-2026-12-10.json` berisi 15 calon artikel (masing-masing lima untuk NUTR-06, NUTR-07, dan NUTR-08). Gunakan [ringkasan reviewer per topik](reference-candidate-review-nutr06-08-2026-12-10.md) untuk melihat desain studi, relevansi, batasan dan isu integritas setiap kandidat, serta [lembar adjudikasi CSV yang telah terisi](reference-candidate-adjudication-nutr06-08-2026-12-10.csv) untuk mencatat keputusan Reviewer 1 dan Reviewer 2 tanpa menyalin bibliografi manual. Status file adalah `proposed_candidates_not_adjudicated_not_for_scoring`; seluruh item menunggu dua reviewer, pemeriksaan integritas bibliografi, dan audit keberadaan masing-masing provider. Kandidat ini **belum** ditambahkan ke active reference set v1.0.2 dan tidak boleh masuk denominator retrieval sebelum disetujui.

Hasil audit kandidat tersimpan pada [laporan provider presence NUTR-06 sampai NUTR-08](reports/reference-candidate-presence-nutr-06-08-2026-12-10.md), dengan 15/15 present di OpenAlex, 15/15 PubMed, 14 present + 1 uncertain di Europe PMC, dan 2 present + 13 absent pada indeks artikel DOAJ. Satu status uncertain (NUTR-06-C02) disebabkan timeout Europe PMC. Audit kandidat otomatis dapat diulang melalui workflow `Proposed reference candidate provider presence audit`. Audit menggunakan exact PMID/DOI lookup untuk OpenAlex, PubMed, Europe PMC, dan DOAJ. Bila PMID dan DOI sama-sama cocok, metadata judul yang memiliki varian provider tercatat sebagai `title_variant`, bukan dianggap rekaman berbeda; bila hanya satu identifier kuat cocok tetapi judul tidak concordant, status tetap `uncertain`. Hasil `present` hanya membuktikan rekaman provider cocok secara bibliografi; hasil tersebut tidak menggantikan keputusan relevansi klinis reviewer. Kegagalan teknis atau kecocokan ambigu tetap `uncertain`.

Catatan khusus batch:
- NUTR-07-C05 menggunakan judul kanonik publisher Wiley; field judul PubMed/Europe PMC menyertakan tambahan Guest Editor/sponsor, sementara PMID dan DOI sama. Variasi ini disimpan eksplisit dan audit menggunakan dual exact identifier sebagai bukti presence, sambil tetap mencatat title variant. PubMed mencatat issue year Desember 2025, Wiley first published 12 Januari 2026, dan versi bahasa Jepang diterbitkan April 2025.
- NUTR-08-C03 memiliki published erratum PMID 33229127; reviewer harus memeriksa lingkup koreksi tersebut.
- NUTR-08-C05 adalah RCT single-centre enam bulan berstatus ahead-of-print; endpoint utama renal function reserve dan perubahan eGFR tidak berbeda bermakna antar-kelompok. Jangan membacanya sebagai bukti definitif untuk progresi CKD jangka panjang.

## Batch kandidat independen NUTR-09 sampai NUTR-11

File `reference-set-candidates-nutr-09-11-2026-12-10.json` berisi 15 calon artikel (lima untuk setiap kasus NUTR-09, NUTR-10 dan NUTR-11). Gunakan [ringkasan reviewer per topik](reference-candidate-review-nutr09-11-2026-12-10.md) untuk desain, populasi, relevansi, batasan, serta isu correction/overlap; [lembar adjudikasi CSV](reference-candidate-adjudication-nutr09-11-2026-12-10.csv) sudah diisi metadata bibliografi agar Reviewer 1 dan 2 dapat menilai tanpa menyalin data secara manual.

Status batch `proposed_candidates_not_adjudicated_not_for_scoring`; seluruh keputusan reviewer dan provider presence masih pending/not_assessed. Kandidat belum ditambahkan ke active reference set v1.0.2 dan tidak masuk denominator retrieval sebelum adjudikasi dan versi baru dibekukan.

Audit provider berjalan melalui workflow terpisah `Proposed reference candidate provider presence audit NUTR-09 to NUTR-11`, memakai skrip exact PMID/DOI empat-provider yang sama dan concurrency group serial untuk menghindari beban paralel Europe PMC. Hasil audit akan diarsipkan pada `reports/reference-candidate-presence-nutr-09-11-2026-12-10.md`; status `uncertain` akibat timeout/response malformed tidak boleh diubah menjadi absent.

Catatan khusus:
- NUTR-09-C02 adalah subgroup analysis PREDIMED; periksa desain alokasi cluster yang berlaku pada sebagian peserta.
- NUTR-09-C03 merupakan follow-up dari trial Esposito yang sama dengan artikel awal 2009; keduanya tidak boleh dihitung sebagai dua trial independen.
- NUTR-10-C01 Look AHEAD memiliki linked correction/update pada 2014; review scope correction sebelum final inclusion.
- NUTR-10-C02 SELECT mensyaratkan established CVD dan tanpa diabetes; jangan generalisasi sebagai primary prevention untuk seluruh populasi obesitas.
- NUTR-10-C05 umbrella review 2026 mengandung banyak underlying review dengan confidence rendah/kritis rendah dan heterogenitas tinggi; pooled effects harus diperlakukan hati-hati.
- NUTR-11-C02 ESMO cachexia guideline memiliki PubMed ErratumIn link yang judulnya tampak mengarah pada artikel framework ESMO lain; reviewer harus memeriksa isi correction record, bukan mengasumsikan link tersebut pasti mengubah guideline.
- NUTR-11-C05 adalah single-arm phase II EPA-enriched ONS study; primary endpoint tidak tercapai dan adherence rendah; tidak bisa menyimpulkan kausalitas atau efficacy dibanding usual care.


## Batch kandidat independen NUTR-12 sampai NUTR-14

File `reference-set-candidates-nutr-12-14-2026-12-10.json` berisi 15 calon artikel (lima untuk masing-masing NUTR-12, NUTR-13, dan NUTR-14). Gunakan [ringkasan reviewer](reference-candidate-review-nutr12-14-2026-12-10.md) untuk menilai relevansi, desain, outcome, batasan dan isu integritas, serta [lembar adjudikasi CSV](reference-candidate-adjudication-nutr12-14-2026-12-10.csv) untuk keputusan Reviewer 1 dan Reviewer 2. Seluruh keputusan masih `pending`; semua provider masih `not_assessed`. Kandidat belum masuk active reference set v1.0.2 dan tidak boleh dipakai untuk scoring sebelum adjudikasi final.

Audit keberadaan provider akan dijalankan melalui workflow `Proposed reference candidate provider presence audit NUTR-12 to NUTR-14` setelah batch masuk ke `main`. Untuk WHO guideline NUTR-12-C01, DOI tidak tersedia; karena itu, DOAJ exact-DOI lookup tidak dapat menetapkan presence/absence dan statusnya harus tetap `uncertain` atau `not_assessed` setelah pemeriksaan, bukan `absent`. Audit exact PMID pada provider lain tidak menggantikan pemeriksaan manual atas identitas dan relevansi.

Catatan klinis dan metodologis yang harus dipertahankan saat adjudikasi:
- NUTR-12 membedakan feeding-practice outcomes dari LAZ/stunting. Cluster trial Ethiopia mempunyai empat co-primary outcomes tanpa multiplicity adjustment; temuan stunting bersifat suggestive, bukan confirmatory. Companion report dari trial NCT05871346 tidak boleh dihitung sebagai RCT independen kedua.
- NUTR-13 membedakan vitamin D versus placebo dari regimen dosis tinggi versus dosis rendah, serta pencegahan pada kehamilan umum dari suplementasi adjuvan pada perempuan yang sudah didiagnosis GDM. Periksa overlap trial antar-review.
- NUTR-14 membedakan surrogate (CAP, ALT, LSM) dari fibrosis progression dan hard clinical outcomes. RCT Co-Co-Nut memiliki desain alokasi yang perlu diperiksa terhadap protokol/registrasi dan comparability antar-kelompok.

**Status batch:** longlist independen untuk adjudikasi, bukan kumpulan positive references final. Tidak ada kandidat yang otomatis ditambahkan ke active reference set atau denominator retrieval.


## Batch kandidat independen CLIN-15 sampai CLIN-17

File `reference-set-candidates-clin-15-17-2026-12-10.json` berisi 15 kandidat (masing-masing lima untuk CLIN-15, CLIN-16 dan CLIN-17). Baca [ringkasan reviewer](reference-candidate-review-clin15-17-2026-12-10.md) dan isi [CSV adjudikasi dua reviewer](reference-candidate-adjudication-clin15-17-2026-12-10.csv). Semua keputusan masih `pending`; status provider `not_assessed`. Batch ini tidak masuk active reference set v1.0.2.

Audit provider akan berjalan melalui workflow `Proposed reference candidate provider presence audit CLIN-15 to CLIN-17` setelah merge. Audit exact-ID mengukur keberadaan rekaman pada indeks, bukan relevansi klinis atau kemampuan query menemukan artikel.

Catatan reviewer:
- **CLIN-15:** bedakan natrium dengan gram garam dan pembatasan cairan. Target <2300 mg sodium/hari bukan target khusus HF yang terbukti. Periksa erratum SODIUM-HF PMID 36216004 dan overlap trial dalam review/meta-analysis.
- **CLIN-16:** pisahkan screening/swallow therapy, ONS pada pasien yang aman menelan, serta NG/enteral feeding. Periksa publication-type indexing RCT Yan et al. dan ukuran efek sangat besar pada meta-analysis 2025.
- **CLIN-17:** pisahkan oral refeeding, tube EN dan PN serta catat severity AP. Meta-analisis 2022/2024/2026 dapat berbagi RCT; buat trial-overlap matrix.

**Status:** longlist untuk adjudikasi, bukan positive references final. Tidak ada kandidat otomatis ditambahkan ke active reference set atau denominator retrieval.


## Batch kandidat independen CLIN-18 sampai CLIN-20

File `reference-set-candidates-clin-18-20-2026-12-10.json` berisi 15 kandidat; baca [ringkasan reviewer](reference-candidate-review-clin18-20-2026-12-10.md) dan isi [CSV adjudikasi 56 kolom](reference-candidate-adjudication-clin18-20-2026-12-10.csv). Semua keputusan masih `pending`, status provider `not_assessed`, dan batch tidak mengubah active reference set v1.0.2.

Audit provider akan dijalankan oleh workflow `Proposed reference candidate provider presence audit CLIN-18 to CLIN-20` setelah merge. Keberadaan index tidak membuktikan relevansi klinis atau retrieval success.

Catatan reviewer:
- **CLIN-18:** bedakan sepsis dari mixed shock; EN versus PN dari dosis kalori/protein; stable from unstable shock. NUTRIREA-2 dan NUTRIREA-3 menjawab pertanyaan berbeda. Meta-analisis 2024/2026 dapat berbagi RCT primer, jadi buat overlap map.
- **CLIN-19:** bedakan stable COPD dengan exacerbation, malnutrition dengan sarcopenia, COPD-only versus mixed pulmonary rehabilitation cohorts, dan formula ONS versus individualized counselling/adherence. Meta-analisis supplement dapat overlap RCT primer.
- **CLIN-20:** pisahkan sleeve, RYGB, OAGB, band dan BPD/DS; preoperative repletion versus lifelong postoperative monitoring; perhatikan baseline, adherence, inflammation dan missing biochemical data.

**Status:** 15 longlist candidates untuk adjudication, bukan positive references final.


## Archived provider presence audits

Provider-index checks for two candidate batches are now recorded as dated reports, separate from reviewer adjudication:
- [NUTR-12 to NUTR-14 provider audit](reports/reference-candidate-presence-nutr-12-14-2026-12-10.md): OpenAlex 15/15; PubMed 14 present + 1 uncertain; Europe PMC 13 present + 2 uncertain; DOAJ 3 present + 11 absent + 1 uncertain. The uncertainties include PubMed incomplete WHO metadata and two Europe PMC timeouts; the WHO has no DOI, so DOAJ remains uncertain.
- [CLIN-15 to CLIN-17 provider audit](reports/reference-candidate-presence-clin-15-17-2026-12-10.md): OpenAlex, PubMed and Europe PMC 15/15; DOAJ 1 present + 14 absent.

`Absent` means not indexed in that provider, not absence from scholarly literature. These audits do not make clinical relevance, risk-of-bias or inclusion decisions. The candidate JSON/CSV preserve nomination-time `not_assessed` fields; the report is the later dated provider snapshot.

## Status reference set terbaru

Reference set versi 1.0.2 berisi 20 artikel acuan sementara untuk NUTR-01 sampai NUTR-05. Artikel diperoleh dari rekaman PubMed independen, bukan dari ranking ResearchMate. Snapshot re-audit awal (10 Desember 2026) mencatat seluruh 20 rekaman present di PubMed/OpenAlex/Europe PMC, serta 4 present dan 16 absent pada indeks artikel DOAJ; satu item adalah boundary probe dan bukan referensi positif.

Re-audit berikutnya setelah audit diperluas ke empat provider [workflow #48455604767](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48455604767) menghasilkan OpenAlex 20 present, PubMed 20 present, Europe PMC 16 present + 4 uncertain (empat timeout pada request exact PMID), dan DOAJ 4 present + 16 absent. Tidak ada status EPMC yang menjadi absent. Empat timeout adalah kegagalan lookup saat audit ini, bukan bukti rekaman tidak terindeks; status kehadiran yang sudah didukung bukti audit sebelumnya tidak diubah otomatis. Semua artikel tetap menunggu adjudikasi reviewer sebelum reference set dibekukan.



### Cakupan mode benchmark dan deduplikasi

Runner retrieval menguji setiap provider secara terpisah dan juga membentuk benchmark terpisah untuk halaman gabungan Semua sumber. Baris provider-specific mengukur 20 artikel unik pertama dari satu sumber. Baris gabungan memakai jendela kandidat yang membentuk halaman pertama yang terlihat di frontend: OpenAlex, PubMed, dan Europe PMC mengikuti cursor bila diperlukan untuk mengisi hingga 20 artikel unik bertahun valid atau sampai sumber habis; DOAJ relevance memakai 20 kandidat dan DOAJ year-desc memakai jendela awal hingga 100 kandidat yang diurutkan lokal. Kandidat kemudian dideduplikasi lintas provider dan dipilih 20 artikel gabungan. Untuk relevance pada schema 1.9.0, skor hybrid menggabungkan kecocokan leksikal 70% dan normalized RRF 30%; bobot ini masih eksperimental. Hasil provider-specific dan All-source dilaporkan terpisah; angka provider-specific bukan pengganti hasil gabungan.

Untuk menyamakan jendela hasil single-provider dengan aplikasi, runner menggunakan identity keys DOI, PMID, PMCID, dan OpenAlex Work ID, lalu fallback judul+tahun+penulis pertama atau judul+tahun+jurnal ketika penulis tidak tersedia. Bila identifier kuat yang sama-sama tersedia saling bertentangan, rekaman tidak digabung otomatis. Artifact menyimpan DOI, PMID, PMCID, OpenAlex ID, judul, tahun, penulis, jurnal, dan tautan rekaman untuk pemeriksaan reviewer.

Untuk mode relevance single-provider, kandidat diurutkan memakai `0.70 × lexical_score + 0.30 × normalized_rrf_score`. Lexical score memeriksa judul (bobot 1.00), keyword (0.90), dan abstrak (0.72) bila tersedia. RRF mentah untuk satu provider adalah `1 / (60 + source_rank)`, lalu dinormalisasi terhadap nilai maksimum kandidat yang sama. Skor hanya mengurutkan kandidat dan tidak menyaringnya. Karena setiap provider memasok halaman awal yang sama, perubahan ranking tidak dapat meningkatkan recall@20 pada jendela kandidat yang sama; dampaknya harus dinilai dengan metrik posisi seperti recall@5, recall@10, dan MRR@20.

### Benchmark gabungan Semua sumber

Run retrieval pilot membentuk 20 baris benchmark gabungan (lima kasus × broad/focused × dua sort) dari jendela kandidat provider yang membentuk halaman pertama aplikasi. Untuk OpenAlex, PubMed, dan Europe PMC, runner mengikuti cursor bila diperlukan untuk mengisi hingga 20 rekaman unik yang valid atau sampai sumber habis. Untuk DOAJ year-desc, runner memakai jendela awal hingga 100 kandidat yang memang digunakan frontend lalu mengurutkannya secara lokal. Peringkat mentah provider dipertahankan sebelum filter tahun dan deduplikasi agar skor RRF dapat direkonstruksi.

Untuk mode relevance, kandidat digabung lintas sumber menggunakan identitas kuat DOI, PMID, PMCID, dan OpenAlex Work ID; fallback memerlukan judul+tahun+penulis pertama atau judul+tahun+jurnal. Konflik identifier kuat dan kunci ambigu mencegah penggabungan. RRF mentah artikel adalah `sum(1 / (60 + rank_provider))`, lalu dinormalisasi terhadap nilai maksimum dalam kumpulan kandidat. Skor akhir adalah `0.70 × lexical_score + 0.30 × normalized_rrf_score`. Pada schema 1.9.0, setiap kandidat menyimpan input leksikal yang dipakai (judul, varian judul, abstrak, dan keyword) beserta lexical score, RRF mentah, RRF ternormalisasi, bobot, dan hybrid score. Dengan input dan rumus yang sama, skor dapat dihitung ulang dari artifact tanpa bergantung pada metadata sumber yang mungkin berubah. Jika hybrid score sama, RRF mentah lalu judul ternormalisasi digunakan sebagai tie-breaker sesuai comparator frontend.

Untuk mode year-desc, kandidat unik dari sumber-sumber digabung lalu diurutkan menurut tahun publikasi terbaru. Pada tahun yang sama, runner mempertahankan urutan deterministik provider OpenAlex, PubMed, Europe PMC, lalu DOAJ; urutan tie pada sesi browser dapat berbeda karena respons sumber tiba secara paralel.

Skor combined menggunakan jendela kandidat halaman pertama yang terlihat di aplikasi: hasil provider setelah cursor follow-up hanya bila dibutuhkan untuk melengkapi hingga 20 artikel unik OpenAlex, PubMed, atau Europe PMC; 20 kandidat DOAJ untuk relevance; serta hingga 100 kandidat DOAJ untuk year-desc. Ini berbeda dari sekadar respons HTTP pertama dan sengaja mengikuti perilaku frontend.

Untuk relevance, baris dapat dinilai bila deduplikasi dari jendela kandidat yang telah mengisi halaman provider menghasilkan sekurang-kurangnya 20 artikel unik. Jika jumlah unik masih kurang dari 20 sementara provider menyatakan masih ada hasil, baris ditandai `incomplete`. Untuk year-desc, OpenAlex, PubMed, dan Europe PMC harus menyediakan 20 rekaman unik bertahun valid atau kehabisan hasil; bila masih memiliki halaman lanjutan tetapi belum mencapai 20, baris tetap `incomplete`. Kegagalan pagination atau batas halaman runner juga membuat hasil `incomplete`. DOAJ year-desc mengikuti batas frontend sebesar 100 kandidat awal dan selalu melaporkan bila hasil di luar jendela itu tidak ikut dipertimbangkan. Baris error/incomplete tidak diberi skor.

Pilot #11 dengan schema 1.3.0 dipertahankan sebagai histori. Pemeriksaan artefak menemukan halaman kedua PubMed masuk pada 4 baris year-desc dan halaman kedua DOAJ masuk pada 3 baris relevance. Karena itu, **angka combined pilot #11 tidak digunakan sebagai baseline**. Baris provider-specific pilot #11 tetap menjadi hasil terpisah dan tidak terpengaruh oleh koreksi ini.

Benchmark combined ini meniru pembentukan halaman pertama yang terlihat oleh pengguna, termasuk pagination pengisian kandidat yang dilakukan frontend; bukan exhaustive search dan tidak menilai relevansi kandidat.

## Ruang lingkup

Hasil validasi hanya berlaku untuk benchmark, tanggal, build, konfigurasi, dan sumber yang benar-benar diuji. Hasil tidak membuktikan recall absolut, kelengkapan seluruh literatur, mutu metodologi artikel, atau validitas kesimpulan klinis.


## Snapshot historis audit keterindeksan provider (9 Desember 2026)

Workflow audit provider awal: [run #1](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48218577527). Hasil ini berlaku untuk reference-set versi 1.0.0 dan dipertahankan sebagai catatan historis.

| Provider | Present (20 total) | Absent | Uncertain | Positive references eligible saat itu |
|---|---:|---:|---:|---:|
| OpenAlex | 20 | 0 | 0 | 19 |
| Europe PMC | 19 | 0 | 1 | 18 |
| DOAJ | 4 | 15 | 1 | 3 |

Pada snapshot tersebut, Europe PMC NUTR-03-R02 mengalami gangguan request. DOAJ NUTR-02-R02 berstatus uncertain karena DOI belum tercatat pada reference-set versi 1.0.0. Keduanya bukan hasil absent.

## Audit ulang keterindeksan provider (10 Desember 2026)

Workflow [run #3](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48434174669) selesai pada reference-set versi 1.0.1. DOI NUTR-02-R02 sudah dikoreksi sebelum audit ulang.

| Provider | Present (20 total) | Absent | Uncertain | Positive references eligible |
|---|---:|---:|---:|---:|
| OpenAlex | 20 | 0 | 0 | 19 |
| Europe PMC | 20 | 0 | 0 | 19 |
| DOAJ | 4 | 16 | 0 | 3 |

Europe PMC NUTR-03-R02 kini terkonfirmasi present melalui PMID 39163033 dengan judul dan DOI yang sesuai. DOAJ NUTR-02-R02 kini absent dari indeks artikel DOAJ melalui exact DOI lookup; ini tidak berarti artikel tidak tersedia di PubMed, OpenAlex, Europe PMC, atau literatur ilmiah lain. Boundary probe NUTR-03-R05 tetap present di semua provider dan dikeluarkan dari denominator positif.

PubMed tetap memiliki 20 record langsung untuk seluruh reference set; seluruh 19 artikel positif eligible untuk retrieval test PubMed. Denominator kerja terbaru adalah OpenAlex 19, PubMed 19, Europe PMC 19, dan DOAJ 3. DOAJ masih terlalu kecil untuk klaim performa tersendiri.

Rincian per artikel dan bukti lookup: [provider-presence-audit-2026-12-10.json](provider-presence-audit-2026-12-10.json). Snapshot 9 Desember tetap tersedia sebagai arsip historis, bukan baseline terkini.

## Pilot known-item retrieval halaman pertama

Workflow `Known-item first-page retrieval pilot` menguji lima topik pertama yang sudah memiliki artikel acuan. Setiap topik dijalankan dengan `broad_query` dan `focused_query`, secara terpisah pada OpenAlex, PubMed, Europe PMC, dan DOAJ, untuk dua mode pengurutan: `year-desc` dan `relevance`. Ini menghasilkan hingga 80 permintaan provider (5 topik × 2 query × 4 provider × 2 mode pengurutan).

Workflow meniru konfigurasi halaman pertama frontend pada dua mode pengurutan:
- Tahun publikasi 2010 sampai tahun berjalan UTC; urutan terbaru lebih dahulu.
- Mengambil hingga 20 kandidat unik yang lolos aturan tahun untuk OpenAlex, PubMed, dan Europe PMC; jika rekaman dengan tahun tampilan di atas tahun berjalan tersaring, cursor berikutnya diambil untuk mengisi halaman pertama.
- DOAJ untuk `year-desc` mengambil sampai 100 kandidat relevansi, memfilter tahun, menghapus duplikat berbasis identifier, mengurutkan tahun secara lokal, lalu memilih 20 pertama. Untuk `relevance`, DOAJ mengambil 20 per halaman dengan ranking provider sebagai sinyal awal; aplikasi menilai ulang kandidat yang berhasil dimuat menggunakan kecocokan query dan RRF.

Untuk membuat filter tahun DOAJ dapat diaudit, hasil runner memisahkan kandidat yang lolos rentang 2010–tahun berjalan dari tiga kelompok yang dikeluarkan: tahun sebelum 2010, tahun setelah tahun berjalan, dan tahun kosong/tidak dapat diparsing. Counter ini dijumlahkan atas seluruh kandidat yang diterima selama request, sebelum deduplikasi. Untuk DOAJ berlaku pemeriksaan konsistensi: `candidate_count_received = candidate_count_after_year_filter + below_min_year_records_filtered + future_year_records_filtered + missing_or_unparseable_year_records_filtered`. Counter di luar rentang tidak boleh dianggap sebagai miss retrieval.
- OpenAlex dan PubMed dipanggil melalui Worker aktif ResearchMate; Europe PMC dan DOAJ dipanggil langsung ke API provider. Pada mode relevance, Worker menerima `sort=relevance`, sedangkan Europe PMC dan DOAJ mempertahankan urutan provider sebagai sinyal peringkat awal. Browser kemudian menghitung ulang urutan kandidat dengan skor hybrid yang sama dengan benchmark; urutan upstream tidak dianggap sebagai penilaian relevansi final.

Artikel acuan dihitung ditemukan bila DOI atau PMID cocok secara persis dan tidak ada identifier kuat yang saling bertentangan. Runner memeriksa semua nilai DOI, PMID, PMCID, dan OpenAlex ID yang tersedia di satu rekaman; satu nilai pertama yang cocok tidak cukup bila rekaman yang sama memuat beberapa identifier berbeda pada bidang yang sama. Bila salah satu identifier yang diharapkan cocok dengan salah satu nilai pada bidang yang konflik, referensi tersebut ditandai `unresolved`, bukan hit positif dan bukan retrieval miss. Kecocokan bersih dari rekaman lain tetap dapat mengonfirmasi referensi tersebut. Konflik pada rekaman yang tidak mengandung identifier referensi yang diuji tidak membuat referensi itu unresolved.

Runner meniru filter frontend yang membuang rekaman dengan tahun tampilan lebih baru dari tahun UTC berjalan; untuk OpenAlex, PubMed, dan Europe PMC runner mengikuti cursor berikutnya sampai 20 artikel unik terkumpul atau provider kehabisan hasil. Kecocokan judul/tahun saja tidak dihitung otomatis. Denominator awal setiap provider hanya mencakup `positive_reference` yang telah berstatus `present` di provider tersebut. Artikel berstatus `absent`, `uncertain`, `not_assessed`, dan `boundary_probe` tidak dihitung sebagai miss positif. Bila identitas kandidat ambigu, referensi dilaporkan terpisah sebagai `unresolved_positive_reference_ids` dan dikeluarkan dari denominator yang dapat dinilai; unresolved bukan hit dan bukan miss. Retrieval rate dihitung dari `retrieved / assessable`, dengan `assessable = eligible - unresolved`. Jika request gagal atau pagination mencapai batas runner sebelum jendela hasil dapat dinilai, retrieval rate tetap `not scored` (`error` atau `incomplete`), bukan nol persen atau semua artikel dianggap hilang.

Runner menggunakan schema laporan `1.9.0`. Setiap kandidat relevance menyimpan input lexical yang benar-benar dinilai (judul, varian judul, abstrak, dan keyword), komponen skor, bobot, serta hybrid score agar perhitungan dapat direkonstruksi secara offline. Laporan memisahkan jumlah referensi eligible, assessable, retrieved, unresolved, dan not retrieved. Pengambilan kandidat berjalan dalam empat provider lane paralel; setiap provider hanya menerima satu request aktif pada satu waktu dan tetap mengikuti jeda khusus provider. Urutan laporan dipertahankan deterministik. Provider-specific dan All-source menggunakan scorer yang sama dengan browser.

Laporan production baseline disimpan sebagai artifact selama 30 hari. Artifact PubMed Preview hanya diunggah bila preflight mengonfirmasi Worker tersedia dan pemeriksaan 20/20 baris completed lulus; bila hostname Preview tidak diprovisioning, benchmark dicatat sebagai skipped dan tidak menghasilkan artifact yang dapat disalahartikan sebagai hasil valid. JSON menyimpan judul, tahun, DOI, PMID, dan tautan kandidat agar reviewer dapat memeriksa mengapa artikel acuan tidak muncul. File JSON lokal workflow adalah `validation/known-item-retrieval-results-latest.json`; hasil yang telah ditinjau dapat diarsipkan dengan tanggal run tersendiri.

**Interpretasi:** uji ini mengukur apakah artikel acuan yang sudah diketahui muncul pada halaman pertama untuk query tertentu setelah ranking hybrid. Ini bukan exhaustive search, bukan recall absolut seluruh literatur, bukan precision berbasis label relevansi manusia, bukan appraisal metodologi, dan bukan validasi kesimpulan klinis. Hasil per topik memiliki sampel kecil; jangan merangkum sebagai satu skor kualitas global. DOAJ saat ini hanya memiliki tiga artikel positif yang eligible, sehingga angka retrieval DOAJ hanya deskriptif dan tidak layak dijadikan klaim performa.


## Hasil perbandingan retrieval: terbaru vs relevance (9 Desember 2026)

Workflow [run #4](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48224705928) selesai dengan 80/80 kombinasi query-provider-sort berhasil, tanpa error dan tanpa pagination yang belum selesai. Laporan lengkap dengan 20 kandidat pertama per query ada pada artifact workflow, sedangkan ringkasan permanen disimpan di `provider-retrieval-sort-comparison-2026-12-09.json`.

| Provider | Eligible positive refs | Year-desc broad | Year-desc focused | Relevance broad | Relevance focused |
|---|---:|---:|---:|---:|---:|
| OpenAlex | 19 | 0/19 | 0/19 | 1/19 | 2/19 |
| PubMed | 19 | 0/19 | 1/19 | 4/19 | 2/19 |
| Europe PMC | 18 | 0/18 | 1/18 | 0/18 | 1/18 |
| DOAJ | 3 | 0/3 | 0/3 | 0/3 | 0/3 |

**Temuan utama:** pengurutan relevance meningkatkan known-item retrieval halaman pertama pada OpenAlex dan PubMed dibanding urutan terbaru dalam pengujian kecil ini. Europe PMC tidak berubah; DOAJ tidak menemukan artikel acuan positif pada halaman pertama, tetapi denominator DOAJ hanya tiga artikel sehingga tidak boleh menjadi klaim performa.

Pada PubMed relevance, boundary probe NUTR-03-R05 muncul pada peringkat 15 (broad) dan 20 (focused). Ini bukan artikel positif untuk anemia defisiensi besi karena topiknya suplementasi pada wanita hamil dengan status besi normal; karena itu dikeluarkan dari skor positif. Kemunculan boundary probe adalah informasi berguna untuk reviewer, bukan hit positif.

Seluruh angka ini hanya menunjukkan keberadaan artikel acuan di 20 hasil pertama dari query yang diuji. Tidak ditemukannya artikel pada halaman pertama tidak membuktikan artikel tidak ada di provider atau tidak akan ditemukan pada halaman berikutnya. Query, lima topik, dan reference set masih memerlukan adjudikasi manusia sebelum perbandingan lebih luas.


## Pemetaan konsep klinis dan MeSH

Query engine sekarang memiliki pemetaan istilah klinis tambahan untuk mendukung topik nutrisi dan perawatan klinis. Untuk PubMed, istilah yang dikenali dapat diperluas menjadi MeSH resmi dan sinonim Title/Abstract; provider lain menerima ekspansi frasa sesuai sintaksnya masing-masing. Pemetaan ini bukan thesaurus lengkap atau pengganti review strategi pencarian oleh peneliti.

Pemetaan tambahan yang dipakai pada benchmark awal meliputi:
- Kehamilan: `Pregnancy`
- Anemia defisiensi besi dan defisiensi besi: `Anemia, Iron-Deficiency`, `Iron Deficiencies`
- Kalsium diet/suplementasi: `Calcium, Dietary`
- Terapi nutrisi: `Nutrition Therapy`
- Malnutrisi dan pasien rawat inap: `Malnutrition`, `Inpatients`
- Penyakit kritis, layanan perawatan kritis, dan unit ICU: `Critical Illness`, `Critical Care`, `Intensive Care Units`
- Protein diet, dukungan nutrisi, dan nutrisi enteral: `Dietary Proteins`, `Nutritional Support`, `Enteral Nutrition`

Semua istilah descriptor di atas diverifikasi terhadap MeSH Browser NLM 2026. Lihat [MeSH Browser](https://meshb.nlm.nih.gov/) untuk definisi dan entry terms. Kata sinonim yang dipetakan ke descriptor yang sama pada ekspresi OR identik akan dideduplikasi agar query tidak mengulang klausa yang sama.

**Batasan:** pemetaan konsep hanya aktif bila alias istilah dikenali. Istilah baru yang tidak dipetakan tetap diproses sebagai teks pencarian generik. Pengguna tetap perlu menilai sensitivitas/spesifisitas strategi, menambah sinonim domain yang relevan, memilih batasan, dan melakukan screening artikel secara manual.


Referensi descriptor utama di MeSH Browser NLM 2026:
- [Pregnancy](https://meshb.nlm.nih.gov/record/ui?ui=D011247)
- [Anemia, Iron-Deficiency](https://meshb.nlm.nih.gov/record/ui?name=Anemia%2C+Iron-Deficiency) dan [Iron Deficiencies](https://meshb.nlm.nih.gov/record/ui?name=Iron+Deficiencies)
- [Calcium, Dietary](https://meshb.nlm.nih.gov/record/ui?ui=D002136)
- [Nutrition Therapy](https://meshb.nlm.nih.gov/record/ui?ui=D044623)
- [Malnutrition](https://meshb.nlm.nih.gov/record/ui?ui=D044342) dan [Inpatients](https://meshb.nlm.nih.gov/record/ui?name=Inpatients)
- [Critical Illness](https://meshb.nlm.nih.gov/record/ui?ui=D016638), [Critical Care](https://meshb.nlm.nih.gov/record/ui?ui=D003422), dan [Intensive Care Units](https://meshb.nlm.nih.gov/record/ui?name=Intensive+Care+Units)
- [Dietary Proteins](https://meshb.nlm.nih.gov/record/ui?dcmsLinks=true&ui=D004044)
- [Nutritional Support](https://meshb.nlm.nih.gov/record/ui?ui=D018529) dan [Enteral Nutrition](https://meshb.nlm.nih.gov/record/ui?dcmsLinks=true&ui=D004750)

Descriptor dipilih berdasarkan definisi dan entry terms yang ditampilkan NLM. `Critical Illness` menunjuk kondisi pasien, `Critical Care` menunjuk pelayanan, sedangkan `Intensive Care Units` menunjuk unit fasilitas; ketiganya tidak dipertukarkan. Istilah `protein dosing` dipertahankan sebagai free text dan tidak dipetakan ke `Dietary Proteins`. Beberapa istilah seperti protein delivery atau hospitalized adults masih dipertahankan sebagai teks bebas bila tidak identik dengan entry term terkontrol; penambahan MeSH tidak boleh menghapus istilah yang digunakan peneliti.

## Laporan hasil pilot retrieval (10 Desember 2026)

Arsip pilot yang perlu dibaca berurutan:
- [Laporan pilot #12 — schema 1.4.0](reports/known-item-retrieval-pilot-2026-12-10.md).
- [Laporan pilot #13 — schema 1.4.0](reports/known-item-retrieval-pilot-run13-2026-12-10.md).
- [Laporan pilot #14 — schema 1.5.0](reports/known-item-retrieval-pilot-run14-2026-12-10.md).

Run #14 adalah run pertama setelah PR #40 menambahkan deteksi konflik identifier di dalam satu rekaman dan pemisahan `unresolved` dari retrieval miss. Run #14 menguji 80 baris provider-specific (semuanya completed) dan 20 baris All-source (16 completed, empat year-desc incomplete). Tidak ada provider request/pagination error dan tidak ada unresolved identity pada reference set yang diuji. Pemeriksaan independen meliputi partisi eligible/assessable/retrieved/unresolved/not-retrieved, persamaan deduplikasi, skor dan urutan RRF, tahun publikasi, serta jendela peringkat sumber.

Pada run #14, All-source relevance broad dan focused masing-masing menemukan 3/19 positive references. Empat baris year-desc tetap incomplete karena PubMed memiliki kurang dari 20 kandidat tahun unik pada respons awal dan masih melaporkan hasil lanjutan; baris ini tidak diberi skor. Denominator All-source adalah union referensi positif yang berstatus present pada setidaknya satu provider, bukan intersection antar-keempat provider. Angka combined pilot #11 schema 1.3.0 tetap disupersesi dan tidak digunakan sebagai baseline.

Run #13 merupakan snapshot sebelum perbaikan penghitung kandidat tahun fallback PR #37. Run #14 menguji kode setelah PR #39 dan PR #40; laporan setiap run menjelaskan commit yang diuji. Penanda frontend terbaru kemudian diperbarui ke `2026.12.10-r15` melalui PR #42.


## Pilot hybrid ranking — 11 Desember 2026

[Laporan pilot #26 — hybrid relevance, schema 1.6.0](reports/known-item-retrieval-pilot-run26-2026-12-11.md) menguji query-aware hybrid ranking awal pada commit `7d30d463130e32c7785245a5f3946e4ecf6a9960`. Workflow berhasil mengunggah artefak, tetapi report berstatus PARTIAL karena Europe PMC HTTP 503 pada tiga dari lima topik broad dan empat dari lima topik focused. Oleh karena itu tidak ada skor agregat All-source untuk kedua query type.

Dua kasus broad yang lengkap menemukan 1/5 referensi pada NUTR-01 dan 0/3 pada NUTR-02. Provider-specific: OpenAlex 1/19 broad dan 1/19 focused; PubMed 4/19 broad dan 2/19 focused; DOAJ 0/3 untuk keduanya (sampel terlalu kecil); Europe PMC tidak diberi skor karena error. Angka per kasus adalah observasi parsial dan bukan pengganti skor lima topik.

Run #26 terjadi sebelum penambahan extractor abstrak/kata kunci bersama dan sebelum perubahan runner paralel provider lane pada PR #61. Worker produksi yang dipakai juga belum memuat field OpenAlex baru dari branch. Karena itu laporan ini adalah arsip historis untuk hybrid ranking awal, bukan validasi metadata pipeline yang sekarang sedang diuji. Jangan menganggap hasil workflow success sebagai provider coverage success.

## Audit provider kandidat CLIN-18 sampai CLIN-20

Hasil audit exact-identifier untuk batch CLIN-18–CLIN-20 diarsipkan pada [laporan provider presence CLIN-18 sampai CLIN-20](reports/reference-candidate-presence-clin-18-20-2026-12-10.md). Seluruh 15 kandidat ditemukan di OpenAlex, PubMed, dan Europe PMC; 3 ditemukan di indeks artikel DOAJ dan 12 tidak ditemukan di DOAJ. Tidak ada status `uncertain` pada snapshot tersebut. `Absent` hanya berarti tidak ditemukan di indeks DOAJ melalui exact-DOI lookup, bukan tidak ada di literatur ilmiah.

Audit ini hanya memeriksa keberadaan rekaman provider, bukan relevansi klinis, kualitas bukti, atau keputusan inklusi. Semua keputusan Reviewer 1, Reviewer 2, dan final adjudication tetap `pending`; tidak ada kandidat yang masuk ke active reference set atau retrieval denominator.


## Ringkasan audit provider seluruh kandidat ekspansi

Gunakan [ringkasan lima batch audit provider](reports/reference-candidate-provider-audit-summary-2026-12-10.md) sebagai indeks hasil audit 75 kandidat. Snapshot ini mencakup 300 pemeriksaan pada OpenAlex, PubMed, Europe PMC, dan DOAJ. Hasil provider presence adalah pemeriksaan indeks bibliografi, bukan penilaian relevansi atau mutu bukti. Status `uncertain` tetap terpisah dari `absent`.

## Lembar adjudikasi gabungan

File [CSV adjudikasi gabungan 75 kandidat](reference-candidate-adjudication-all-2026-12-10.csv) menggabungkan lima CSV batch dalam satu lembar kerja dengan 56 kolom. Setiap kandidat muncul satu kali dan tiga kolom keputusan (`reviewer1_decision`, `reviewer2_decision`, `final_decision`) tetap `pending`. Reviewer harus mengisi penilaian secara independen; jangan mengubah status keputusan reviewer lain. CSV per batch tetap dipertahankan untuk jejak audit dan pemeriksaan per topik.

Catatan: kolom provider pada CSV gabungan mempertahankan data yang ada di lembar batch saat nominasi. Snapshot audit provider yang lebih baru dibaca dari laporan audit bertanggal, bukan dengan mengubah keputusan adjudikasi atau file active reference set.


## Pemisahan regression test dan live-provider smoke

Workflow **ResearchMate audit regression tests** menjalankan tes lokal yang deterministik pada setiap pull request. Live-provider query smoke dipisahkan ke workflow `live-provider-query-smoke.yml`, yang terpicu saat `research-query-engine.mjs` atau `retrieval-query.mjs` berubah; workflow tersebut juga dapat dijalankan manual. Tes DOAJ smoke menggunakan `buildDOAJArticleQuery()` yang sama dengan frontend dan known-item runner. Perubahan `worker.js` memerlukan pengujian Worker tersendiri, bukan smoke query langsung ke upstream. Pemisahan ini membuat kegagalan upstream seperti Europe PMC HTTP 503 terlihat pada pemeriksaan provider tersendiri, bukan sebagai kegagalan unit regression yang tidak berkaitan. Smoke tetap wajib diperiksa ketika perubahan query/provider masuk, tetapi outage sementara harus dilaporkan sebagai status provider.

## Menggabungkan hasil reviewer secara aman

Setelah **kedua reviewer selesai secara independen**, gunakan `validation/merge-reviewer-packets.mjs` untuk membuat salinan gabungan baru. Contoh dari root repository:

```bash
node validation/merge-reviewer-packets.mjs \
  --master validation/reference-candidate-adjudication-all-2026-12-10.csv \
  --reviewer1 /path/hasil-reviewer-1.csv \
  --reviewer2 /path/hasil-reviewer-2.csv \
  --out /path/hasil-gabungan-adjudikasi.csv
```

Tool ini memvalidasi ID unik dan kesamaan set kandidat, menjaga packet tetap blinded, memeriksa agar metadata bersama tidak berubah diam-diam, dan menolak keputusan yang masih `pending` atau di luar vocabulary yang disepakati. Catatan wajib diisi untuk keputusan `exclude` atau `uncertain`. File output harus merupakan path baru; tool tidak menimpa file yang sudah ada dan tidak mengubah file input.

Hasil gabungan hanya mengisi kolom penilaian Reviewer 1 dan Reviewer 2. Kolom `adjudicator`, `final_decision`, `final_reason`, dan `review_complete_at` sengaja tetap kosong/`pending`. Bila keputusan berbeda, tool melaporkan ID yang perlu adjudikasi; ia tidak memilih keputusan final. Simpan file asli yang dikembalikan reviewer secara terpisah sebagai arsip immutable. Jangan mengunggah salinan yang memuat catatan reviewer ke repository publik bila catatan tersebut bersifat rahasia.

Paket kosong saat ini masih berstatus `pending`; menjalankan tool dengan paket kosong memang akan ditolak. Tool ini adalah tahap setelah penilaian independen, bukan cara menghasilkan keputusan reviewer secara otomatis.

## Paket reviewer independen

Untuk mencegah Reviewer 2 melihat keputusan Reviewer 1 sebelum penilaian selesai, gunakan dua file terpisah dalam [paket adjudikasi independen](reviewer-packets/README.md). Paket Reviewer 1 tidak memuat kolom Reviewer 2 atau keputusan final; paket Reviewer 2 tidak memuat kolom Reviewer 1 atau keputusan final. Berikan masing-masing file hanya kepada reviewer yang ditugaskan. Setelah kedua penilaian selesai, baru rekonsiliasikan hasil ke CSV adjudikasi gabungan.
