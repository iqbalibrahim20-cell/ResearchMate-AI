# ResearchMate AI — User Guide

**Frontend build documented:** `2026.12.09-r11`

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

Journal search is distinct from article search. Crossref is an auxiliary metadata service in this application, not a fifth article-search source.

## 3. Build a useful search query

Start with the central concepts in the research question. A query can include Boolean connectors:

- `AND` or `dan`: both concepts are required in the same query branch.
- `OR` or `atau`: either alternative can match.

The application groups recognized synonyms for some supported concepts. PubMed also receives mapped MeSH terms for concepts covered by its mapping rules. Unknown phrases are retained as entered; the application does not invent a synonym set for an unfamiliar term.

**Important:** the same user query is translated separately for each database. OpenAlex, PubMed, Europe PMC, and DOAJ do not search identical fields or use identical indexing. Read the query-interpretation preview before starting, and review the database-specific query when performing a formal review.

### Exact phrase

Enable the exact-phrase option when the literal phrase matters.

For DOAJ, the server query searches title and keyword fields, and the local validation checks the title and each keyword entry independently. An abstract-only match does not pass this local exact-phrase check. Do not assume that exact phrase means the same thing in every source.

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

For DOAJ specifically, relevance mode is bounded at 1,000 records per query. Year sorting uses up to 100 initial candidates. These caps can affect which records are available for sorting.

For exceptionally large PubMed searches, the Worker may divide a search into date and UID partitions. Best Match ordering within one partition cannot be treated as a global relevance order across every partition.

## 5. Understand result records

A combined result can contain metadata from more than one source. Inspect the source names and the source-specific record links, especially if any warning is displayed.

### Identity warnings

ResearchMate prioritizes DOI, PMID, PMCID, and OpenAlex Work ID when comparing records. It uses conservative fallback matching only when appropriate.

If the application detects conflicting identifiers, conflicting title/year metadata, or an ambiguous identifier collision:

- it does not treat the combined record as a safe identity match;
- it withholds automatic DOI verification and automatic full-text enrichment;
- it preserves source-specific record links when available.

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

## 9. Privacy and responsible use

Search terms are transmitted to external database services. Do not include patient-identifiable information, medical record numbers, dates of birth, confidential case details, credentials, or unpublished sensitive information in a search query.

ResearchMate is not a source of clinical advice and should not be used as the sole basis for patient-care decisions, research ethics decisions, or evidence certainty judgements.

## 10. Known limitations

- Search coverage is limited to the currently integrated services and the fields they expose.
- Database queries, filters, indexing, and metadata completeness differ.
- Combined relevance ordering is approximate and is based on records loaded so far.
- DOAJ relevance and year-sorted searches use bounded candidate windows.
- A missing field is not proof that the source record lacks that information; the API response may omit it.
- DOI verification and link checks do not equal content verification.
- The application does not automatically perform full-text critical appraisal, risk-of-bias assessment, certainty grading, or PRISMA-compliant systematic-review management.

For project scope and architecture, see the repository [README](../../README.md). For the longer verification framework, see [Reference Verification Guide](REFERENCE_VERIFICATION.md).
