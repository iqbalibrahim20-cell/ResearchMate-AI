# Provider presence audit — CLIN-15 to CLIN-17

- Candidate set: `RESEARCHMATE-REFERENCE-CANDIDATES-CLIN-15-17`
- Candidate set version: `0.1.0`
- References audited: 15
- Audit run: [GitHub Actions run 48465158033](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48465158033)
- Audit timestamp: 2026-12-10 03:35:20 UTC
- Audit artifact: `proposed-reference-candidate-presence-clin-15-17`

## Summary

| Provider | Present | Absent | Uncertain | Not assessed |
|---|---:|---:|---:|---:|
| OpenAlex | 15 | 0 | 0 | 0 |
| PubMed | 15 | 0 | 0 | 0 |
| Europe PMC | 15 | 0 | 0 | 0 |
| DOAJ | 1 | 14 | 0 | 0 |

## DOAJ detail

DOAJ exact-DOI presence was confirmed for **CLIN-16-C03** (Yan et al., individualized nutritional support in post-stroke dysphagia; DOI 10.3389/fnut.2022.843945). Fourteen other DOI lookups returned zero DOAJ records; these are `absent` **from DOAJ only**. All 15 candidate references were found in OpenAlex, PubMed and Europe PMC with matching identifiers/title in this audit.

## Method and limits

This is exact-identifier provider-index presence, not query retrieval success or evidence quality. A DOAJ `absent` label does not mean the article is invalid, non-scholarly or unavailable through other providers. Reviewer 1, Reviewer 2 and final adjudication for all 15 proposals remain `pending`; this audit does not change relevance or inclusion status.

The candidate JSON/CSV preserve the nomination-time provider state (`not_assessed`). This report is the separate dated snapshot of the later provider audit; no candidate was moved into the active reference set or retrieval denominator.
