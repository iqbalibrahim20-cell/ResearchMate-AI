# Laporan pilot retrieval halaman pertama — run #13 (10 Desember 2026)

## Identitas run dan build

- Workflow: [Known-item first-page retrieval pilot — run #13](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48447401814).
- Status workflow: `success`; artifact `known-item-first-page-retrieval-pilot` berhasil diunggah.
- Artifact ID: `16355467693`; schema laporan: `1.4.0`.
- Waktu pembuatan JSON: `2026-12-10T01:23:21.271Z`.
- Commit yang diuji: `4fd00f6f6139603cfff3d69739f879d8e26daf02` (setelah PR #36).
- Validasi PR #36: 129/129 regression tests dan 4/4 live provider smoke tests berhasil.
- Deployment GitHub Pages untuk commit tersebut: [run #102](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48447400142), berhasil.

Pilot ini menguji lima kasus (NUTR-01–NUTR-05), dua jenis query (broad dan focused), dua mode sort (year-desc dan relevance), dan empat provider. Artefak memuat 80 baris provider-specific dan 20 baris gabungan All-source.

## Reference set dan denominator

Reference set versi `1.0.2` berisi 20 item: 19 `positive_reference` dan satu `boundary_probe`. Denominator eligible provider-specific adalah OpenAlex 19, PubMed 19, Europe PMC 19, dan DOAJ 3. Denominator All-source adalah 19 referensi positif yang berstatus present pada setidaknya satu dari empat provider (union), bukan 19 artikel yang semuanya harus tersedia di setiap provider.

Reference set masih memerlukan adjudikasi reviewer. Status absent pada DOAJ hanya berarti rekaman tidak ditemukan pada indeks artikel DOAJ; bukan bukti bahwa artikel tidak ada dalam literatur atau provider lain.

## Hasil provider-specific

Setiap provider dinilai terpisah atas 20 hasil unik pertamanya. Runner dapat mengambil halaman lanjutan untuk melengkapi jendela provider tunggal. Karena itu, hasil provider-specific tidak boleh disamakan dengan All-source yang hanya memakai respons awal masing-masing provider.

| Provider | Year-desc broad | Year-desc focused | Relevance broad | Relevance focused |
|---|---:|---:|---:|---:|
| OpenAlex (19 eligible) | 0/19 | 0/19 | 1/19 | 1/19 |
| PubMed (19 eligible) | 1/19 | 0/19 | 5/19 | 3/19 |
| Europe PMC (19 eligible) | 0/19 | 1/19 | 0/19 | 1/19 |
| DOAJ (3 eligible) | 0/3 | 0/3 | 0/3 | 0/3 |

Seluruh 80 baris provider-specific berstatus `completed`, tanpa provider request error, pagination error, atau status incomplete. Tujuh baris menggunakan dua halaman:
- PubMed year-desc: NUTR-01 broad, NUTR-01 focused, NUTR-02 focused, dan NUTR-05 broad.
- DOAJ relevance: NUTR-02 focused, NUTR-03 broad, dan NUTR-04 focused.

Boundary probe NUTR-03-R05 muncul pada satu baris provider-specific, yaitu PubMed relevance broad. Item ini bukan positive reference dan tidak menambah hit positif.

## Hasil gabungan All-source

All-source hanya memakai `first_page_records` dari halaman respons pertama tiap provider. Hasil provider-specific dari halaman kedua tidak boleh masuk ke penggabungan.

| Mode | Query | Baris lengkap | Baris incomplete | Positive references ditemukan |
|---|---|---:|---:|---:|
| Relevance | Broad | 5/5 | 0 | 2/19 (10,53%) |
| Relevance | Focused | 5/5 | 0 | 3/19 (15,79%) |
| Year-desc | Broad | 3/5 | 2 | 0 pada 3 baris lengkap |
| Year-desc | Focused | 3/5 | 2 | 0 pada 3 baris lengkap |

Referensi positif yang muncul pada 20 kandidat All-source relevance:
- Broad: NUTR-01-R01 dan NUTR-01-R02.
- Focused: NUTR-01-R01, NUTR-01-R02, dan NUTR-03-R03.

Empat baris year-desc yang belum dapat dinilai:

| Topik | Query | Provider penyebab incomplete | Kandidat tahun valid unik di halaman pertama | Has more |
|---|---|---|---:|---|
| NUTR-01 | Broad | PubMed | 19 | Ya |
| NUTR-01 | Focused | PubMed | 15 | Ya |
| NUTR-02 | Focused | PubMed | 19 | Ya |
| NUTR-05 | Broad | PubMed | 19 | Ya |

Status `incomplete` adalah keputusan konservatif benchmark initial-page. Runner tidak memasukkan halaman kedua provider-specific ke kumpulan All-source karena akan mencemari pembandingan respons awal. Baris incomplete tidak diberi retrieval count/rate atau daftar miss. Ini bukan bukti artikel tidak ditemukan pada halaman selanjutnya dan bukan bukti frontend gagal.

DOAJ year-desc memakai satu jendela awal hingga 100 kandidat, kemudian memfilter tahun dan mengurutkan lokal. Batas jendela tersebut tetap merupakan keterbatasan pencarian.

## Pemeriksaan konsistensi independen

Pemeriksaan ulang terhadap JSON schema 1.4.0 menghasilkan:

1. Seluruh 20 baris All-source memenuhi persamaan: kandidat mentah dikurangi seluruh merge duplikasi sama dengan kandidat unik.
2. Pada seluruh baris, duplikasi lintas-provider ditambah duplikasi dalam-provider sama dengan total merge duplikasi.
3. Akumulasi 20 baris: 1.567 kandidat mentah, 1.350 kandidat unik, dan 217 merge duplikasi (215 lintas-provider; 2 dalam-provider).
4. Semua 10 baris relevance memiliki skor RRF sesuai perhitungan ulang independen: `sum(1 / (60 + rank_provider))`. Selisih maksimum karena pembulatan JSON adalah sekitar `4,94 × 10⁻⁹`; urutan ranking menurun sesuai skor.
5. Semua baris year-desc mempertahankan urutan tahun publikasi menurun. RRF bukan comparator untuk mode year-desc.
6. Keempat baris incomplete tidak diberi retrieval count, retrieval rate, atau daftar miss.
7. Tidak ada provider error atau konflik identifier pada 20 baris gabungan.
8. Peringkat sumber tetap berada dalam jendela yang diharapkan: 20 kandidat untuk OpenAlex/PubMed/Europe PMC, 20 untuk DOAJ relevance, dan maksimum 100 untuk DOAJ year-desc.
9. Boundary probe tidak masuk hit positif All-source.

## Perbandingan dengan pilot #12

Kedua run menggunakan schema 1.4.0 dan reference set yang sama. Hasil All-source relevance berubah:
- Broad: 4/19 pada run #12 menjadi 2/19 pada run #13.
- Focused: tetap 3/19 pada kedua run.

Perubahan ini menunjukkan hasil pada jendela awal dapat berbeda antar-run. Penyebabnya belum dapat dipastikan hanya dari dua pengamatan; variasi indeks/provider, urutan ranking, dan cache upstream merupakan kemungkinan yang perlu diuji. Jangan menganggap angka satu run sebagai performa stabil. Hasil year-desc memiliki pola kelengkapan yang sama: empat baris incomplete dan enam baris lengkap.

Angka combined pilot #11 schema 1.3.0 tetap disupersesi karena halaman kedua sempat tercampur ke kumpulan All-source.

## Perbaikan frontend setelah pilot #13

Setelah run #13 selesai, audit kode frontend menemukan jalur fallback identity merge (judul/tahun/penulis atau jurnal) belum menambah `yearCandidateCount` ketika provider kedua menyumbangkan rekaman unik ke artikel yang telah ada. Ini dapat menyebabkan undercount konservatif dan pagination tambahan yang tidak perlu.

Perbaikan tersebut dilakukan setelah pilot #13 melalui [PR #37](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/pull/37), lalu digabung ke main pada commit `549db28ce9a6f0958895e3e76acbd61469433633`. CI pasca-perbaikan: 130/130 regression tests dan 4/4 live provider smoke tests berhasil. GitHub Pages deployment pasca-merge: [run #48449429766](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48449429766), berhasil.

Perbaikan PR #37 tidak termasuk dalam kode yang menghasilkan pilot #13. Karena itu, laporan run #13 tetap merupakan snapshot yang dapat direproduksi untuk commit #36; PR #37 adalah perubahan frontend setelah snapshot tersebut.

## Interpretasi dan batasan

- Angka mengukur known-item retrieval pada jendela hasil awal untuk query, provider, sort, reference set, dan tanggal tertentu.
- Angka 2/19 atau 3/19 bukan precision, bukan recall absolut, bukan penilaian relevansi seluruh kandidat, dan bukan appraisal metodologi artikel.
- Artikel yang tidak muncul pada halaman pertama belum tentu tidak terindeks atau tidak muncul pada halaman berikutnya.
- Denominator DOAJ hanya tiga artikel positif dan terlalu kecil untuk klaim performa.
- Lima topik dan 19 referensi positif masih merupakan sampel kecil. Hasil perlu dibaca per kasus dan per query.
- Reference set memerlukan adjudikasi manusia; reviewer perlu memeriksa identitas, relevansi, jenis publikasi, dan pembaruan artikel.
- ResearchMate adalah alat discovery dan penelusuran metadata, bukan sistem systematic-review yang tervalidasi dan bukan pengganti screening manual.

## Artefak

JSON lengkap `known-item-retrieval-results-latest.json` tersedia pada artifact workflow [run #13](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48447401814) dengan masa simpan GitHub Actions 30 hari. Laporan Markdown ini disimpan sebagai arsip permanen di repositori.
