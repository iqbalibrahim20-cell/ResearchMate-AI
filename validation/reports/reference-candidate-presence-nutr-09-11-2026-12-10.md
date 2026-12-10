# Provider presence audit — proposed candidate reference set NUTR-09 to NUTR-11

Tanggal pemeriksaan: 10 Desember 2026  
Waktu pemeriksaan: 2026-12-10 02:53:05 UTC  
Reference candidate set: `RESEARCHMATE-REFERENCE-CANDIDATES-NUTR-09-11`, v0.1.0  
Workflow: [Proposed reference candidate provider presence audit NUTR-09 to NUTR-11](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48459707811)  
Artifact JSON: `proposed-reference-candidate-presence-nutr-09-11`, ID `16359529095`  
Status workflow: success

## Ringkasan

| Provider | Present | Absent | Uncertain | Not assessed |
|---|---:|---:|---:|---:|
| OpenAlex | 15 | 0 | 0 | 0 |
| PubMed | 15 | 0 | 0 | 0 |
| Europe PMC | 15 | 0 | 0 | 0 |
| DOAJ | 3 | 12 | 0 | 0 |

Total: 60 lookup (15 kandidat × 4 provider). Tidak ada lookup yang diklasifikasikan `uncertain` pada snapshot ini.

**Absent pada DOAJ berarti exact-DOI lookup tidak menemukan rekaman di indeks artikel DOAJ saja.** Itu bukan bukti bahwa artikel tidak diterbitkan, tidak ilmiah, atau tidak tersedia di provider lain.

## Status per kandidat

| Candidate | OpenAlex | PubMed | Europe PMC | DOAJ |
|---|---|---|---|---|
| NUTR-09-C01 | present | present | present | absent |
| NUTR-09-C02 | present | present | present | absent |
| NUTR-09-C03 | present | present | present | absent |
| NUTR-09-C04 | present | present | present | absent |
| NUTR-09-C05 | present | present | present | absent |
| NUTR-10-C01 | present | present | present | absent |
| NUTR-10-C02 | present | present | present | absent |
| NUTR-10-C03 | present | present | present | absent |
| NUTR-10-C04 | present | present | present | present |
| NUTR-10-C05 | present | present | present | present |
| NUTR-11-C01 | present | present | present | absent |
| NUTR-11-C02 | present | present | present | absent |
| NUTR-11-C03 | present | present | present | absent |
| NUTR-11-C04 | present | present | present | present |
| NUTR-11-C05 | present | present | present | absent |

DOAJ exact-DOI lookup menemukan tiga kandidat:
- **NUTR-10-C04** — *Safety and effects of anti-obesity medications on weight loss, cardiometabolic, and psychological outcomes in people living with overweight or obesity: a systematic review and meta-analysis* (DOI 10.1016/j.eclinm.2024.103020).
- **NUTR-10-C05** — *Effectiveness of dietary, physical activity, and lifestyle interventions on weight and cardiometabolic outcomes in adults with overweight or obesity: an umbrella review of 112 systematic reviews and meta-analyses from 50 countries* (DOI 10.1016/j.obpill.2026.100324).
- **NUTR-11-C04** — *Multicomponent Interventions for Adults With Cancer Cachexia: A Systematic Review* (DOI 10.1002/jcsm.13716).

## Interpretasi dan batas

1. Audit ini memeriksa keberadaan rekaman bibliografi pada indeks provider melalui identifier, bukan keberhasilan query umum ResearchMate.
2. `Present` tidak berarti artikel otomatis relevan terhadap batas PICO/PECO kasus, bebas risiko bias, atau memiliki kepastian bukti tinggi.
3. `Absent` pada DOAJ tidak boleh menjadi alasan tunggal untuk mengeksklusi kandidat. DOAJ adalah satu indeks dengan cakupan tersendiri.
4. Seluruh 15 kandidat masih berstatus `proposed`; keputusan Reviewer 1, Reviewer 2, dan final adjudication tetap `pending`. Tidak ada kandidat yang masuk otomatis ke active reference set atau retrieval denominator.
5. Candidate JSON/CSV mempertahankan status provider saat nominasi (`not_assessed`); laporan ini merupakan snapshot audit terpisah dan tidak menimpa status nominasi.

