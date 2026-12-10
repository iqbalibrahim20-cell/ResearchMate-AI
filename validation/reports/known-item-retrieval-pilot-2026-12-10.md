# Laporan pilot retrieval halaman pertama — 10 Desember 2026

## Identitas run dan build

- Workflow: [Known-item first-page retrieval pilot — run #12](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48443400711)
- Run status: \`success\`; artifact \`known-item-first-page-retrieval-pilot\` berhasil diunggah.
- Waktu pembuatan laporan mesin: 10 Desember 2026, 00:55:51 UTC.
- Schema laporan: \`1.4.0\`.
- Commit yang diuji: \`1c60d37107dd7b3f3d528dd0c505c7ac6a71d5a6\` (PR #33).
- Validasi kode: [CI run #82](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48443309245), 127/127 regression tests dan 4/4 live provider smoke tests berhasil.
- Deployment GitHub Pages: [run #102](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48443399013), berhasil.

Pilot ini menguji 5 topik (NUTR-01–NUTR-05), dua jenis query (broad dan focused), dua mode pengurutan (year-desc dan relevance), dan empat provider. Hasilnya terdiri dari 80 baris provider-specific dan 20 baris gabungan All-source.

## Reference set dan denominator

Reference set \`1.0.2\` berisi 20 item: 19 \`positive_reference\` dan 1 \`boundary_probe\`. Denominator positif yang layak dinilai adalah:

| Provider | Positive reference eligible |
|---|---:|
| OpenAlex | 19 |
| PubMed | 19 |
| Europe PMC | 19 |
| DOAJ | 3 |
| All-source | 19 |

Denominator mengikuti audit keberadaan rekaman provider sebelumnya. Status absent di DOAJ hanya berarti tidak ditemukan pada indeks artikel DOAJ; itu bukan bukti bahwa artikel tidak ada dalam literatur atau database lain. Reference set masih menunggu adjudikasi reviewer dan tidak boleh diperlakukan sebagai gold standard final.

## Hasil provider-specific

Setiap provider dinilai terpisah atas 20 hasil unik pertamanya. Runner boleh mengambil halaman lanjutan agar jendela provider tunggal berisi 20 artikel unik; karena itu, tabel ini tidak identik dengan benchmark gabungan yang hanya memakai halaman respons pertama tiap provider.

| Provider | Year-desc broad | Year-desc focused | Relevance broad | Relevance focused |
|---|---:|---:|---:|---:|
| OpenAlex (19 eligible) | 0/19 | 0/19 | 1/19 | 1/19 |
| PubMed (19 eligible) | 1/19 | 0/19 | 5/19 | 3/19 |
| Europe PMC (19 eligible) | 0/19 | 1/19 | 0/19 | 1/19 |
| DOAJ (3 eligible) | 0/3 | 0/3 | 0/3 | 0/3 |

Seluruh 80 baris provider-specific berstatus \`completed\`; tidak ada provider request error atau pagination error. Tujuh baris memakai dua halaman: empat baris PubMed year-desc (NUTR-01 broad, NUTR-01 focused, NUTR-02 focused, NUTR-05 broad) dan tiga baris DOAJ relevance (NUTR-02 focused, NUTR-03 broad, NUTR-04 focused).

## Hasil gabungan All-source

All-source memakai hanya respons halaman pertama tiap provider. Angka berikut adalah known-item retrieval pada 20 kandidat gabungan pertama; bukan precision dan bukan penilaian relevansi.

| Mode | Query | Baris lengkap | Baris belum dapat dinilai | Positif ditemukan |
|---|---|---:|---:|---:|
| Relevance | Broad | 5/5 | 0 | 4/19 (21,05%) |
| Relevance | Focused | 5/5 | 0 | 3/19 (15,79%) |
| Year-desc | Broad | 3/5 | 2 | 0 pada 3 baris lengkap |
| Year-desc | Focused | 3/5 | 2 | 0 pada 3 baris lengkap |

Referensi positif yang ditemukan pada All-source relevance:

- Broad: NUTR-01-R01, NUTR-01-R02, NUTR-03-R01, dan NUTR-05-R03.
- Focused: NUTR-01-R01, NUTR-01-R02, dan NUTR-03-R01.

Empat baris year-desc yang belum dapat dinilai:

| Topik | Query | Provider | Kandidat bertahun valid pada halaman pertama | Has more |
|---|---|---|---:|---|
| NUTR-01 | Broad | PubMed | 19 | Ya |
| NUTR-01 | Focused | PubMed | 15 | Ya |
| NUTR-02 | Focused | PubMed | 19 | Ya |
| NUTR-05 | Broad | PubMed | 19 | Ya |

Status \`incomplete\` pada tabel ini adalah status konservatif **benchmark halaman pertama saja**. Runner tidak memasukkan halaman kedua provider-specific ke kumpulan All-source karena dapat mengkontaminasi perbandingan initial-page. Ini bukan laporan bahwa frontend gagal: frontend dapat meminta halaman tambahan ketika kandidat bertahun valid pada buffer belum cukup. Baris yang belum lengkap tidak diberi angka retrieval rate dan tidak menghitung artikel sebagai miss.

Untuk DOAJ year-desc, frontend dan runner menggunakan satu jendela maksimum 100 kandidat awal, kemudian memfilter tahun dan mengurutkan lokal. Keterbatasan kandidat di luar jendela ini tetap berlaku.

## Pemeriksaan konsistensi internal

Pemeriksaan ulang independen terhadap JSON schema 1.4.0 menghasilkan:

1. Semua 20 baris gabungan memenuhi persamaan jumlah: kandidat mentah dikurangi seluruh merge duplikasi sama dengan kandidat unik setelah deduplikasi.
2. Pada semua 20 baris, jumlah merge lintas-provider ditambah merge dalam-provider sama dengan total merge duplikasi.
3. Akumulasi seluruh 20 baris: 1.567 kandidat mentah, 1.349 kandidat unik, dan 218 merge duplikasi (216 lintas-provider; 2 dalam-provider).
4. Kesepuluh baris relevance memiliki skor RRF yang sesuai perhitungan ulang independen: jumlah \`1 / (60 + rank_provider)\` dari setiap provider yang menyumbang rekaman. Urutan kandidat juga menurun berdasarkan skor RRF.
5. Enam baris year-desc yang lengkap tersusun dengan tahun publikasi menurun. RRF tidak menjadi comparator pada mode year-desc; urutan dengan tahun sama mempertahankan urutan input stabil runner. Pada browser, urutan tie dapat berbeda karena respons provider datang paralel.
6. Empat baris incomplete memiliki nilai retrieval count, retrieval rate, dan daftar miss = \`null\`, sehingga tidak dihitung keliru sebagai kegagalan retrieval.
7. Tidak ditemukan konflik identifier lintas-provider maupun error provider pada 20 baris gabungan.
8. Boundary probe tidak masuk hit positif. Boundary probe NUTR-03-R05 muncul pada PubMed relevance broad di benchmark provider-specific; ini tetap bukan positive hit dan tidak menambah skor.

## Interpretasi dan batasan

- Hasil ini mengukur kemunculan kembali artikel acuan yang sudah diketahui dalam jendela hasil pertama untuk query dan parameter yang diuji.
- Angka 4/19 dan 3/19 bukan precision, bukan penilaian relevansi semua hasil, bukan kualitas metodologi, dan bukan bukti recall absolut.
- Artikel acuan yang tidak muncul di halaman pertama belum tentu tidak terindeks atau tidak akan ditemukan pada halaman berikutnya.
- Denominator DOAJ hanya tiga artikel positif, terlalu kecil untuk klaim performa provider.
- Lima topik dan 19 referensi positif masih merupakan sampel kecil; hasil harus dibaca per-topik dan per-query, bukan diringkas sebagai satu skor kualitas global.
- Adjudikasi manusia terhadap reference set dan relevansi artikel tetap diperlukan sebelum validasi yang lebih luas.
- Pilot #11 schema 1.3.0 combined tidak digunakan sebagai baseline karena halaman lanjutan sempat tercampur ke hasil All-source. Pilot #12 schema 1.4.0 merupakan hasil gabungan pertama setelah koreksi initial-page tersebut.

## File dan batas perubahan

Artefak mesin run #12 dapat diunduh dari tab Artifacts pada [GitHub Actions run #12](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48443400711). File JSON utama di dalam artefak adalah \`known-item-retrieval-results-latest.json\`.

PR yang menyertakan laporan ini hanya mengubah dokumentasi dan regression tests. Frontend produksi (\`index.html\`) serta Cloudflare Worker tidak diubah.


*Catatan denominator All-source: 19 berarti gabungan positive references yang tercatat `present` pada **setidaknya satu** dari empat provider. Ini bukan berarti seluruh 19 artikel tercatat pada keempat provider. Perhitungan per-provider tetap memakai denominator masing-masing pada tabel di atas.*