# Ringkasan audit provider — seluruh kandidat ekspansi reference set (10 Desember 2026)

## Cakupan

Lima batch kandidat independen mencakup **75 kandidat** untuk 15 kasus (NUTR-06 sampai NUTR-14 dan CLIN-15 sampai CLIN-20). Setiap kandidat diperiksa terhadap empat provider, sehingga terdapat **300 lookup provider**. Audit ini merupakan pemeriksaan keberadaan rekaman bibliografi dengan identifier yang kuat; bukan pengukuran query recall, relevansi klinis, risiko bias, atau kepastian bukti.

## Ringkasan per batch

| Batch | Kandidat | OpenAlex | PubMed | Europe PMC | DOAJ |
|---|---:|---:|---:|---:|---:|
| NUTR-06–08 | 15 | 15 present | 15 present | 14 present, 1 uncertain | 2 present, 13 absent |
| NUTR-09–11 | 15 | 15 present | 15 present | 15 present | 3 present, 12 absent |
| NUTR-12–14 | 15 | 15 present | 14 present, 1 uncertain | 13 present, 2 uncertain | 3 present, 11 absent, 1 uncertain |
| CLIN-15–17 | 15 | 15 present | 15 present | 15 present | 1 present, 14 absent |
| CLIN-18–20 | 15 | 15 present | 15 present | 15 present | 3 present, 12 absent |

Laporan batch:
- [NUTR-06–08](reference-candidate-presence-nutr-06-08-2026-12-10.md)
- [NUTR-09–11](reference-candidate-presence-nutr-09-11-2026-12-10.md)
- [NUTR-12–14](reference-candidate-presence-nutr-12-14-2026-12-10.md)
- [CLIN-15–17](reference-candidate-presence-clin-15-17-2026-12-10.md)
- [CLIN-18–20](reference-candidate-presence-clin-18-20-2026-12-10.md)

## Total hasil audit (300 lookup)

| Provider | Present | Absent | Uncertain | Not assessed |
|---|---:|---:|---:|---:|
| OpenAlex | 75 | 0 | 0 | 0 |
| PubMed | 74 | 0 | 1 | 0 |
| Europe PMC | 72 | 0 | 3 | 0 |
| DOAJ | 12 | 62 | 1 | 0 |
| **Total** | **233** | **62** | **5** | **0** |

Angka gabungan 233 present, 62 absent, dan 5 uncertain hanya menjumlahkan status lookup per provider. Angka itu **bukan skor kualitas artikel atau performa pencarian**. Status absent pada DOAJ secara khusus berarti tidak ditemukan pada indeks artikel DOAJ melalui exact-DOI lookup; status itu tidak menyiratkan artikel tidak ilmiah atau tidak tersedia melalui provider lain. Status uncertain akibat timeout atau metadata tidak lengkap tidak boleh diubah menjadi absent.

## Implikasi untuk adjudikasi

- Semua 75 kandidat masih berupa usulan. Hasil provider audit tidak membuat keputusan inklusi.
- Reviewer 1 dan Reviewer 2 harus menilai identitas, relevansi terhadap batas kasus, desain studi, jenis publikasi, potensi overlap, koreksi/erratum, retraction, dan keterbatasan metodologis secara independen.
- Kandidat yang identitas atau relevansinya belum jelas tetap uncertain sampai bukti tambahan diperoleh.
- Tidak ada perubahan pada active reference set v1.0.2 (20 artikel untuk NUTR-01 sampai NUTR-05) dan tidak ada perubahan pada denominator retrieval.
- Audit provider tidak membuktikan bahwa pencarian query umum ResearchMate akan menemukan artikel. Tahap itu tetap memerlukan benchmark retrieval tersendiri setelah adjudikasi dan pembekuan versi reference set.

Tanggal snapshot seluruh batch: 10 Desember 2026. Setiap laporan batch mempertahankan waktu workflow dan artifact asalnya untuk menjaga jejak audit.
