# ResearchMate AI — User Guide

**Source build documented:** `2026.12.11-r18` (PR #61 candidate; not deployed). **GitHub Pages main-branch source:** build label `2026.12.11-r16` (source rechecked 30 December; live deployment status not independently revalidated). **Cloudflare production Worker:** version `#52`, 100% traffic, deployed 9 December 2026 at 04:19 UTC and rechecked through the Cloudflare API on 30 December 2026.

This guide explains what the current application does, how to search, and how to interpret its results and warnings. ResearchMate is a discovery and metadata-tracing aid; it is not a systematic-review platform, an evidence-grading tool, or a substitute for reading the original article.

## 1. Open the application

Use the published application:

https://iqbalibrahim20-cell.github.io/ResearchMate-AI/

Check the build label in the page footer. The source code in GitHub `main` and the deployed GitHub Pages site may not update at exactly the same moment.

## 2. Choose what to search

The application has two search modes:

### Article search

Use this to find publication records. You can select an individual source or search across the available article sources:

- OpenAlex
- PubMed
- Europe PMC
- DOAJ

The combined option queries the selected article sources and merges their returned records. It does not search every scholarly database in existence.

### Journal search

Use this to look up journal metadata by journal name or ISSN. This mode uses:

- Crossref journal metadata
- DOAJ journal directory metadata

Journal search is distinct from article search. Crossref is an auxiliary metadata service in this application, not a fifth article-search source. Cross-source journal deduplication uses any shared normalized print/electronic ISSN. When one record lacks an ISSN, title and publisher are used as conservative fallback evidence; records with different known ISSNs are kept separate.

## 3. Build a useful search query

Start with the main concepts in the research question. The query parser supports:

- `AND` or `dan`: both concepts are required.
- `OR` or `atau`: either alternative can match.
- `NOT` or `bukan`: excludes the term or group on the right.
- Nested parentheses, for example `hypertension AND (pregnancy OR diabetes)`.
- Quoted phrases, which are searched as phrases.

Operator precedence is NOT first, then AND, then OR. For example, `A NOT B AND C` is interpreted as `(A NOT B) AND C`. Parentheses should be used to make the intended logic explicit and avoid relying on implicit precedence. For example:

`(hypertension OR diabetes) AND pregnancy`

means either hypertension or diabetes must be present together with pregnancy.

The parser requires explicit operators between independent clauses. If the syntax is malformed—for example, an unmatched parenthesis or an operator without a right-hand term—the application shows an error before sending database requests. A comma (,) or semicolon (;) outside quotation marks acts as AND; a slash surrounded by spaces acts as OR; plus acts as AND. Punctuation inside a quoted phrase remains literal. Use OR explicitly when either alternative may match, for example: `hypertension OR diabetes`.

### Limited predefined medical concepts

The current rule-based synonym map covers general hypertension, general diabetes mellitus, type 1 diabetes, type 2 diabetes, gestational diabetes, pregnancy-induced/gestational hypertension, and pre-eclampsia. These are separate mappings: gestational diabetes is not expanded as type 1 or type 2 diabetes, and type 1 is not expanded as type 2.

A remaining qualifier is retained. For example, `hypertension in pregnancy` becomes a hypertension concept AND pregnancy, not general hypertension alone. Unknown medical terms are searched as entered; ResearchMate does not invent a synonym set for them.

This is not a general clinical semantic engine. It does not automatically translate PICO/PECO into a validated search strategy, detect every synonym, or decide which study designs are relevant. The researcher remains responsible for developing and validating the strategy.

### Inspect the generated database queries

Before searching, review the query preview. It displays the source-specific core query for each selected database and includes a copy action. The preview reflects the shared parser used by the frontend and Worker.

The core query does not necessarily include every filter. Publication-year range, publication type, and open-access status may be sent as separate API filters. Record both the query text and the selected filters for a formal search log.

PubMed free-text terms are explicitly tagged to Title/Abstract, so ResearchMate does not silently depend on PubMed Automatic Term Mapping for free-text terms. Supported mapped concepts also add MeSH descriptors. The actual search fields and controlled vocabulary remain database-specific.

### Exact phrase

Enable the exact-phrase option when the entire input should be treated as one phrase. In this mode, Boolean words and parentheses are treated as literal phrase text rather than Boolean operators. The phrase is quoted using the search syntax supported by each database.

Exact phrase mode does not guarantee identical results across databases. For DOAJ, the local exact-phrase validation checks the title and each keyword entry independently; an abstract-only match does not pass this local check.
## 4. Use filters carefully

### Publication year

Set the year range based on the research question and protocol. Missing or invalid publication years may be excluded by local metadata validation.

### Publication type

This filter is source-dependent. DOAJ is excluded when a publication-type filter is selected because the article metadata used by this application does not provide a sufficiently reliable equivalent classification for all requested types.

The PubMed book-chapter option has a specific Bookshelf/PMC Bookshelf scope and should not be interpreted as a complete list of all book chapters from all publishers.

### Open access

The open-access filter follows the definition exposed by each selected database. These meanings are not interchangeable:

- PubMed's Free full text filter is not proof of an open reuse licence.
- DOAJ reflects a journal-level open-access directory status; it does not guarantee an individual article PDF or working full-text URL.
- OpenAlex and Europe PMC use their own article/location metadata.

Read the notice shown with the selected filters. A link check can report technical reachability, but does not confirm licence terms or evaluate the document.

### Sorting

- **Relevance:** in multi-source searches, ResearchMate uses Reciprocal Rank Fusion (RRF) based on the provider rank positions of records already loaded. This is an approximate combined order, not a universal relevance score.
- **Newest / oldest:** records returned by the selected sources are sorted locally by publication year. It is a candidate-based ordering, not a guarantee that every matching record in each database has been retrieved.

For DOAJ specifically, relevance mode is bounded at 1,000 records per query. Year sorting uses up to 100 initial candidates. These caps can affect which records are available for sorting. The selected publication-year interval is also included in the DOAJ article query and checked again against each returned record before display.

For Europe PMC, the API sort uses `FIRST_PDATE` (the first publication date, electronic or print). OpenAlex exposes publication year, while PubMed uses its publication-date rules. The combined result list is sorted locally by publication year, so this is not a guaranteed day-level chronological comparison across all databases.

If OpenAlex reports an upstream timeout (`meta.timed_out=true`), the application displays a warning that the returned results may be incomplete. Do not describe that search as exhaustive.

For exceptionally large PubMed searches, the Worker may divide a search into date and UID partitions. Best Match ordering within one partition cannot be treated as a global relevance order across every partition.

## 5. Understand result records

A combined result can contain metadata from more than one source. Inspect the source names and the source-specific record links, especially if any warning is displayed.

### Identity warnings

ResearchMate prioritizes DOI, PMID, PMCID, and OpenAlex Work ID when comparing records. It uses conservative fallback matching only when appropriate.

The application preserves all DOI, PMID, and PMCID candidates supplied in a provider record, rather than silently keeping only the first value. Conflicts within one raw source record can therefore trigger a warning as well as conflicts between databases.

If the application detects conflicting identifiers, conflicting title/year metadata, or an ambiguous identifier collision:

- it does not treat the combined record as a safe identity match;
- it withholds automatic DOI verification and automatic full-text enrichment;
- it preserves source-specific record links when available.

For Europe PMC full-text enrichment, all known overlapping strong identifiers must agree. A candidate with a conflicting DOI, PMID, or PMCID is rejected. A title/year fallback is allowed only when neither record has a strong identifier, and both title and year must match; missing year is not accepted. PMID lookups are scoped to the PubMed/MED source.

Open the individual source records and resolve the discrepancy before citing the article or using an identifier.

### Author and journal metadata variations

Author and journal variants are tracked separately from identity conflicts. Formatting differences may be harmless, while different names or author lists may need human review.

A metadata-variation warning is not, by itself, proof that the article identity is wrong. Compare the source records before deciding which metadata to use.

### Identifiers

- **DOI:** persistent identifier for a registered digital object.
- **PMID:** PubMed record identifier.
- **PMCID:** PubMed Central article identifier.
- **OpenAlex Work ID:** OpenAlex identifier for a scholarly work.

An identifier appearing in one result is not proof that every other identifier in the same merged record is correct. Pay attention to conflict warnings.

## 6. Interpret DOI verification correctly

The DOI verification action queries Crossref metadata.

A positive result means the returned Crossref DOI matched the DOI being checked and the returned title matched the article title after normalization. This is a metadata consistency check only.

It does not prove:

- that the article's findings are correct;
- that the journal is reputable;
- that the article has passed a particular peer-review standard;
- that the paper is not retracted or corrected;
- that the article supports the claim for which it is being cited.

A DOI not found in Crossref is not automatically invalid. Another DOI registration agency, such as DataCite, may manage the record.

## 7. Interpret full-text links and link checks

A source may provide a publisher page, repository page, HTML full text, or PDF link. ResearchMate only shows the links it can derive from supported source metadata and its own link-selection rules.

The link-check action reports a technical status such as reachable, authentication required, blocked, not found, timeout, or server error. It does not read the article and does not establish whether the full text supports a claim.

Always inspect the article itself, its publication status, and its licence terms.

## 8. Recommended workflow before citing a result

1. Open the original source record from the result.
2. Compare article title, author names/order, journal, year, DOI, PMID, and PMCID.
3. Resolve every identity warning before using the record as a citation.
4. Run DOI metadata verification where a DOI is available; interpret it only as a Crossref metadata check.
5. Check corrections, retractions, expressions of concern, and publication type through the source or publisher.
6. Read the abstract and, when relevant, the full text.
7. Confirm that the actual methods, population, outcomes, and results support the statement being cited.
8. Record the search date, source, query, filters, and any screening decisions when preparing a formal review.

## 9. How relevance ordering works (r18 candidate)

The r18 candidate introduces an experimental hybrid ranking for the `relevance` sort mode:

`hybrid score = 0.70 × lexical score + 0.30 × normalized RRF score`

The lexical component compares query concepts with article titles, indexed keywords, and abstracts when those fields are supplied by a provider. Current field weights are title 1.00, keywords 0.90, and abstract 0.72. The RRF component uses the original provider position and is normalized within the candidate pool. The lexical scorer also preserves short clinical subtype markers in context, such as vitamin A/D, type 1/2, HIV-1, IL-6, CD-4, and T/B-cell forms, instead of letting generic short-token filtering erase those distinctions. This is a lexical distinction only; it is not clinical concept validation.

This calculation changes candidate order only. It does not remove articles and is not a clinical relevance classifier, a study-design filter, a journal-quality score, or an appraisal of bias or certainty. The weights are experimental, not a validated optimum. Metadata availability differs by source. The currently deployed production Worker (`#52`, rechecked 30 December 2026) retrieves PubMed records through ESummary and does not enrich them with full abstracts or MeSH through EFetch. PR #61 adds optional EFetch enrichment for relevance sorting and has been tested on an isolated Worker Preview; it is not yet part of the live application. Until the PR is reviewed and deployed, production ranking therefore has less PubMed text metadata than the Preview candidate.

Validation report schema 1.9.0 stores the exact lexical inputs used for each candidate (title, title variants, abstract, and keywords) alongside the score components. This supports offline score reconstruction from the report artifact; it does not independently validate source metadata or the clinical suitability of the query.

The r18 source branch is not the live public build until it is reviewed, merged, and deployed. Check the build label shown in the application before relying on a documented feature.

## 10. Privacy and responsible use

Search terms are transmitted to external database services. Do not include patient-identifiable information, medical record numbers, dates of birth, confidential case details, credentials, or unpublished sensitive information in a search query.

ResearchMate is not a source of clinical advice and should not be used as the sole basis for patient-care decisions, research ethics decisions, or evidence certainty judgements.

## 11. Known limitations

- Search coverage is limited to the currently integrated services and the fields they expose.
- Database queries, filters, indexing, and metadata completeness differ.
- Combined relevance ordering is approximate and is based on records loaded so far.
- DOAJ relevance and year-sorted searches use bounded candidate windows.
- Journal discovery retrieves at most 10 initial candidates from Crossref and 10 from DOAJ; there is no pagination in the current version. Use ISSN and inspect the source directories directly when a journal is not shown.
- A missing field is not proof that the source record lacks that information; the API response may omit it.
- DOI verification and link checks do not equal content verification.
- The application does not automatically perform full-text critical appraisal, risk-of-bias assessment, certainty grading, or PRISMA-compliant systematic-review management.

For project scope and architecture, see the repository [README](../../README.md). For the longer verification framework, see [Reference Verification Guide](REFERENCE_VERIFICATION.md).
