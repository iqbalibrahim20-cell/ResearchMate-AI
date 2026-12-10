# Laporan pilot known-item retrieval halaman pertama — run #14

Tanggal laporan: 10 Desember 2026  
Workflow: [Known-item first-page retrieval pilot — run #14](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48451880135)  
Status workflow: `success`  
Artifact: `known-item-first-page-retrieval-pilot` · ID `16356773034`  
Schema laporan: `1.5.0`  
Waktu pembuatan JSON: `2026-12-10T01:57:34.480Z`  
Commit yang diuji: `9c9bf8473aec22add2172126ca6d7c4a7314da13` (setelah PR #40)  
Reference set: `RESEARCHMATE-KNOWN-ITEM-REFERENCE-V1`, versi `1.0.2`  
Benchmark query: `RESEARCHMATE-CLINICAL-SEARCH-V1`, versi `1.0.0`

## 1. Ringkasan eksekutif

Pilot #14 adalah pengulangan pertama setelah perubahan matcher known-item dan aturan pelaporan unresolved identity pada PR #40. Tujuan utamanya adalah memastikan schema 1.5.0 menghitung hit, miss, dan identitas yang belum dapat dipastikan secara terpisah.

Hasil:
- 80/80 baris provider-specific berstatus `completed`.
- 20/20 baris All-source: 16 `completed`, empat `incomplete`.
- Query/provider error: 0/80.
- Pagination error provider-specific: 0.
- Unresolved identity: 0 pada provider-specific dan All-source untuk reference set yang diuji.
- Seluruh 10 baris All-source relevance dapat dinilai.
- Empat baris year-desc tetap tidak diberi skor karena PubMed memiliki kurang dari 20 kandidat tahun unik pada respons awal dan melaporkan masih ada hasil.
- Perhitungan dan urutan RRF, urutan tahun, serta aritmetika deduplikasi cocok dengan pemeriksaan independen.

Run ini mengukur known-item retrieval pada jendela hasil pertama sesuai query dan sort yang diuji. Hasil tidak boleh dibaca sebagai precision, recall absolut, atau kualitas seluruh hasil.

## 2. Reference set dan denominator

Reference set versi 1.0.2 berisi 20 item: 19 `positive_reference` dan satu `boundary_probe`.

| Provider | Positive reference eligible |
|---|---:|
| OpenAlex | 19 |
| PubMed | 19 |
| Europe PMC | 19 |
| DOAJ | 3 |
| All-source (union) | 19 |

Denominator All-source adalah gabungan positive references yang berstatus `present` pada setidaknya satu provider. Ini bukan intersection, dan tidak berarti semua 19 artikel harus tersedia pada keempat provider.

Status absent di DOAJ hanya berarti rekaman tidak ditemukan pada indeks artikel DOAJ. Itu bukan bukti artikel tidak ada di literatur atau indeks provider lain. Reference set masih berstatus provisional dan memerlukan adjudikasi manusia.

## 3. Hasil provider-specific

Setiap provider dinilai tersendiri berdasarkan 20 hasil unik pertama. Runner dapat mengambil halaman lanjutan untuk melengkapi jendela provider-specific. Karena itu, hasil ini berbeda dari benchmark All-source yang hanya memakai respons awal tiap provider.

| Provider | Year-desc broad | Year-desc focused | Relevance broad | Relevance focused |
|---|---:|---:|---:|---:|
| OpenAlex (19 eligible) | 0/19 | 0/19 | 1/19 | 1/19 |
| PubMed (19 eligible) | 1/19 | 0/19 | 4/19 | 2/19 |
| Europe PMC (19 eligible) | 0/19 | 1/19 | 0/19 | 1/19 |
| DOAJ (3 eligible) | 0/3 | 0/3 | 0/3 | 0/3 |

Seluruh 80 baris provider-specific selesai tanpa request error atau pagination error. Tujuh baris memakai dua halaman:
- PubMed year-desc: NUTR-01 broad, NUTR-01 focused, NUTR-02 focused, NUTR-05 broad.
- DOAJ relevance: NUTR-02 focused, NUTR-03 broad, NUTR-04 focused.

Boundary probe NUTR-03-R05 muncul pada PubMed relevance broad. Item ini bukan positive reference dan tidak menambah skor positif.

## 4. Hasil gabungan All-source

All-source menggabungkan hanya `first_page_records` dari respons halaman pertama masing-masing provider. Halaman lanjutan yang digunakan runner untuk melengkapi provider-specific tidak boleh dicampurkan ke kumpulan ini.

| Mode | Query | Baris lengkap | Baris incomplete | Positive references ditemukan |
|---|---|---:|---:|---:|
| Relevance | Broad | 5/5 | 0 | 3/19 (15,79%) |
| Relevance | Focused | 5/5 | 0 | 3/19 (15,79%) |
| Year-desc | Broad | 3/5 | 2 | 0 pada tiga baris lengkap |
| Year-desc | Focused | 3/5 | 2 | 0 pada tiga baris lengkap |

Positive references yang ditemukan dalam 20 kandidat All-source relevance:
- Broad: NUTR-01-R01, NUTR-01-R02, NUTR-05-R03.
- Focused: NUTR-01-R01, NUTR-01-R02, NUTR-03-R03.

Empat baris year-desc yang belum dapat dinilai:

| Kasus | Query | Provider penyebab | Kandidat tahun valid unik pada respons awal | Has more |
|---|---|---|---:|---|
| NUTR-01 | Broad | PubMed | 19 | Ya |
| NUTR-01 | Focused | PubMed | 15 | Ya |
| NUTR-02 | Focused | PubMed | 19 | Ya |
| NUTR-05 | Broad | PubMed | 19 | Ya |

Status `incomplete` berlaku untuk benchmark initial-page yang sengaja membatasi kumpulan gabungan pada respons awal setiap provider. Ini bukan bukti artikel acuan tidak terindeks atau tidak akan muncul pada halaman berikutnya. Baris tersebut tidak diberi retrieval rate dan tidak menghitung artikel sebagai miss.

Untuk DOAJ year-desc, frontend dan runner memakai jendela kandidat awal maksimum 100 rekaman lalu memfilter tahun dan mengurutkan lokal. Batas jendela itu tetap merupakan keterbatasan.

## 5. Validasi schema 1.5.0: retrieved, not retrieved, unresolved

Schema 1.5.0 memisahkan:
- `eligible_positive_reference_count`: jumlah acuan positif yang memenuhi aturan keberadaan provider.
- `assessable_positive_reference_count`: jumlah yang dapat dinilai setelah mengeluarkan item unresolved.
- `retrieved_positive_reference_ids`: referensi yang ditemukan melalui pencocokan identifier kuat tanpa konflik yang belum terselesaikan.
- `unresolved_positive_reference_ids`: referensi yang identitas kandidatnya ambigu akibat konflik identifier.
- `not_retrieved_positive_reference_ids`: referensi assessable yang tidak ditemukan dalam jendela penilaian.

Untuk run #14, seluruh 80 baris provider-specific dan 20 baris All-source memiliki nol unresolved identity. Jadi denominator assessable sama dengan denominator eligible pada run ini. Hasil tersebut bukan bukti bahwa konflik identifier tidak mungkin terjadi; tes regresi PR #40 secara eksplisit menguji kasus identifier ganda yang bertentangan, representasi DOI yang ekuivalen, dan pemisahan unresolved dari retrieval miss.

Aturan skor: `retrieval_rate = retrieved / assessable`. Unresolved bukan hit dan bukan miss. Jika referensi yang sama juga ditemukan melalui rekaman lain yang bersih, hasil bersih itu dapat mengonfirmasi referensi tersebut. Konflik pada rekaman yang tidak memuat identifier acuan yang sedang diuji tidak boleh membuat acuan itu berstatus unresolved.

## 6. Audit konsistensi independen

Pemeriksaan ulang JSON schema 1.5.0 menemukan nol ketidaksesuaian pada pemeriksaan berikut:

1. Seluruh 20 baris gabungan memenuhi persamaan kandidat mentah dikurangi merge duplikasi sama dengan kandidat unik.
2. Merge duplikasi lintas-provider ditambah merge duplikasi dalam-provider sama dengan total merge duplikasi.
3. Total gabungan: 1.567 kandidat mentah, 1.345 kandidat unik, 222 merge duplikasi (220 lintas-provider dan dua dalam-provider).
4. Seluruh 10 baris relevance memiliki skor RRF sesuai perhitungan ulang `sum(1 / (60 + provider_rank))`; urutan kandidat menurun sesuai skor.
5. Enam baris year-desc yang lengkap tersusun dengan tahun publikasi menurun.
6. Empat baris year-desc incomplete memiliki retrieval count/rate dan daftar miss bernilai null, bukan dianggap nol hit.
7. Tidak ditemukan overlap antara ID retrieved, unresolved, dan not retrieved.
8. Semua rank provider berada dalam jendela yang benar: OpenAlex/PubMed/Europe PMC hingga 20; DOAJ relevance hingga 20; DOAJ year-desc hingga 100.
9. Tidak ada provider error, pagination error, atau konflik identitas pada hasil gabungan.
10. Boundary probe tidak masuk hit positif All-source.

Pemeriksaan ini memverifikasi konsistensi internal dan kesesuaian implementasi metrik, bukan validitas klinis atau kelengkapan indeks.

## 7. Perbandingan antar-run

| Run | Schema | Relevance broad | Relevance focused |
|---|---|---:|---:|
| #12 | 1.4.0 | 4/19 | 3/19 |
| #13 | 1.4.0 | 2/19 | 3/19 |
| #14 | 1.5.0 | 3/19 | 3/19 |

Hasil relevance broad berubah antar-run, sedangkan focused tetap 3/19 pada #12–#14. Perubahan pada jendela pertama ini menunjukkan ranking atau hasil respons provider dapat bervariasi antar-run. Tiga run belum cukup untuk mengidentifikasi penyebabnya, menyimpulkan stabilitas, atau menyatakan satu provider selalu unggul.

Angka combined dari pilot #11 schema 1.3.0 tetap disupersesi karena halaman lanjutan pernah tercampur ke kumpulan All-source. Laporan #12 dan #13 tetap menjadi arsip historis yang tidak ditimpa.

## 8. Perubahan kode yang menjadi konteks run

- PR #39 memperbaiki pengurutan ulang buffer year-sort setelah metadata tahun artikel diperkaya melalui merge lintas provider. [PR #39](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/pull/39); CI 132/132 dan 4/4 smoke tests lulus.
- PR #40 memperbaiki pencocokan known-item untuk konflik identifier di dalam satu rekaman dan memisahkan unresolved dari retrieval miss. [PR #40](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/pull/40); CI 136/136 dan 4/4 smoke tests lulus. Run #14 menguji commit setelah PR #40.
- PR #42 memperbarui penanda build frontend menjadi `2026.12.10-r15`; ini perubahan penanda versi, bukan perubahan algoritme pencarian. Deployment GitHub Pages [run #48452151005](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48452151005) berhasil.
- PR #43 memperbaiki format kolom CSV adjudikasi dan menambahkan tes struktural. CI 137/137 dan 4/4 smoke tests lulus.

## 9. Interpretasi dan batasan

- Angka mengukur known-item retrieval pada jendela hasil pertama, untuk query, sort, provider, reference set, dan tanggal tertentu.
- Retrieval rate bukan precision, bukan recall absolut seluruh literatur, dan bukan penilaian relevansi setiap artikel yang ditampilkan.
- Artikel yang tidak muncul pada halaman pertama mungkin muncul pada halaman lanjutan atau tidak terindeks pada provider tersebut.
- DOAJ hanya memiliki tiga positive references eligible, sehingga angka provider DOAJ bersifat deskriptif.
- Lima kasus dan 19 referensi positif masih merupakan sampel kecil. Hasil perlu dibaca per kasus dan per query, bukan sebagai satu skor kualitas global.
- Reference set memerlukan adjudikasi manusia; ResearchMate tidak menentukan positive references dan tidak membatasi hasil pencarian aplikasi.
- Tes live provider membuktikan query yang dibangkitkan diterima API dalam smoke tests. Tes itu bukan simulasi penuh interaksi browser atau end-to-end UI.
- ResearchMate tetap merupakan alat discovery dan penelusuran metadata, bukan systematic-review engine yang tervalidasi, bukan appraisal risiko bias, dan bukan pengganti screening manusia.

## 10. Artefak

JSON lengkap `known-item-retrieval-results-latest.json` tersedia pada artifact [GitHub Actions run #14](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48451880135) dengan masa simpan artifact 30 hari. Laporan Markdown ini disimpan di repositori agar metodologi dan kesimpulannya tetap dapat ditelusuri.
