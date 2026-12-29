# ResearchMate AI — Audit hasil pilot #27

**Tanggal audit:** 11 Desember 2026  
**GitHub Actions workflow run:** [#52 — Known-item first-page retrieval pilot](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48704403313)  
**Run ID:** `48704403313`  
**Artifact:** `known-item-first-page-retrieval-pilot` — artifact ID `16483732207`  
**Artifact schema:** `1.8.0`  
**Generated at:** `2026-12-11T03:39:18.044Z`  
**Reference set:** `RESEARCHMATE-KNOWN-ITEM-REFERENCE-V1`, version `1.0.2` (provisional; not yet frozen)  
**Worker endpoint used:** production `researchmate-api.baliemmm.workers.dev`

> Dalam catatan proyek, run ini disebut pilot #27. Nomor workflow GitHub Actions-nya adalah #52. Keduanya merujuk run ID yang sama.

## 1. Kesimpulan eksekutif

Pilot #27 menyelesaikan pengumpulan dan evaluasi 80 baris single-provider. Sebanyak 60 baris berstatus completed dan 20 berstatus error. Semua 20 baris All-source berstatus error karena Europe PMC mengembalikan HTTP 503 pada setiap kombinasi topik, query, dan mode pengurutan.

Karena itu, laporan keseluruhan berstatus **PARTIAL**. Kesimpulan resmi tentang recall All-source tidak dapat dibuat dari run ini. Baris provider yang berhasil tetap dapat dianalisis secara terpisah, tetapi tidak boleh dipakai untuk mengklaim performa gabungan empat sumber.

Hybrid ranking memberikan sinyal awal perbaikan posisi pada PubMed, khususnya recall@10 dan MRR@20. Tidak ada peningkatan yang tampak pada OpenAlex atau DOAJ. Pada single-provider, recall@20 tidak berubah karena ranking hybrid hanya mengurutkan ulang 20 kandidat awal yang sama.

**Keputusan:** jangan merge PR #61 dan jangan deploy Worker/Pages berdasarkan pilot #27. Pertahankan algoritme sebagai eksperimen sampai pengujian provider stabil, metadata setara, dan reference set telah dinilai independen.

## 2. Desain dan kelengkapan run

Desain benchmark: 4 provider × 5 topik × 2 tipe query (broad/focused) × 2 mode sort (year-desc/relevance) = 80 baris single-provider. Benchmark gabungan menghasilkan 5 topik × 2 tipe query × 2 mode sort = 20 baris All-source.

| Bagian | Total | Completed | Error | Incomplete |
|---|---:|---:|---:|---:|
| Single-provider | 80 | 60 | 20 | 0 |
| All-source | 20 | 0 | 20 | 0 |

Seluruh 20 error single-provider berasal dari Europe PMC: 5 topik × 2 tipe query × 2 mode sort. Semua 20 baris All-source ikut tidak dapat dinilai karena desain completeness mensyaratkan respons awal dari keempat provider.

GitHub Actions workflow memiliki kesimpulan sukses karena runner berhasil menghasilkan dan mengunggah artifact. Hal tersebut **tidak** berarti semua provider berhasil atau benchmark berstatus complete. Status report yang benar tetap PARTIAL.

Gangguan Europe PMC adalah kesalahan layanan upstream (HTTP 503: “Search service is temporarily unavailable”). Error tersebut bukan retrieval miss dan tidak dihitung sebagai skor nol.

## 3. Hasil resmi single-provider

### 3.1 Mode relevance

| Provider | Broad | Focused | Eligible positives |
|---|---:|---:|---:|
| OpenAlex | 1/19 (5.26%) | 1/19 (5.26%) | 19 |
| PubMed | 4/19 (21.05%) | 3/19 (15.79%) | 19 |
| Europe PMC | Not scored — 5/5 errors | Not scored — 5/5 errors | 19 |
| DOAJ | 0/3 (0%) | 0/3 (0%) | 3 |

DOAJ hanya memiliki tiga artikel positif yang dinyatakan present dalam audit indeks. Denominator kecil ini membuat hasil 0/3 bersifat deskriptif, bukan estimasi performa DOAJ secara umum.

### 3.2 Mode year-desc

| Provider | Broad | Focused | Eligible positives |
|---|---:|---:|---:|
| OpenAlex | 0/19 | 0/19 | 19 |
| PubMed | 1/19 (NUTR-05-R04) | 0/19 | 19 |
| Europe PMC | Not scored — 5/5 errors | Not scored — 5/5 errors | 19 |
| DOAJ | 0/3 | 0/3 | 3 |

Perbedaan tersebut menunjukkan bahwa urutan terbaru tidak identik dengan urutan relevansi. Namun hasil ini hanya mengukur jendela halaman pertama dan tidak membuktikan recall seluruh database.

## 4. Analisis berpasangan: hybrid vs urutan asli provider

Untuk mengisolasi efek ranking, kandidat pada setiap baris relevance yang sama dibandingkan dua kali:
1. Urutan asli, direkonstruksi dari `source_rank` yang disimpan dalam artifact.
2. Urutan hybrid, yaitu urutan kandidat yang dipakai runner pada pilot #27.

Penyebut OpenAlex dan PubMed adalah 38 pasangan artikel-query (19 artikel positif × 2 tipe query). DOAJ memiliki 6 pasangan (3 artikel positif × 2 tipe query). Ini adalah recall pada kumpulan kandidat halaman awal, bukan recall absolut seluruh database.

| Provider | Metode | Recall@5 | Recall@10 | Recall@20 | MRR@20* |
|---|---|---:|---:|---:|---:|
| OpenAlex | Urutan asli | 2/38 (5.26%) | 2/38 (5.26%) | 2/38 (5.26%) | 0.0667 |
| OpenAlex | Hybrid | 2/38 (5.26%) | 2/38 (5.26%) | 2/38 (5.26%) | 0.0667 |
| PubMed | Urutan asli | 3/38 (7.89%) | 5/38 (13.16%) | 7/38 (18.42%) | 0.1165 |
| PubMed | Hybrid | 3/38 (7.89%) | 7/38 (18.42%) | 7/38 (18.42%) | 0.2862 |
| DOAJ | Urutan asli | 0/6 | 0/6 | 0/6 | 0.0000 |
| DOAJ | Hybrid | 0/6 | 0/6 | 0/6 | 0.0000 |

*MRR@20 dihitung sebagai reciprocal rank untuk setiap pasangan topik-query, lalu dirata-ratakan atas 10 baris (5 topik × 2 tipe query), termasuk baris tanpa artikel positif yang ditemukan.

### Interpretasi

- **PubMed:** hybrid menambah dua pasangan positif yang muncul pada top 10 (5 menjadi 7 dari 38) dan meningkatkan MRR@20 pada sampel ini. Namun recall@5 dan recall@20 tetap sama. Artinya, perbaikan yang terlihat berada pada posisi menengah, bukan penambahan kandidat yang ditemukan.
- **OpenAlex:** tidak ada perubahan pada recall@5, @10, @20, maupun MRR dalam sampel ini.
- **DOAJ:** tidak ada artikel positif yang ditemukan; tidak ada bukti peningkatan.
- **All-source:** tidak boleh dibandingkan secara resmi karena Europe PMC tidak tersedia. Reranking parsial tiga provider bukan pengganti hasil All-source yang lengkap.

Perubahan posisi artikel positif yang teramati di PubMed:
- NUTR-03-R01: broad rank 3 → 1; focused rank 6 → 3.
- NUTR-03-R04: broad rank 15 → 7; focused rank 18 → 1.
- NUTR-01-R02: broad rank 5 → 7; focused rank 7 → 10.
- NUTR-05-R03: broad rank 5 → 7.

Tidak semua artikel positif naik. Perubahan ini menunjukkan trade-off ranking yang harus dievaluasi lebih luas, bukan bukti bahwa setiap artikel yang lebih sesuai otomatis naik.

Boundary probe NUTR-03-R05 (suplementasi besi pada kehamilan dengan status besi normal) berada di luar denominator positif. Pada query broad PubMed, posisinya bergeser dari source rank 18 ke hybrid rank 12. Hal itu tidak boleh dicatat sebagai positive hit; temuan tersebut justru mengingatkan bahwa kemiripan leksikal dapat menaikkan artikel yang berdekatan secara topik tetapi bukan referensi positif untuk pertanyaan klinis yang diuji.

## 5. Mengapa recall@20 tidak meningkat

Pada pengujian single-provider, runner memeringkat kandidat yang telah diperoleh dari halaman awal provider. Hybrid tidak meminta halaman baru dan tidak menghapus kandidat. Dengan pool yang sama, jumlah artikel acuan yang ada di top 20 secara matematis tidak berubah akibat pengurutan ulang.

Karena itu:
- recall@5 dan recall@10 dapat berubah;
- MRR dapat berubah;
- recall@20 tidak berubah jika kumpulan kandidat top 20 yang sama hanya diurutkan ulang.

Peningkatan recall@20 memerlukan perubahan pada retrieval/query/provider candidate pool, bukan sekadar reranking kandidat yang sama.

## 6. Batas cakupan metadata yang memengaruhi hasil

Pilot #27 menggunakan Worker produksi, bukan kode `worker.js` pada PR #61. Laporan mencatat batas ini secara eksplisit.

Audit read-only terhadap Worker produksi version #52 menunjukkan:
- OpenAlex `select` belum menyertakan `abstract_inverted_index` dan `keywords` yang baru ditambahkan pada branch PR #61.
- Jalur PubMed memakai ESearch + ESummary; Worker saat ini tidak menggunakan EFetch dan tidak melakukan pengayaan MeSH. Dengan demikian, PubMed pada production Worker tidak menyediakan abstrak/MeSH lengkap bagi lexical scorer.
- Europe PMC menggunakan `resultType=core` pada kode kandidat, tetapi seluruh request pilot #27 tetap gagal dengan HTTP 503.

Implikasinya: bobot lexical 70% diterapkan pada metadata yang tersedia, tetapi kedalaman metadata tidak setara antar-provider. Unit test yang memasukkan abstrak sintetis tidak membuktikan bahwa abstrak tersebut tersedia pada payload PubMed production. Perbandingan kualitas ranking antar-provider harus menunggu penyetaraan atau disclosure cakupan metadata.

## 7. Kekurangan audit trail dan koreksi pada branch audit

Artifact schema 1.8.0 menyimpan urutan kandidat dan source rank, serta RRF mentah pada kandidat combined. Namun artifact belum menyimpan seluruh komponen skor lexical, normalized RRF, bobot, dan hybrid akhir. Ini menghambat reproduksi skor kandidat dari artifact saja.

Branch `audit/pilot27-ranking-observability-2026-12-11` menambahkan:
- helper ranking yang mengembalikan setiap kandidat bersama lexical score, raw RRF, normalized RRF, bobot, dan hybrid score;
- penyimpanan komponen skor pada kandidat single-provider dan combined;
- penyimpanan input leksikal persis yang dipakai oleh scorer: judul, varian judul, abstrak, dan keyword;
- metadata report `score_breakdown_persisted=true`, `score_inputs_persisted=true`, serta daftar field input dan skor;
- report schema bump dari 1.8.0 menjadi 1.9.0;
- tes unit dan integrasi untuk rumus `hybrid = 0.70 × lexical + 0.30 × normalized RRF`, konsistensi score inputs, dan serialisasi kandidat gabungan setelah deduplikasi;
- pembaruan dokumentasi agar tidak lagi menyebut RRF murni sebagai metode relevance dan membedakan reproduksibilitas skor dari verifikasi ilmiah.

Perubahan awal dikerjakan di branch audit lalu disalin ke branch PR #61. Regression dan browser E2E pada commit sebelumnya lulus. Namun, setelah penambahan persistensi score inputs dan koreksi klasifikasi outage pada live smoke, siklus CI baru sedang berjalan. Artifact schema 1.9.0 dari pilot terbaru belum tersedia untuk pemeriksaan akhir. Tidak ada perubahan pada `main` atau Worker produksi.

## 8. Reference set dan penilaian manusia

Reference set versi 1.0.2 masih provisional. CSV adjudikasi 75 kandidat yang diperiksa pada audit ini masih menunjukkan seluruh kolom keputusan reviewer 1, reviewer 2, dan final decision berstatus pending. Dengan demikian, reference set 19 artikel positif yang dipakai pilot belum merupakan gold standard yang telah disahkan dua reviewer.

Tidak boleh mengklaim precision klinis atau akurasi relevansi berdasarkan benchmark ini. Retrieval known-item hanya memeriksa apakah identitas artikel acuan muncul pada jendela hasil; ia tidak menilai seluruh hasil non-acuan, kesesuaian PICO/PECO secara klinis, desain penelitian, risk of bias, atau dukungan terhadap klaim naskah.

## 9. Keputusan rilis dan acceptance gates

**Tidak merge / tidak deploy** sampai seluruh syarat berikut terpenuhi:

1. Regression dan browser E2E lulus pada branch audit, termasuk tes skor provider dan combined.
2. Artifact schema 1.9.0 memuat score breakdown untuk setiap kandidat relevance dan dapat direkonstruksi dari angka yang disimpan.
3. Live provider smoke tidak memiliki kegagalan query; outage provider harus tetap dibedakan dari query incompatibility.
4. Worker branch diuji pada preview yang menjalankan kode branch tersebut. Pilot yang memakai Worker production tidak memvalidasi perubahan Worker branch.
5. PubMed metadata strategy (misalnya EFetch atau enrichment setara) diuji, dibatasi sesuai queue/rate limits, dan diuji pada payload nyata sebelum lexical scoring dibandingkan lintas provider.
6. Europe PMC tersedia kembali dan pilot lengkap dijalankan sehingga seluruh baris All-source dapat dinilai.
7. Reference set mendapat adjudikasi independen, dan penilaian relevansi manusia dilakukan pada sampel hasil positif maupun non-positif.
8. Baseline dan hybrid dibandingkan pada reference set beku dan query yang sama, dengan recall@5/@10/@20, MRR, serta precision@k hasil review manusia.

### Keputusan audit

Pilot #27 memberikan bukti awal bahwa hybrid dapat memperbaiki posisi beberapa artikel acuan di PubMed, tetapi belum memberikan bukti untuk mengubah ranking menjadi fitur produksi. Keterbatasan Europe PMC, metadata PubMed, Worker branch yang belum di-deploy, dan reference set yang belum diadjudikasi masih menjadi blocker.

**Status final pada 11 Desember 2026: eksperimen menjanjikan secara terbatas; kualitas All-source belum tervalidasi; PR #61 tetap draft; production Pages dan Worker tidak berubah.**


## 10. Follow-up engineering validation — 11 December 2026

The audit findings above refer to pilot #27 itself (artifact schema 1.8.0). The following checks validate subsequent code corrections on PR #61; they must not be confused with a completed new retrieval benchmark.

- Current PR head at this follow-up: `b22b07a12f8aae234d112ee2bc7e923255435885`.
- Regression suite: **215/215 passed**, run [48711102646](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48711102646).
- Browser E2E: **passed**, run [48711101265](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48711101265).
- Live provider smoke: workflow **success**, with PubMed, OpenAlex, and DOAJ passed; Europe PMC was **skipped/indeterminate** after three HTTP 503 responses. The smoke test treats provider 429/5xx availability failures as skipped, not as a query rejection and not as a pass. Run [48711101324](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48711101324).
- The retrieval runner now persists the lexical inputs that were actually scored (title, title variants, abstract, keywords) along with each numeric score component. This makes the scoring calculation reconstructible from a completed schema 1.9.0 artifact. Regression tests cover both single-provider and deduplicated combined serialization.
- The replacement pilot, run [#64](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48711101393), was still running when this addendum was updated; no artifact had yet been uploaded. Its final score breakdown therefore remains unverified.
- The replacement pilot continues to use the **production Worker**. It can validate the runner and available production behavior, but it cannot validate the branch's Worker changes or new OpenAlex metadata fields. A Worker preview test is still required.

The live smoke workflow being successful with one skipped provider does not mean that all four providers were validated. Europe PMC availability and All-source retrieval remain unresolved. PR #61 remains a draft and nothing has been merged or deployed to production.


## 11. PubMed EFetch Worker Preview validation — 30 December 2026

This addendum records an isolated Worker validation completed after the original pilot #27 audit. It supplements the earlier findings; it does not replace the provisional status of the reference set or authorize production deployment.

### 11.1 Reproducible run and environment

- GitHub Actions run: [#68 — Known-item first-page retrieval pilot](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/52572655834), branch commit `0d579924d0c15b684f2d317523ef3ba9dfe42fb2`.
- The workflow produced two artifacts from the same commit and benchmark input:
  - Production baseline: artifact `18164988698`, using `https://researchmate-api.baliemmm.workers.dev/` (production Worker version #52).
  - Isolated PubMed Preview: artifact `18165028582`, using the PR #61 Worker Preview endpoint.
- The Preview used a dedicated Durable Object namespace and did not copy production NCBI or OpenAlex secrets. No production Worker or Pages deployment was performed.
- Both reports used schema `1.9.0`, the same five-topic reference set, and the same broad/focused queries and year/relevance sort modes. The Preview job selected PubMed only; its report correctly contains no All-source results.

### 11.2 EFetch availability and metadata coverage

All 20 PubMed benchmark query rows completed without provider errors or pagination-incomplete status. EFetch diagnostics across year-desc and relevance rows:

| Metric | Result |
|---|---:|
| PMID records requested | 400 |
| ESummary/EFetch PMID matches | 400/400 (100%) |
| Records with an abstract | 393/400 (98.25%) |
| Records with MeSH headings | 324/400 (81.00%) |
| Records with author keywords (OT) | 299/400 (74.75%) |
| Records with at least one enrichment field | 399/400 (99.75%) |

One query row (NUTR-01 focused, year-desc) was explicitly marked partial: all 20 PMID records matched, but only 19 had at least one of abstract, MeSH, or author-keyword metadata. It was not silently reported as complete.

Within the ten PubMed relevance query rows (200 candidate slots), the scorer-facing extractor observed:
- abstract present in 198/200 candidate records;
- its keywords field (the combined MeSH + author-keyword terms exposed to the scorer) present in 198/200;
- at least one of abstract or scorer-facing keyword terms present in 200/200.
The separate EFetch diagnostics counted author keywords (OT) alone in 121/200 records in the relevance subset. This distinction matters: MeSH is included in scorer-facing keyword material, but is not an author keyword.

The same-commit production baseline had no PubMed abstract or keyword content in 200/200 relevance candidate records. This confirms the Preview enrichment materially corrected the missing PubMed text fields observed on production Worker #52.

### 11.3 Paired ranking comparison on identical candidate pools

The ten PubMed relevance rows (five topics × broad/focused) contained 20 candidates each. Candidate identity sets matched exactly between production and Preview in all ten rows (20/20 each; no pool additions or removals). The difference below is therefore due to ranking inputs/order, not a different candidate pool.

Metrics were calculated per topic query and then macro-averaged over five topics. MRR is the reciprocal rank of the first positive reference (zero when no positive appears in the top 20); MAP@20 is mean average precision over the eligible positive references in each topic. These are descriptive known-item metrics on a small, provisional reference set, not human-rated relevance measures.

| Query | Metric | Production baseline | PubMed EFetch Preview |
|---|---|---:|---:|
| Broad | Recall@20 | 5/19 (26.32%) | 5/19 (26.32%) |
| Broad | MRR@20 (macro) | 0.2952 | 0.3429 |
| Broad | MAP@20 (macro) | 0.0988 | 0.0931 |
| Focused | Recall@20 | 3/19 (15.79%) | 3/19 (15.79%) |
| Focused | MRR@20 (macro) | 0.1139 | 0.1682 |
| Focused | MAP@20 (macro) | 0.0294 | 0.0411 |

Observed positive-reference rank changes included:
- Broad: NUTR-01-R02 improved from rank 7 to 2; NUTR-02-R01 from 12 to 7. NUTR-03-R01 remained rank 1. NUTR-03-R04 fell from 4 to 10, and NUTR-05-R03 fell from 4 to 14.
- Focused: NUTR-01-R02 improved from rank 9 to 4, NUTR-03-R01 from 3 to 2, while NUTR-02-R01 fell from 8 to 11.

Interpretation:
- EFetch supplied metadata to the lexical scorer and changed ordering on the same candidate pools.
- First-page recall@20 did not improve, which is expected when the same 20 candidates are only reordered.
- MRR improved for both broad and focused queries, but MAP@20 declined slightly for broad and improved for focused. The opposite direction of some per-topic rank changes shows that benefit is not uniform.
- These results do not establish better All-source ranking, because this Preview benchmark was PubMed-only. They also do not establish clinical precision, study quality, or evidence certainty.

### 11.4 Runtime and release status

The earlier live Preview smoke test returned 20/20 PMID matches, 20/20 abstracts, and 20/20 MeSH-bearing records for its independent query. The broader five-topic Preview benchmark completed all 20 query rows. This is useful runtime evidence, but it is not a sustained-load, concurrency, or long-term NCBI availability test.

PR #61 remains OPEN / DRAFT. Production Worker remains version #52 at 100% traffic. No production Worker or Pages code was changed. The next release gates remain:
1. finish the full regression suite after the selected-provider runner changes;
2. retain separate production-baseline and Preview evidence;
3. measure false-positive and per-topic ranking changes with human review;
4. complete independent reference-set adjudication;
5. run an All-source benchmark only after each provider has been validated under the branch Worker environment, with OpenAlex credentials managed separately and safely.

**Decision: do not merge or deploy yet.** The PubMed EFetch integration is technically functional on an isolated Preview and substantially improves metadata availability, but its ranking effect is mixed and limited to PubMed.


## 12. Final relevance-only, serialized Preview benchmark — 30 December 2026

This final rerun validates the EFetch relevance-only optimization and avoids concurrent NCBI quota consumption between the production baseline and the isolated Preview job.

### 12.1 Run and environment
- GitHub Actions run: [#72 — Known-item first-page retrieval pilot](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/52576186668), commit `0206bb3302adcce9030d168714579636dd1aff5a`.
- Production baseline artifact: `18168271147`.
- Isolated PubMed Preview artifact: `18169500440`.
- The workflow explicitly makes `pubmed-preview-pilot` depend on `retrieval-pilot`, then waits two seconds for the unkeyed NCBI rate-limit window to settle. Both jobs completed successfully. Preview EFetch calls did not overlap with the production baseline job.
- Preview remains single-provider diagnostic mode; no All-source result is produced by the PubMed-only artifact.

### 12.2 Rate-limit and enrichment results
The Worker now calls EFetch only for `sort=relevance`. For chronological `year-desc` and `year-asc` requests, EFetch is skipped with diagnostic reason `chronological_sort_does_not_use_relevance_metadata`; ESummary search results remain available.

Across the ten relevance query rows (five topics × broad/focused):
| Metric | Preview |
|---|---:|
| EFetch records requested | 200 |
| PMID matches | 200/200 (100%) |
| Records enriched | 200/200 |
| Records with abstract (AB) | 198/200 (99.0%) |
| Records with MeSH headings (MH) | 191/200 (95.5%) |
| Records with author keywords (OT) | 121/200 (60.5%) |
| Scorer-facing abstract field present | 198/200 |
| Scorer-facing keyword field present (MeSH + OT) | 198/200 |
| At least one of abstract or scorer-facing keywords | 200/200 (100%) |
| EFetch HTTP 429 | 0 |

The ten chronological rows were all marked `skipped`, with no EFetch request and no EFetch error. The same-commit production baseline had no PubMed abstracts or scorer-facing keywords among its 200 relevance candidate records.

This closes the rate-limit issue observed in the preceding overlapping benchmark. That earlier run had three relevance EFetch 429 responses while baseline and Preview jobs executed concurrently. With sequential job dependencies and EFetch skipped for chronological sorting, the final Preview benchmark completed all relevance enrichment without any 429.

### 12.3 Paired ranking metrics
Production and Preview returned the same 20 candidate identities in every one of the ten relevance query rows (10/10 matched pools). The ranking changes therefore reflect the enriched lexical inputs and reordering, not a change in candidate retrieval.

| Query | Metric | Production baseline | EFetch Preview |
|---|---|---:|---:|
| Broad | Recall@20 | 5/19 (26.32%) | 5/19 (26.32%) |
| Broad | MRR@20 macro | 0.2952 | 0.3429 |
| Broad | MAP@20 macro | 0.0988 | 0.0931 |
| Focused | Recall@20 | 3/19 (15.79%) | 3/19 (15.79%) |
| Focused | MRR@20 macro | 0.1139 | 0.1682 |
| Focused | MAP@20 macro | 0.0294 | 0.0411 |

These metrics reproduce the earlier paired Preview result. MRR is higher for both broad and focused queries, while broad MAP is slightly lower and focused MAP is higher. Recall@20 remains unchanged because the same candidates are being reranked. The evidence supports a metadata-coverage improvement and a real ordering change, not a universal relevance-quality improvement.

### 12.4 Full run status and outstanding limitations
- Regression: 222/222 passed — [run 52576186677](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/52576186677).
- Live provider smoke: 4/4 passed and Preview PubMed EFetch smoke 1/1 passed — [run 52576186659](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/52576186659).
- Browser E2E: success — [run 52576186877](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/52576186877).
- Retrieval pair: production baseline 80/80 provider rows completed; PubMed Preview 20/20 rows completed — [run 52576186668](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/52576186668).
- The production baseline report's All-source combined rows were 15/20 completed and 5/20 incomplete. The provider-specific rows were complete, but those five combined rows must not be presented as successful All-source measurements.
- Reference set v1.0.2 remains provisional with reviewer decisions pending. The results are descriptive known-item metrics, not human-rated relevance or clinical evidence-quality assessment.
- PubMed Preview was validated without copying production secrets. OpenAlex's branch-specific metadata selection still requires separate Preview validation with safely provisioned credentials.
- Production Worker remains version #52 at 100% traffic. No production Worker or Pages deployment occurred. The Preview hostname was disabled again after the benchmark.

**Decision: keep PR #61 OPEN / DRAFT. Do not merge or deploy yet.** PubMed EFetch is now technically validated in Preview, metadata coverage is materially improved, chronological sorting avoids unnecessary EFetch calls, and the quota-overlap issue is resolved in the benchmark workflow. Ranking impact remains mixed and requires human-rated validation plus a completed reference-set adjudication before release.


## 13. Frontend-visible All-source pagination benchmark — 30 December 2026

### 13.1 Why the benchmark policy changed

The previous follow-up benchmark (run #75) marked five of 20 All-source year-desc rows incomplete because it evaluated only each provider's initial HTTP response page. This did not match the application's actual first-visible-page behavior. The frontend waits for OpenAlex, PubMed, and Europe PMC to contribute up to 20 unique year-valid candidates, following cursors when needed or stopping when a source is exhausted or fails. DOAJ year-desc is intentionally different: the UI uses one bounded candidate window of up to 100 records and sorts it locally. The previous five incomplete labels therefore reflected an overly narrow benchmark window, not provider query errors.

The runner now mirrors these frontend-visible candidate windows and explicitly records both each provider's initial response count and the candidate count used in the combined page. Pagination errors or runner caps remain incomplete; an unexhausted OpenAlex/PubMed/Europe PMC provider with fewer than 20 visible year-valid candidates also remains incomplete. DOAJ's 100-record year-desc window remains a documented application limitation.

### 13.2 Run #81 production-baseline result

- Commit: `54abbb33eb4efa9ddea09dece0c5fb778f74cce5`.
- Workflow: [run #81 — known-item retrieval pilot](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/52579820551).
- Production artifact: `18168258514`, schema `1.9.0`, generated `2026-12-29T17:58:02.530Z`.
- Provider-specific rows: **80/80 completed**, with no provider errors or incomplete rows.
- Combined All-source rows: **20/20 completed**, with no provider errors or incomplete rows.

| All-source sort mode | Query type | Retrieved positive references | Eligible / assessable | Recall@20 |
|---|---|---:|---:|---:|
| year-desc | Broad | 0 | 19 / 19 | 0.00% |
| year-desc | Focused | 0 | 19 / 19 | 0.00% |
| relevance | Broad | 1 | 19 / 19 | 5.26% |
| relevance | Focused | 2 | 19 / 19 | 10.53% |

Provider-specific known-item results (descriptive; not a quality score):

| Provider | Year-desc broad | Year-desc focused | Relevance broad | Relevance focused |
|---|---:|---:|---:|---:|
| OpenAlex | 0/19 | 0/19 | 1/19 | 1/19 |
| PubMed | 1/19 | 0/19 | 5/19 | 3/19 |
| Europe PMC | 0/19 | 1/19 | 0/19 | 1/19 |
| DOAJ | 0/3 | 0/3 | 0/3 | 0/3 |

For all ten All-source year-desc queries, the visible top 20 candidates were from publication year **2026**. None of the 19 known positive references appeared in those twenty results. This is a finding about the current newest-first page for this benchmark and date; it does not imply that relevant evidence does not exist, nor that the sources failed. The known reference set contains older publications, while the newest-first query returns the latest 2026 candidates. It is not a comparison of relevance quality.

For the ten relevance queries, the provider candidate counts used by the benchmark matched the initial provider-response counts; no cursor follow-up changed the relevance candidate pools in this run. The All-source union contained enough candidates to complete each visible 20-record page. The year-desc path did need cursor follow-up to fill some initial PubMed responses that contained only 15, 18, or 19 valid-year candidates.

### 13.3 PubMed Preview status on the same workflow

The second job in run #81 also concluded with a green GitHub Actions job status, but the uploaded diagnostic report must **not** be described as a successful Preview benchmark:

- Preview artifact: `18170691081`.
- All **20/20 PubMed provider rows were errors**.
- The error was Cloudflare **1042 / `workers_dev_script_not_found`** for the isolated hostname `pr-61-pubmed-efetch-20261230-researchmate-api.baliemmm.workers.dev`.
- No PubMed EFetch request reached the Preview Worker in this run; there are no valid retrieval or metadata-coverage scores in this artifact.
- The workflow runner intentionally uploads partial reports and exits zero when a report is partial, so the job's `success` conclusion only confirms that the report was generated/uploaded. It is not evidence that the provider test passed.

A previous run (#75) did successfully exercise PubMed EFetch in Preview and reported 200/200 PMID matches, 198 abstracts, and 191 MeSH-bearing records. That is historical evidence for that earlier Preview deployment, not a current validation of the Preview hostname or the latest PR HEAD. The latest Preview job must preflight the deployment and verify that all 20 PubMed rows completed before the job is treated as validated.

### 13.4 Current interpretation and release gates

- The production baseline now has a complete, frontend-aligned visible first page for all 20 All-source query/sort combinations. The five previous year-desc incomplete labels are superseded by run #81.
- The zero year-desc recall reflects the newest-first 2026 results and the age of this provisional known-item set. It does not mean the retrieval system returned no articles: each row returned a 20-record visible page.
- Relevance Recall@20 remains low (1/19 broad and 2/19 focused All-source). The sample is small, reference eligibility is provisional, and no human-rated precision assessment exists. Do not claim validated relevance quality.
- PubMed EFetch has historical isolated-Preview evidence from run #75, but current Preview provisioning is absent (Error 1042). Re-provision a dedicated isolated Worker Preview and repeat the 20-row test before claiming current branch validation.
- OpenAlex branch-specific `abstract_inverted_index` / `keywords` metadata selection remains to be tested on an isolated Preview with a separately and securely provisioned credential.
- Reference set v1.0.2 remains provisional with reviewer adjudication pending.
- Production Worker remains **#52 at 100% traffic**. No production Worker or Pages deployment occurred.

**Decision: keep PR #61 OPEN / DRAFT. Do not merge or deploy.** The corrected All-source benchmark is complete and more faithful to the frontend, but evidence quality is not validated, the current PubMed Preview is unavailable, OpenAlex branch metadata is not validated, and the reference set has not been adjudicated.


## 14. Short clinical subtype markers and current Draft CI gate — 30 December 2026

### 14.1 Scoring edge case identified

A final scorer audit found that generic stop-word and minimum-token-length handling could discard clinically meaningful one-character or numeric qualifiers. Examples include:

- `vitamin A` versus `vitamin D`
- `type 1 diabetes` versus `type 2 diabetes`
- `HIV-1` versus `HIV-2`
- `T-cell` versus `B-cell`
- `IL-6` versus `IL-10`
- `CD-4` versus `CD-8`

The query engine already preserved some of these qualifiers during expansion, but the lexical scorer's generic token filter could still drop them. This risks making records with neighboring subtype labels score too similarly.

### 14.2 Code and regression coverage added

- `article-relevance.mjs` now extracts short clinical marker phrases in context and scores the complete marker phrase against title, keyword, and abstract fields, using the same field weights as other lexical features.
- `tests/article-relevance.test.mjs` adds contrastive cases for vitamin A/D, type 1/2, HIV-1/2, T/B-cell, and IL-6/10.
- `docs/docs/USER_GUIDE.md` describes this behavior and explicitly frames it as lexical disambiguation, not clinical concept validation.

These changes address a scoring failure mode but are **not yet CI-validated**. The most recent fully completed regression/browser/provider validation preceded this marker change.

### 14.3 Current repository status

- Latest PR HEAD: `bce1600b801b3c0d10a5bd025b466c35695aa607` (documentation-only follow-up after the marker-scoring code/tests).
- PR #61 remains **OPEN / DRAFT**, not merged.
- User-configured workflow gates require the `ready_for_review` PR event and a non-Draft PR before audit tests, browser E2E, live provider smoke, and retrieval pilot jobs execute. Runs on the current Draft HEAD were intentionally skipped.
- Latest fully completed validation before the marker change: HEAD `fde96d3d77f0613595bc106890fbb178bee7db3d`, regression 226/226, provider smoke 4/4, Browser E2E 8/8. Preview EFetch live validation was skipped because the isolated hostname was unavailable.
- Local validation was not possible in this session because the repository could not be cloned from GitHub in the execution environment. No claim of local test success is made.

### 14.4 Required next validation

When PR #61 is deliberately marked Ready for review, run the gated workflows on the latest HEAD and verify:
1. The new short-clinical-marker contrastive tests pass.
2. The complete regression suite and Browser E2E pass.
3. Provider compatibility smoke passes, while Preview EFetch remains honestly skipped unless the dedicated Worker is re-provisioned.
4. The retrieval benchmark reproduces the completed frontend-visible All-source baseline.
5. If Preview is re-provisioned, all 20 PubMed rows complete, 200/200 PMID match and enrich, and chronological rows explicitly skip EFetch.

**Release decision remains unchanged: do not merge or deploy.** The scorer edge case has a code/test proposal but awaits CI; PubMed Preview remains unavailable; OpenAlex branch metadata and reference-set adjudication are outstanding.
