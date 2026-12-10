# Provider presence audit — proposed candidate reference set NUTR-06 to NUTR-08

Tanggal pemeriksaan: 10 Desember 2026  
Reference candidate set: `RESEARCHMATE-REFERENCE-CANDIDATES-NUTR-06-08`, v0.1.0  
Workflow: [Proposed reference candidate provider presence audit](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48456690909)  
Artifact JSON: `proposed-reference-candidate-presence-nutr-06-08`, ID `16359503135`  
Status workflow: success

## Ringkasan

| Provider | Present | Absent | Uncertain | Not assessed |
|---|---:|---:|---:|---:|
| OpenAlex | 15 | 0 | 0 | 0 |
| PubMed | 15 | 0 | 0 | 0 |
| Europe PMC | 14 | 0 | 1 | 0 |
| DOAJ | 2 | 13 | 0 | 0 |

Total: 60 lookup (15 candidates × 4 providers).

**Absent pada DOAJ berarti DOI tidak ditemukan pada indeks artikel DOAJ melalui exact-DOI lookup.** Ini tidak berarti artikel tidak diterbitkan, tidak open access, atau tidak terindeks pada provider lain.

**Uncertain pada Europe PMC berarti lookup gagal/timeout sehingga audit tidak memperoleh bukti yang cukup.** Item tersebut tidak boleh dianggap absent.

## Status per kandidat

| Candidate | OpenAlex | PubMed | Europe PMC | DOAJ |
|---|---|---|---|---|
| NUTR-06-C01 | present | present | present | absent |
| NUTR-06-C02 | present | present | uncertain | absent |
| NUTR-06-C03 | present | present | present | absent |
| NUTR-06-C04 | present | present | present | absent |
| NUTR-06-C05 | present | present | present | absent |
| NUTR-07-C01 | present | present | present | absent |
| NUTR-07-C02 | present | present | present | absent |
| NUTR-07-C03 | present | present | present | present |
| NUTR-07-C04 | present | present | present | present |
| NUTR-07-C05 | present | present | present | absent |
| NUTR-08-C01 | present | present | present | absent |
| NUTR-08-C02 | present | present | present | absent |
| NUTR-08-C03 | present | present | present | absent |
| NUTR-08-C04 | present | present | present | absent |
| NUTR-08-C05 | present | present | present | absent |

## Catatan kasus yang belum selesai

- **NUTR-06-C02 — AuSPEN refeeding syndrome consensus (PMID 40090863):** OpenAlex, PubMed, dan DOAJ berhasil diklasifikasikan. Europe PMC mengembalikan timeout. Status Europe PMC tetap `uncertain`; perlu retry atau lookup manual pada Europe PMC.
- **NUTR-07-C05 — Nutritional Management Guidelines for Sarcopenia and Frailty 2025 (PMID 41524691; DOI 10.1111/ggi.70275):** judul kanonik publisher Wiley berbeda bentuk dari field judul PubMed/Europe PMC yang menambahkan catatan Guest Editor dan dukungan organisasi. Publisher mengonfirmasi judul kanonik, dan PMID serta DOI tepat sama. Audit terbaru menandai rekaman present di OpenAlex, PubMed, dan Europe PMC, sambil mempertahankan `title_variant: true` pada bukti provider terkait. Varian judul tidak dihapus atau disamakan diam-diam.
- **DOAJ:** hanya NUTR-07-C03 dan NUTR-07-C04 yang ditemukan dengan DOI pada indeks artikel DOAJ. 13 item lain berstatus absent pada indeks DOAJ saja.

## Interpretasi dan batas

1. Audit ini memeriksa apakah rekaman bibliografi dapat ditemukan pada indeks provider melalui identifier kuat. Ini bukan pengukuran keberhasilan query umum ResearchMate.
2. `present` tidak berarti artikel relevan untuk pertanyaan klinis; relevansi dan desain bukti tetap diadjudikasi Reviewer 1 dan Reviewer 2.
3. `absent` pada satu provider tidak mengeluarkan artikel dari literatur dan bukan alasan tunggal untuk mengeksklusi kandidat.
4. `uncertain` karena timeout tidak masuk hitungan absent dan harus diulang/ditinjau.
5. Seluruh 15 kandidat masih `proposed`, seluruh keputusan reviewer tetap `pending`. Tidak ada kandidat otomatis masuk active reference set v1.0.2 atau retrieval denominator.

File kandidat menyimpan status per provider, tanggal pemeriksaan dan tautan evidence. Lembar adjudikasi CSV yang telah diisi metadata menyimpan status yang sama agar reviewer dapat memeriksa bukti tanpa menyalin data.
