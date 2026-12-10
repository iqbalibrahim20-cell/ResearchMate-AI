# Provider presence audit — NUTR-12 to NUTR-14

- Candidate set: `RESEARCHMATE-REFERENCE-CANDIDATES-NUTR-12-14`
- Candidate set version: `0.1.0`
- References audited: 15
- Audit run: [GitHub Actions run 48463398635](https://github.com/iqbalibrahim20-cell/ResearchMate-AI/actions/runs/48463398635)
- Audit timestamp: 2026-12-10 03:23:56 UTC
- Audit artifact: `proposed-reference-candidate-presence-nutr-12-14`

## Summary

| Provider | Present | Absent | Uncertain | Not assessed |
|---|---:|---:|---:|---:|
| OpenAlex | 15 | 0 | 0 | 0 |
| PubMed | 14 | 0 | 1 | 0 |
| Europe PMC | 13 | 0 | 2 | 0 |
| DOAJ | 3 | 11 | 1 | 0 |

## Exceptions requiring manual identity review

- **NUTR-12-C01 — WHO complementary-feeding guideline (PMID 37871145):** OpenAlex matched PMID and title. PubMed returned the requested PMID but did not return title/DOI metadata in the audit response, so identity remains `uncertain` pending manual inspection of the record. No DOI is assigned to this source in the candidate file. DOAJ title/year lookup returned zero; because there is no strong DOI, this cannot establish absence and remains `uncertain`.
- **NUTR-12-C05 — Europe PMC:** exact PMID lookup request timed out. Status remains `uncertain`, not absent.
- **NUTR-13-C03 — Europe PMC:** exact PMID lookup request timed out. Status remains `uncertain`, not absent.

## Interpreting DOAJ results

DOAJ exact-DOI presence was confirmed for 3 candidates (NUTR-12-C04, NUTR-13-C04, NUTR-14-C02). Eleven exact-DOI lookups returned zero DOAJ article records and are marked `absent` **from the DOAJ index only**. This is not evidence that the articles do not exist, are not scholarly, or cannot be retrieved from PubMed, OpenAlex, Europe PMC or publisher websites.

## Method and limits

This is an exact-identifier provider-index presence audit, not a search-query recall test, citation validation, relevance adjudication, risk-of-bias assessment or evidence-certainty rating. `Uncertain` includes provider timeouts and incomplete identity metadata; it is not counted as a miss. Reviewer 1, Reviewer 2 and final adjudication for all 15 proposals remain `pending`. No candidate was added to the active reference set or retrieval denominator.

The JSON/CSV candidate files preserve the nomination-time state (`not_assessed`) so the proposed candidate record is not silently rewritten by a later provider check. This report is the dated provider-audit snapshot.
