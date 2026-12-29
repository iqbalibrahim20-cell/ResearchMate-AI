# Known-item retrieval pilot #26 — 11 December 2026

## Provenance

- GitHub Actions run: [Known-item first-page retrieval pilot #26](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48701932156)
- Run ID: `48701932156`
- Evaluated branch commit: `7d30d463130e32c7785245a5f3946e4ecf6a9960`
- Generated at: `2026-12-11T03:13:13.958Z`
- Report schema: `1.6.0`
- Endpoint: production ResearchMate Cloudflare Worker
- Reference set: provisional known-item reference set, 19 eligible positive references across five clinical nutrition topics.
- Page window: first 20 provider records; All-source deduplicates provider first pages and ranks the union.

This run evaluated the initial query-aware hybrid ranking before the later shared abstract/keyword metadata extraction work. The production Worker did not execute Worker changes from the PR branch, so the new OpenAlex `abstract_inverted_index` and `keywords` select fields were not part of this run.

## Execution status

GitHub Actions completed and uploaded the report artifact, but the benchmark report itself is **PARTIAL**. A successful workflow conclusion means that the runner completed and the artifact was produced; it does not mean every provider/query test completed.

Europe PMC returned HTTP 503 on three of five broad-query topics (`NUTR-03`, `NUTR-04`, `NUTR-05`) and four of five focused-query topics (`NUTR-01`, `NUTR-03`, `NUTR-04`, `NUTR-05`). The `NUTR-01` focused request timed out. These rows remain errors, not retrieval misses.

## Provider-specific relevance results

| Provider | Broad | Focused | Eligible references |
|---|---:|---:|---:|
| OpenAlex | 1/19 (5.3%) | 1/19 (5.3%) | 19 |
| PubMed | 4/19 (21.1%) | 2/19 (10.5%) | 19 |
| Europe PMC | Not scored — 3/5 errors | Not scored — 4/5 errors | 19 |
| DOAJ | 0/3 (0%) | 0/3 (0%) | 3 |

DOAJ has only three eligible positive references, so its provider-specific rates are descriptive and must not be used as a performance claim.

## All-source relevance results

| Query type | Completed cases | Provider-error cases | Overall retrieval rate |
|---|---:|---|---:|
| Broad | 2/5 | NUTR-03, NUTR-04, NUTR-05 | Not scored |
| Focused | 1/5 | NUTR-01, NUTR-03, NUTR-04, NUTR-05 | Not scored |

The two completed broad cases were:
- `NUTR-01`: 1/5 eligible references retrieved (`NUTR-01-R01`).
- `NUTR-02`: 0/3 eligible references retrieved.

The only completed focused case was `NUTR-02`: 0/3 eligible references retrieved.

Because one or more initial provider requests failed, no overall All-source rate is reported. The results from completed cases are shown only as case-level observations; they cannot substitute for the full five-topic denominator.

## Interpretation

1. This partial run does not establish that the hybrid ranker improves overall retrieval. It does not yield a complete All-source broad or focused score.
2. The Europe PMC 503 responses are availability failures. They are not evidence that the query strategy is poor, nor do they count as retrieval misses.
3. The completed case-level observations show that the known-item recall problem remains substantial. The ranking changes are not yet validated by human relevance ratings or a reviewer-adjudicated reference set.
4. The pilot tests first-page known-item retrieval, not exhaustive recall, precision, journal quality, risk of bias, or clinical evidence certainty.
5. Do not tune weights or claim a 100% relevance rate from this run. Re-run after provider availability is stable, and evaluate both recall@k and human-rated precision on the same frozen reference set.

## Artifact

The raw JSON report was uploaded as the `known-item-first-page-retrieval-pilot` artifact for run #26 (retention through 10 January 2027). This markdown summary preserves the key status and findings independently of that artifact's retention window.
