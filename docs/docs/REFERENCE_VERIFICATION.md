# ResearchMate AI — Reference Verification Guide

**Framework updated:** 11 December 2026  
**Source build documented:** `2026.12.11-r18` (PR #61 candidate; not deployed). **GitHub Pages main-branch source:** build label `2026.12.11-r16` (source rechecked 30 December; live deployment status not independently revalidated). **Cloudflare production Worker:** version `#52`, 100% traffic, deployed 9 December 2026 at 04:19 UTC and rechecked through the Cloudflare API on 30 December 2026.

This guide describes a practical framework for checking scientific references. It also explains which checks the current ResearchMate application performs and what those checks do **not** establish.

ResearchMate can help locate source records, compare metadata, check a DOI against Crossref, and inspect technical link status. It does not complete every step in this guide automatically.

## 1. Why reference verification matters

A citation can look plausible and still contain errors:

- a publication may not exist;
- the title may be inaccurate;
- author names or author order may be wrong;
- the publication year or journal may be incorrect;
- a DOI may point to another publication;
- an article may have a correction, retraction, or expression of concern;
- a real publication may not support the statement for which it is cited.

A reference should not be accepted merely because an AI system produced it confidently or because one identifier resolves.

## 2. Three levels of verification

### Level 1 — Existence and source-record verification

Determine whether a publication record can be located in an identifiable scholarly source.

Check:

- whether the publication record exists;
- whether the title or identifier retrieves the intended record;
- whether the source is the original article, a correction, a retraction, a preprint, or another publication type;
- whether source-specific records point to the same publication.

A record returned by PubMed, OpenAlex, Europe PMC, or DOAJ is evidence that the source contains a record. It is not a scientific quality endorsement.

### Level 2 — Bibliographic metadata verification

Compare the citation with one or more traceable source records.

Check:

- article title;
- author names and order;
- publication year and date;
- journal or book title;
- volume, issue, pages, or article number;
- DOI;
- PMID or PMCID when available;
- publication type;
- correction, retraction, or other publication-status notices.

Record differences instead of silently choosing a value. Some differences are harmless formatting variants; others may indicate that two records have been incorrectly combined.

### Level 3 — Evidence and claim verification

Determine whether the publication supports the statement being cited.

Check:

- whether the abstract and, when necessary, the full text support the claim;
- whether the study design is suitable for the question;
- whether the population, intervention/exposure, comparator, and outcomes match the intended context;
- whether effect estimates and uncertainty are represented accurately;
- whether limitations, bias, conflicts of interest, or conflicting findings are relevant;
- whether the study is current enough for the claim.

A valid bibliographic record does not prove that the paper supports a scientific claim. This level requires reading and critical appraisal by the researcher.

## 3. What ResearchMate currently checks

### 3.1 Source records and cross-database identity

The current application searches OpenAlex, PubMed, Europe PMC, and DOAJ for article records. Crossref is used for DOI metadata checking and journal metadata discovery, not as an article-search source in the application.

When combining results, ResearchMate prioritizes DOI, PMID, PMCID, and OpenAlex Work ID. A conservative title/year fallback may be used when appropriate.

The application retains DOI, PMID, and PMCID candidates from the raw provider record as well as identifier values contributed by other databases. It can therefore detect conflicts within one source record, not only conflicts that appear after cross-database merging. Conflicting identifier or title/year values are displayed with their source provenance.

If an identity conflict or ambiguous identifier collision is present, it withholds automatic DOI verification and automatic full-text enrichment and provides source-specific record links where available.

For Europe PMC full-text enrichment, a candidate must share a strong identifier with the article, and any other strong identifier present on both records must agree. PMID lookup is scoped to `SRC:MED`. Title/year fallback is used only if neither record contains a strong identifier, and both the normalized title and publication year must match. A missing year or a known identifier disagreement is not accepted as a match. The application does not attach a PMCID or full-text link from a rejected candidate.

**How to act on a warning:** open each source record independently. Do not assume that a DOI, PMID, PMCID, or full-text URL from a conflicted aggregate belongs to the same article until the discrepancy is resolved.

### 3.2 Author and journal metadata variations

ResearchMate also stores author and journal metadata variants separately from identity-critical fields.

A difference in punctuation, capitalization, diacritics, or spacing may be a formatting difference. The application normalizes some of these features before deciding whether a variation warning is needed. Other differences remain visible with the names of the sources that supplied them.

These warnings are prompts for manual comparison. They are **not automatic identity-conflict findings** and do not by themselves prove that records describe different articles. Conversely, the absence of a warning is not proof that every author or journal field is complete or correct.

### 3.3 DOI metadata check through Crossref

When the user invokes DOI verification, ResearchMate requests the DOI record from Crossref. It checks that:

1. Crossref returned a metadata record;
2. the DOI returned by Crossref matches the DOI being checked; and
3. the returned title matches the article title after normalization.

A positive result means the DOI and title were consistent with the Crossref metadata response at the time of checking.

It does **not** confirm peer-review quality, journal reputation, study validity, publication status, the contents of the paper, or support for a scientific claim.

If Crossref does not return the DOI, do not automatically label the DOI invalid or the publication fabricated. DOI records may be managed by other registration agencies, including DataCite. Search the DOI through `https://doi.org/` and the relevant registration agency or publisher when needed.

### 3.4 Full-text links and technical link status

ResearchMate can display links found in supported metadata, including eligible links from Europe PMC, OpenAlex, and DOAJ.

The link checker reports a technical outcome such as reachable, authentication required, blocked, not found, rate-limited, server error, redirect unresolved, timeout, or connection failure.

A technically reachable link does not establish:

- that the document is a complete article rather than an abstract or landing page;
- that the user has permission to reuse the content;
- that ResearchMate has read or understood the document;
- that the article supports the intended claim.

The researcher must open and inspect the document and check its licence and content.

### 3.5 Open-access meaning

Do not treat all open-access indicators as interchangeable:

- DOAJ represents a journal's listing/status in an open-access journal directory. It does not guarantee that every article has a currently reachable full-text or PDF link.
- PubMed's Free full text filter is an access category in PubMed; it is not, by itself, confirmation of an open licence or reuse permission.
- OpenAlex and Europe PMC expose their own article or location metadata.
- A link that responds technically may still require login, institutional access, or payment, and reachability does not determine licence terms.

Always inspect the publisher or repository page for the licence that applies to the specific article.

### 3.6 Query interpretation and traceability

The application uses one shared, rule-based query engine in the browser and Cloudflare Worker. It supports nested parentheses, AND, OR, and binary NOT exclusion; malformed expressions are rejected rather than silently flattened. PubMed free-text clauses are field-tagged to Title/Abstract, while selected concepts add a mapped MeSH descriptor. This prevents automatic reliance on PubMed Automatic Term Mapping for the application's free-text terms.

The rule map is limited to selected hypertension, diabetes, gestational diabetes, pregnancy-induced hypertension, and pre-eclampsia concepts. It is not a comprehensive medical ontology and does not automatically infer PICO/PECO or generate a validated systematic-review strategy. The query preview shows each database's generated core query; additional filters such as year, publication type, and open-access status may be sent separately.

Search query semantics and fields differ across sources. A generated query is a reproducibility aid, not evidence that every database searched an identical information space.

### 3.7 Relevance ranking is not reference verification

The r18 candidate uses an experimental hybrid score to order search candidates: `0.70 × lexical score + 0.30 × normalized RRF score`. The lexical component compares the query with title, keyword, and abstract fields, when available. Pilot schema 1.9.0 stores the exact scoring inputs (title, title variants, abstract, and keywords) as well as each numerical score component, so a reviewer can recompute the score from the artifact. This is computational reproducibility of the ranking calculation, not independent confirmation that the source metadata or the clinical relevance judgement is correct.

A high score does not confirm that an article is methodologically sound, applicable to the target population, free of bias, or supportive of a manuscript claim. A low score does not prove irrelevance; missing abstracts or keywords can lower the score even when a publication is suitable. The score must not replace independent screening, bibliographic verification, or critical appraisal.

Metadata coverage is provider-dependent. The production Worker (`#52`, rechecked 30 December 2026) uses PubMed ESummary and does not enrich records with full abstracts or MeSH through EFetch. PR #61 adds optional EFetch enrichment for relevance sorting; this has been validated against an isolated Worker Preview but is not deployed to production. Any ranking comparison must disclose this difference in metadata coverage.

## 4. Recommended source services

### 4.1 Crossref

Website: https://www.crossref.org/  
REST API: https://api.crossref.org/

Crossref supplies bibliographic metadata deposited for works whose DOIs are registered through Crossref. It is useful for DOI metadata comparison and journal metadata discovery.

Example DOI lookup:

`https://api.crossref.org/works/{DOI}`

A missing Crossref record does not prove that a DOI is invalid. Not every DOI is registered with Crossref.

### 4.2 PubMed / NCBI

Website: https://pubmed.ncbi.nlm.nih.gov/  
E-utilities documentation: https://www.ncbi.nlm.nih.gov/books/NBK25501/

PubMed supports biomedical literature discovery and provides PMID-based records, abstracts, and metadata. Database indexing is not a quality ranking.

### 4.3 Europe PMC

Website: https://europepmc.org/  
REST API: https://europepmc.org/RestfulWebService

Europe PMC supports biomedical and life-sciences literature discovery, identifier lookups, metadata retrieval, and access to available full-text records.

### 4.4 OpenAlex

Website: https://openalex.org/  
API documentation: https://docs.openalex.org/

OpenAlex provides an open scholarly works catalogue and metadata. Search coverage and completeness depend on the records and metadata available in its service.

### 4.5 Directory of Open Access Journals (DOAJ)

Website: https://doaj.org/  
API documentation: https://doaj.org/api/v2/docs

DOAJ is a directory of open-access journals and associated article metadata. A journal listing should not be interpreted as a guarantee that every individual article URL works or that an article's content supports a particular claim.

## 5. Practical DOI verification workflow

1. Copy the DOI exactly from the reference or source record.
2. Check its syntax and resolve it through https://doi.org/.
3. Retrieve metadata from the DOI registration agency. For Crossref-registered DOIs, use Crossref's REST API or the ResearchMate DOI check.
4. Compare the DOI, title, authors, journal, and publication date against the intended article.
5. If Crossref has no record, consider another registration agency rather than assuming the DOI is invalid.
6. Open the publisher or repository record and investigate inconsistencies.
7. Check publication status, corrections, and retractions.
8. Record what was checked, from which source, and on what date.

A resolving DOI proves neither scientific reliability nor evidential support.

## 6. Suggested verification outcome labels

These labels are a **manual documentation framework**. They should not be interpreted as a claim that the current application automatically assigns every status below.

| Label | Meaning |
|---|---|
| RECORD LOCATED | A traceable record was found in the checked source |
| METADATA CONSISTENT | The bibliographic fields that were actually checked are consistent |
| METADATA VARIATION | One or more metadata fields differ and need review |
| IDENTITY CONFLICT | Identifiers or identity-critical metadata point to different records or cannot be safely reconciled |
| NOT LOCATED IN CHECKED SOURCES | The record was not found using the documented search methods; this does not prove fabrication |
| DOI NOT FOUND IN CROSSREF | Crossref did not return the DOI; another registration agency may hold it |
| ACCESS LINK REACHABLE | The tested URL returned a reachability response; its content and licence have not thereby been verified |
| EVIDENCE NOT APPRAISED | The article exists, but its content has not yet been evaluated against the cited claim |
| NEEDS MANUAL REVIEW | Available information is incomplete, inconsistent, or insufficient |

Do not use the word “verified” without stating what was checked and which source supplied the evidence.

## 7. Common verification errors

Avoid:

1. assuming every DOI must be registered with Crossref;
2. treating a working DOI link as proof of citation accuracy;
3. treating PubMed or DOAJ indexing as a scientific quality ranking;
4. treating a journal-level open-access status as proof of an article-level PDF;
5. treating an HTTP response as confirmation that the full article was read;
6. treating an abstract as equivalent to full-text appraisal;
7. overlooking corrections, retractions, and expressions of concern;
8. ignoring conflicting identifiers or metadata from different source records;
9. using a real publication to support a claim it does not actually address;
10. accepting an AI-generated reference without independent source checking.

## 8. Suggested verification record

For a manuscript, abstract, symposium submission, or systematic review, maintain a record such as:

| Field | What to record |
|---|---|
| Reference key | A local identifier for the citation |
| Article title | Title as shown in the original source |
| Authors | Names and order as shown in the source |
| Publication date/year | Date and year, noting online/print differences when relevant |
| Journal/source | Journal or repository/publisher |
| DOI | DOI and registration agency checked |
| PMID/PMCID | PubMed identifiers, if available |
| Source record URLs | Direct links to each source used |
| Verification checks | Which identifiers and metadata fields were compared |
| Conflict notes | Differences and how they were resolved |
| Article status | Corrections, retraction, or other notices checked |
| Access and licence | URL status and article-level licence, checked separately |
| Evidence appraisal | Whether the full text was read and how it supports the claim |
| Checked date | Date of verification |
| Reviewer notes | Remaining uncertainty or manual observations |

Unavailable information should remain explicitly marked as unavailable. Do not fill missing fields by guessing.

## 9. Research integrity commitment

- References must be traceable to source records.
- Metadata variants and conflicts should be visible, not silently overwritten.
- Automated checks must be described according to what they actually inspect.
- Database inclusion, DOI registration, and URL reachability are not scientific quality measures.
- Scientific claims must be checked against the original evidence.
- Researchers remain responsible for citation accuracy, critical appraisal, and ethical use of sources.

## 10. Privacy

Search queries are transmitted to external database services. Do not enter patient names, medical record numbers, dates of birth, identifiable case details, confidential clinical information, credentials, or unpublished sensitive information.

---

**Document status:** Practical verification framework; some checks are manual and are not automatically performed by ResearchMate AI.  
**Project:** ResearchMate AI  
**Maintained by:** Iqbal Ibrahim
