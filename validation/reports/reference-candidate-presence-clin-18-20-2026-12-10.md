# Provider presence audit — proposed candidate reference set CLIN-18 to CLIN-20

Tanggal pemeriksaan: 10 Desember 2026  
Waktu pemeriksaan: 2026-12-10 03:42:19 UTC  
Reference candidate set: `RESEARCHMATE-REFERENCE-CANDIDATES-CLIN-18-20`, v0.1.0  
Workflow: [Proposed reference candidate provider presence audit CLIN-18 to CLIN-20](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48466110392)  
Artifact JSON: `proposed-reference-candidate-presence-clin-18-20`, ID `16363563350`  
Status workflow: success

## Ringkasan

| Provider | Present | Absent | Uncertain | Not assessed |
|---|---:|---:|---:|---:|
| OpenAlex | 15 | 0 | 0 | 0 |
| PubMed | 15 | 0 | 0 | 0 |
| Europe PMC | 15 | 0 | 0 | 0 |
| DOAJ | 3 | 12 | 0 | 0 |

Total: 60 lookup (15 kandidat × 4 provider). Tidak ada lookup yang diklasifikasikan `uncertain` pada snapshot ini.

**Absent pada DOAJ hanya berarti DOI tidak ditemukan pada indeks artikel DOAJ melalui exact-DOI lookup.** Ini bukan bukti bahwa artikel tidak diterbitkan, tidak ilmiah, tidak open access, atau tidak tersedia melalui provider lain.

## Status per kandidat

| Candidate | OpenAlex | PubMed | Europe PMC | DOAJ |
|---|---|---|---|---|
| CLIN-18-C01 | present | present | present | absent |
| CLIN-18-C02 | present | present | present | absent |
| CLIN-18-C03 | present | present | present | absent |
| CLIN-18-C04 | present | present | present | absent |
| CLIN-18-C05 | present | present | present | present |
| CLIN-19-C01 | present | present | present | absent |
| CLIN-19-C02 | present | present | present | absent |
| CLIN-19-C03 | present | present | present | absent |
| CLIN-19-C04 | present | present | present | absent |
| CLIN-19-C05 | present | present | present | present |
| CLIN-20-C01 | present | present | present | absent |
| CLIN-20-C02 | present | present | present | present |
| CLIN-20-C03 | present | present | present | absent |
| CLIN-20-C04 | present | present | present | absent |
| CLIN-20-C05 | present | present | present | absent |

DOAJ exact-DOI lookup menemukan tiga kandidat:
- **CLIN-18-C05** — *Effects of enteral nutrition strategies on clinical outcomes in critically ill patients with shock: a systematic review and meta-analysis* (DOI 10.3389/fmed.2026.1986545).
- **CLIN-19-C05** — *Individualized nutritional care including adherence support improves health-related quality of life in individuals with severe chronic obstructive pulmonary disease: a randomized controlled trial* (DOI 10.1186/s12955-026-02482-3).
- **CLIN-20-C02** — *Bariatric nutrition and evaluation of the metabolic surgical patient: Update to the 2022 Obesity Medicine Association (OMA) bariatric surgery, gastrointestinal hormones, and the microbiome clinical practice statement (CPS)* (DOI 10.1016/j.obpill.2024.100154).

## Interpretasi dan batas

1. Audit ini memeriksa keberadaan rekaman kandidat pada indeks provider menggunakan identifier bibliografi, bukan keberhasilan query pencarian umum ResearchMate.
2. `Present` mendukung kecocokan bibliografi pada provider tersebut; status ini tidak membuktikan relevansi klinis, mutu metodologis, atau kepastian bukti.
3. `Absent` pada DOAJ tidak boleh dipakai sebagai alasan tunggal untuk mengeksklusi kandidat. DOAJ merupakan satu indeks dengan cakupan tersendiri, bukan daftar seluruh literatur ilmiah atau seluruh konten open access.
4. Hasil audit adalah snapshot pada waktu di atas. Perubahan indeks provider di kemudian hari tidak mengubah hasil historis ini.
5. Seluruh 15 kandidat tetap berstatus `proposed`; Reviewer 1, Reviewer 2, dan keputusan final tetap `pending`. Tidak ada kandidat yang otomatis masuk ke active reference set atau retrieval denominator.

File JSON/CSV kandidat tetap menyimpan status provider saat nominasi (`not_assessed`). Laporan ini merupakan snapshot audit terpisah dan tidak menulis ulang rekaman nominasi maupun keputusan reviewer.
