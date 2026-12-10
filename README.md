# ResearchMate AI 🔬

**A traceable scientific literature discovery tool for early-stage research.**

ResearchMate AI helps students, researchers, and healthcare professionals discover scholarly records across multiple research databases, inspect source metadata, compare records, and follow links back to the originating services.

It is designed to support literature discovery and reference checking. It does **not** determine whether a study is methodologically sound, replace critical appraisal, or produce a complete systematic-review search strategy.

## Application

- **Live application:** https://iqbalibrahim20-cell.github.io/ResearchMate-AI/
- **Repository:** https://github.com/iqbalibrahim20-cell/ResearchMate-AI
- **Current application build:** `2026.12.10-r15` (GitHub Pages UI build; Cloudflare Worker is deployed separately and was not changed by the r15 frontend release)
- **Project status:** Working prototype under active validation

The version shown in the repository describes the current source code. A GitHub Pages deployment can lag behind a merge; confirm the deployed page and its footer before relying on a new build.

## What is currently implemented

### 1. Article discovery

Article search currently integrates four scholarly sources:

| Source | Role in ResearchMate | Search coverage used by the application |
|---|---|---|
| [OpenAlex](https://openalex.org/) | Scholarly works discovery and metadata | Title, abstract, and keywords through OpenAlex search |
| [PubMed](https://pubmed.ncbi.nlm.nih.gov/) | Biomedical and life-sciences literature | Title/Abstract query logic and mapped MeSH terms for supported concepts, through NCBI E-utilities |
| [Europe PMC](https://europepmc.org/) | Biomedical and life-sciences literature | Title and abstract |
| [DOAJ](https://doaj.org/) | Articles from journals listed in the Directory of Open Access Journals | Article title and keywords |

Users can search a selected source or combine the available article-search sources. Results are retrieved from the source services; a record appearing in ResearchMate is not an endorsement of its quality.

**Validation-only reference set:** The known-item articles linked below are used only to test retrieval. They are not a whitelist or limit on live searches. The application can return any matching records supplied by the selected databases, subject to their API coverage, query behavior, filters, pagination, and retrieval limits.

### 2. Query interpretation

ResearchMate uses one shared, rule-based query parser in the frontend and Cloudflare Worker. It supports:

- `AND` / `dan`: both sides are required.
- `OR` / `atau`: either side can match.
- `NOT` / `bukan`: exclude the term or group on the right.
- Nested parentheses, for example `hypertension AND (pregnancy OR diabetes)`.
- Explicit quoted phrases. The exact-phrase control treats the entire input as one phrase rather than interpreting its Boolean operators.

The parser applies NOT before AND before OR and preserves explicit parentheses. For example, `A NOT B AND C` is interpreted as `(A NOT B) AND C`; use parentheses to make a different intention explicit. Unsupported or malformed Boolean syntax is rejected before database requests; it is not silently flattened. Commas/semicolons are treated as AND separators, a spaced slash as OR, and plus as AND. For multiword concepts, the parser retains meaningful clinical qualifiers while omitting common grammatical stop words from non-exact free-text terms. Common research phrases such as `in vitro` are preserved.

The current medical synonym map is deliberately limited to:
- General hypertension.
- General/unspecified diabetes mellitus.
- Type 1 diabetes.
- Type 2 diabetes.
- Gestational diabetes.
- Pregnancy-induced / gestational hypertension.
- Pre-eclampsia.

PubMed receives Title/Abstract field tags for free-text terms, so the application does not depend on PubMed Automatic Term Mapping for those terms. Supported mapped concepts also receive their relevant MeSH descriptor. Unrecognized concepts are not expanded into invented clinical synonyms.

The query preview displays the database-specific core query generated for each selected source and provides a copy action. Year, publication-type, and access filters may be additional API parameters rather than part of that core query. Query syntax, searchable fields, controlled vocabulary, indexing, and matching behavior still differ by database; the four searches are not guaranteed to be equivalent.

This is a transparent lexical rule engine, not a clinical semantic model. It does not automatically infer PICO/PECO, determine study design, identify all relevant synonyms, or build a validated systematic-review search strategy.
### 3. Filters and sorting

Available controls include publication-year range, publication type where supported, an open-access filter, exact-phrase mode, and sorting by relevance or publication year.

Important source-specific behavior:

- DOAJ is excluded when a publication-type filter is selected because the article metadata used here does not support a reliable equivalent classification for all requested types.
- The PubMed free-full-text filter is not the same as confirming an open licence or reuse permission.
- DOAJ's open-access status describes the journal's directory status; it does not prove that every individual article has a working full-text or PDF link.
- Exact DOI/PMID lookup routes supported by a source can bypass general search filters so that a record is not hidden by an unrelated year, type, or access filter. The interface explains this behavior.
- The exact-phrase check for DOAJ validates the article title and individual keyword entries, matching the fields used in its query.

### 4. Cross-database deduplication and metadata warnings

ResearchMate prioritizes strong identifiers when comparing records:

- DOI
- PMID
- PMCID
- OpenAlex Work ID

A conservative title/year fallback may be used when appropriate. Records are not automatically merged when strong identifiers point to conflicting records. Ambiguous identifier keys are not reused as if they were reliable matches.

The application retains provenance for important identity fields and reports conflicting values with their source names. It also tracks author and journal metadata variations separately. A difference in author or journal formatting is not automatically treated as proof that two article records have different identities.

When an article has an identity conflict, automatic DOI verification and automatic full-text enrichment are withheld. Source-specific record links remain available so the user can inspect the records independently.

### 5. DOI metadata check

The DOI action requests metadata from [Crossref](https://www.crossref.org/). It checks whether Crossref returns the same DOI and compares the returned title with the article title after normalization.

This is a **Crossref metadata consistency check**, not a judgement of article quality, peer review, research validity, or whether a cited claim is supported. A DOI missing from Crossref is not necessarily invalid: DOI records may be managed by another registration agency, such as DataCite.

Crossref is not used as one of the article-discovery search sources. It is used for DOI metadata checks and journal metadata discovery.

### 6. Full-text links and link checks

The application can display full-text or PDF links supplied by supported source metadata, including Europe PMC, OpenAlex, and eligible DOAJ article links.

A link check reports the technical response or reachability status returned by the link-check service. A reachable URL does **not** mean ResearchMate has read the document, confirmed its contents, checked the licence, or established that it supports a particular scientific claim. A link may also require login or institutional access.

### 7. Journal discovery

The journal-search mode queries Crossref and DOAJ journal metadata and combines likely matches using available ISSN or normalized-title information.

Crossref journal metadata and DOAJ directory records have different purposes. A Crossref record is not an accreditation or quality endorsement; a DOAJ listing is a directory status, not a substitute for evaluating editorial policies and the journal itself.

## Important limitations

ResearchMate is a literature-discovery aid, not a systematic-review platform or an evidence-grading system.

1. **Database coverage is not exhaustive.** The application only searches its currently integrated services and the fields/records they expose.
2. **Queries differ by database.** Boolean interpretation, controlled vocabulary, field coverage, indexing delays, and matching rules are source-specific.
3. **Relevance is approximate.** In combined relevance mode, Reciprocal Rank Fusion compares provider ranks among records loaded by the application. It is not a universal ranking across all records in each database.
4. **Year sorting is candidate-based.** Results are sorted locally from records retrieved for the search, not from a guaranteed complete export of every matching publication.
5. **DOAJ has bounded result windows in this implementation.** Relevance mode is limited to 1,000 records per query; year-sorted mode uses up to the first 100 candidates. The interface displays these limitations when applicable.
6. **Large PubMed searches may be partitioned.** When a query is divided into multiple date/UID partitions, Best Match ordering within each partition does not establish a globally comparable relevance order across all partitions.
7. **Metadata can be incomplete or inconsistent.** Missing author, year, journal, abstract, or identifier information must be checked against the original record.
8. **DOI registration is not scientific validation.** A DOI can resolve and still point to an incorrect citation, a retracted article, or evidence that does not support the intended claim.
9. **Link reachability is not full-text appraisal.** ResearchMate does not infer the contents or scientific meaning of a PDF merely because a link can be opened.
10. **Search output is not a reproducible systematic-search record by itself.** For a systematic review, users must develop, document, test, and report database-specific search strategies, dates, fields, limits, deduplication methods, and screening decisions independently.

11. **Query expansion is intentionally limited.** The rule map covers selected hypertension, diabetes, pregnancy-related hypertension, and pre-eclampsia concepts; it is not a general medical ontology and does not automatically construct PICO/PECO strategies.
12. **Upstream timeouts can make a search incomplete.** When OpenAlex reports `meta.timed_out=true`, ResearchMate displays a warning that the returned records may be incomplete.
13. **Publication-date semantics differ.** Europe PMC sorts by first publication date (electronic or print); OpenAlex exposes publication year and PubMed uses its publication-date rules. Combined newest/oldest sorting is finally compared at publication-year level, not guaranteed to be an exact cross-database day-level chronology.
14. **Journal discovery is a bounded first-page lookup.** It currently retrieves at most 10 initial records from Crossref and 10 from DOAJ, without pagination. A journal not shown in the combined list is not necessarily absent from either directory.

## Responsible use and privacy

Search terms are sent to the relevant external database services. Do not place patient names, medical record numbers, dates of birth, identifiable case details, confidential clinical information, passwords, or unpublished sensitive data in search queries.

Always inspect the original database or publisher record before citing an article. Check corrections, retractions, publication type, author order, journal, year, DOI, and the relationship between the article and the scientific claim being supported.

ResearchMate must not be used as the sole basis for clinical decisions, research ethics decisions, or claims about the certainty of evidence.

## Technical architecture

- **Frontend:** static HTML/CSS/JavaScript hosted through GitHub Pages.
- **Cloudflare Worker:** handles the application's OpenAlex and PubMed requests and Crossref DOI metadata checks; it keeps upstream credentials out of the public frontend and applies request controls.
- **Direct browser requests:** Europe PMC and DOAJ article queries are made from the frontend.
- **Journal discovery:** Crossref and DOAJ journal metadata APIs.
- **Link checking:** routed through the Worker for server-side URL checks.

The Worker is a separate deployment from the GitHub Pages frontend. Frontend-only changes do not automatically modify or redeploy the Worker.

- **Shared query engine:** `research-query-engine.mjs` is imported by both the browser frontend and the Cloudflare Worker so that query parsing and source translation use the same implementation.
- **Regression tests:** Node's built-in test runner covers query interpretation, source translation, coverage messaging, UI contracts, reference-set structure, retrieval ranking, and benchmark logic. The audit workflow also smoke-tests generated query acceptance against the upstream providers.
- **Browser end-to-end tests:** Playwright/Chromium serves the real static application locally and uses deterministic network fixtures to exercise search rendering, cursor pagination, provider retry, All-source deduplication, and a narrow mobile viewport. The tests are intentionally separate from live-provider and clinical validation tests.

## Documentation

- [User guide](docs/docs/USER_GUIDE.md)
- [Reference verification guide](docs/docs/REFERENCE_VERIFICATION.md)
- [Scientific validation protocol](docs/PANDUAN_VALIDASI_ILMIAH.md)
- [20-topic clinical query benchmark](validation/clinical-query-benchmark-v1.json)
- [Known-item reference articles for retrieval testing (20 references across 5 topics; provisional, not a search restriction)](validation/known-item-reference-set-v1.json)
- [Provider presence audit script](validation/audit-reference-presence.mjs)
- [Provider presence audit workflow](.github/workflows/known-item-presence-audit.yml)
- [First-page retrieval sort comparison results](validation/provider-retrieval-sort-comparison-2026-12-09.json)
- [Known-item first-page retrieval pilot](validation/run-known-item-retrieval.mjs)
- [First-page retrieval pilot workflow](.github/workflows/known-item-retrieval-pilot.yml)
- [Validation results template](validation/results-template.json)
- [Validation run instructions](validation/README.md)
- [Reference-set expansion and two-reviewer adjudication protocol](validation/reference-set-expansion-protocol.md)
- [Reference-set reviewer adjudication CSV template](validation/reference-set-adjudication-template.csv)
- [Latest known-item retrieval pilot report — run #14, schema 1.5.0](validation/reports/known-item-retrieval-pilot-run14-2026-12-10.md)
- [Browser end-to-end testing guide](docs/PENGUJIAN_BROWSER.md)
- [Browser E2E workflow](.github/workflows/browser-e2e.yml)
- [Archived early PubMed-only prototype page](docs/docs/index.html)

## Research integrity principles

1. Do not fabricate references, identifiers, metadata, or scientific findings.
2. Preserve a traceable route to the originating record.
3. Show uncertainty, missing information, and metadata conflicts instead of silently concealing them.
4. Do not equate database indexing, DOI registration, or link reachability with scientific quality.
5. Keep human appraisal and responsibility with the researcher.
6. Distinguish automated metadata checks from reading and evaluating the original evidence.

## Development status and roadmap

**Implemented in the current source:** multi-source article discovery, query interpretation, supported filters and sorting, cross-source deduplication, identity and metadata warnings, Crossref DOI metadata checks, link checks, and journal metadata discovery.

**Validation package status (2026-12-10):** the 20-topic clinical query benchmark remains available, while the provisional known-item reference set v1.0.2 currently contains 20 references across five topics. Pilot #14 (schema 1.5.0) completed with 80/80 provider-specific rows and 20 All-source rows (16 complete, four year-desc rows conservatively unscored). The report separates retrieved, not-retrieved, and unresolved identity cases. A protocol and two-reviewer CSV template are available for independent expansion to the remaining benchmark topics. No new articles are added to the reference set automatically; reviewer approval and independent bibliographic/relevance adjudication are still required.

**Automated test status:** the audit regression suite and live provider query smoke tests run on pull requests. A separate Playwright browser workflow now exercises real UI flows using deterministic API fixtures. These checks improve software-behavior assurance; they do not constitute validation of scientific relevance, systematic-review completeness, risk of bias, or clinical evidence quality.

**Further work:** review and freeze the known-item reference articles, verify their presence in each source, run the benchmark against each source and combined mode, review relevance and identity matching, then prioritize fixes based on observed retrieval errors. Continue broader source/reliability testing, usability testing, and additional sources only when their metadata and API behavior can be handled transparently.

## Disclaimer

ResearchMate AI is an educational and research-support project. It does not replace professional scientific supervision, peer review, research ethics approval, clinical judgement, or independent critical appraisal.

---

Built with curiosity, scientific integrity, and a commitment to traceable evidence.

Maintained by Iqbal Ibrahim.


The latest provider indexing audit is recorded in [validation/provider-presence-audit-2026-12-09.json](validation/provider-presence-audit-2026-12-09.json). It checks source indexing only; it is not a live-search retrieval score.


## Perbandingan sort: terbaru vs relevance

Workflow retrieval membandingkan `year-desc` (terbaru lebih dulu) dengan `relevance` (ranking relevansi provider) pada setiap query broad/focused. Ini membantu membedakan efek urutan tahun dari kemampuan pencarian menemukan artikel acuan. Semua denominator dan aturan DOI/PMID tetap sama; hasil dipisahkan per provider, sort mode, dan tipe query.
