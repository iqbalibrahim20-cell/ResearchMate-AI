Reference Verification Guide

A Practical Framework for Verifying Scientific References

This document establishes a practical framework for checking the authenticity, accuracy, and relevance of scientific references used in academic research.

The objective is to reduce fabricated citations, incorrect bibliographic information, and unsupported scientific claims when using artificial intelligence.

⸻

1. Why Reference Verification Matters

AI systems can generate convincing-looking citations that contain:

* Nonexistent journal articles.
* Incorrect article titles.
* Misidentified authors.
* Incorrect publication years.
* Invalid or mismatched DOIs.
* References that exist but do not support the cited claim.

A reference should never be considered reliable simply because an AI system generates it confidently.

Every citation must be independently checked.

2. Three Levels of Reference Verification

Level 1: Existence Verification

Determine whether the referenced publication can be found in a recognized scholarly database or publisher record.

Questions:

* Does the publication exist?
* Can it be located through its title or DOI?
* Is there an identifiable publication record?
* Is the source an original publication, correction, retraction, or another publication type?

Level 2: Metadata Verification

Compare the citation against authoritative metadata.

Check:

* Article title.
* Author names.
* Publication year.
* Journal title.
* Volume and issue.
* Page numbers or article number.
* DOI.
* Publication type.

Differences should be recorded rather than silently corrected.

Level 3: Evidence Verification

Determine whether the publication actually supports the scientific statement being cited.

Check:

* Does the abstract support the claim?
* Does the full text provide relevant evidence?
* Is the cited result accurately interpreted?
* Does the study population match the intended context?
* Are limitations or conflicting findings being overlooked?

A valid reference does not automatically establish the validity of a scientific claim.

⸻

3. Recommended Scientific Verification Sources

3.1 Crossref

Website: https://www.crossref.org/

Crossref provides scholarly publication metadata through its REST API.

It can be used to:

* Retrieve metadata using a DOI.
* Search publications by title.
* Compare authors and publication dates.
* Identify registered publication records.

Example DOI lookup:

https://api.crossref.org/works/10.1038/nature12373

Important:

Crossref primarily verifies metadata deposited within its infrastructure. A missing record does not necessarily mean that a publication is fabricated because not every DOI is registered with Crossref.

3.2 PubMed

Website: https://pubmed.ncbi.nlm.nih.gov/

PubMed is an important resource for biomedical and life sciences literature.

It can be used to:

* Search biomedical publications.
* Identify PMID records.
* Retrieve publication metadata.
* Explore abstracts and related publications.

Official API documentation:

https://www.ncbi.nlm.nih.gov/books/NBK25501/

Important:

A PubMed record does not automatically mean that an article is high quality or methodologically reliable.

3.3 Europe PMC

Website: https://europepmc.org/

Europe PMC provides access to biomedical and life sciences publications.

It can support:

* Literature discovery.
* DOI and PMID searches.
* Publication metadata retrieval.
* Access to available abstracts and full-text records.
* Exploration of references and citation relationships.

Official API documentation:

https://europepmc.org/RestfulWebService

⸻

4. DOI Verification Workflow

A Digital Object Identifier (DOI) is a persistent identifier assigned to a digital publication or other scholarly object.

Recommended workflow:

1. Obtain the DOI from the cited reference.
2. Check whether it resolves through https://doi.org/.
3. Retrieve metadata from the DOI registration agency.
4. Compare the retrieved metadata with the citation.
5. Investigate any inconsistencies.
6. Record the verification result.

For Crossref-registered DOIs, metadata can be retrieved using:

https://api.crossref.org/works/{DOI}

Note:

Not all DOIs are registered with Crossref. Other registration agencies, including DataCite, may be responsible for their metadata.

A resolving DOI alone does not prove that the citation is accurate or that the research findings are reliable.

⸻

5. Reference Verification Checklist

Use this checklist when evaluating a scientific reference.

Verification item	What to check
Publication existence	A traceable publication record exists
Article title	Matches the original record
Authors	Names and order are consistent
Publication year	Matches the source record
Journal	Correct journal identification
DOI	Resolves to the intended publication
Abstract	Relevant to the research question
Full text	Supports the intended interpretation when accessible
Publication status	Check for corrections or retractions where possible
Scientific relevance	Supports the actual statement being cited

Do not mark an item as verified when the relevant information has not been checked.

⸻

6. Verification Status Classification

ResearchMate AI proposes the following status categories.

VERIFIED

The publication record has been located and the checked metadata is consistent with the authoritative source.

METADATA MISMATCH

A publication exists, but one or more citation details differ from the authoritative record.

NOT FOUND

The publication could not be located using the available search methods.

This status does not prove that the publication is fabricated.

NEEDS MANUAL REVIEW

The available metadata is incomplete, conflicting, or insufficient to establish the publication’s identity or relevance.

EVIDENCE NOT CONFIRMED

The publication exists, but the available evidence does not establish that it supports the cited scientific claim.

These categories describe verification outcomes, not a journal quality ranking.

⸻

7. Common Reference Verification Errors

Avoid these mistakes:

1. Assuming every DOI is registered with Crossref.
2. Treating a working DOI link as proof of scientific validity.
3. Assuming every PubMed-indexed article has high methodological quality.
4. Treating an abstract as equivalent to full-text verification.
5. Ignoring corrections and retraction notices.
6. Accepting AI-generated references without independent checking.
7. Using a real publication to support a claim it does not actually address.

⸻

8. How AI Should Assist Reference Verification

AI may assist with:

* Extracting bibliographic details.
* Identifying missing citation fields.
* Comparing citation metadata.
* Organizing verification results.
* Identifying possible inconsistencies.
* Summarizing accessible scientific evidence.

AI must not:

* Invent missing DOI numbers.
* Create fictional authors or journal titles.
* Claim that an article has been verified without checking a source.
* Present an inaccessible full text as if it had been reviewed.
* Label a publication scientifically reliable solely because it exists in a database.

Every verification result should retain a traceable source.

⸻

9. Proposed Reference Verification Record

ResearchMate AI intends to use a structured verification record containing:

Field	Description
Reference ID	Internal reference identifier
Article title	Publication title
Authors	Listed authors
Publication year	Year of publication
Journal	Journal name
DOI	Digital Object Identifier
PMID	PubMed identifier, if available
Verification source	Database used
Metadata status	Verification outcome
Evidence status	Whether the cited claim is supported
Checked date	Date of verification
Reviewer notes	Additional observations

Missing information must remain explicitly marked as unavailable rather than being generated by AI.

⸻

10. Research Integrity Commitment

ResearchMate AI follows these commitments:

* Scientific references must be traceable.
* Metadata must not be fabricated.
* Verification limitations must be disclosed.
* Scientific claims must be evaluated against their original evidence.
* Researchers remain responsible for the accuracy of their citations.
* AI-generated outputs require human review.

⸻

Official Documentation

* Crossref REST API
* NCBI E-utilities
* PubMed
* Europe PMC REST API
* DOI Foundation

⸻

Document status: Initial verification framework.

Project: ResearchMate AI

Maintained by: Iqbal Ibrahim
