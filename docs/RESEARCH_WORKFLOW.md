Research Workflow

A Practical Guide to Evidence-Based Scientific Research

This document provides a structured workflow for developing scientific research with an emphasis on methodological rigor, source verification, and research integrity.

ResearchMate AI aims to help students and researchers understand each stage of the research process.

⸻

1. Identify a Research Problem

A good research project begins with a clearly defined problem.

Consider:

* What is already known about the topic?
* What remains uncertain?
* Why is the research important?
* Who may benefit from the findings?

A research gap should be supported by an assessment of existing literature, not simply an assumption that a topic has never been studied.

2. Develop a Research Question

A research question should be specific, answerable, and aligned with the intended study design.

Useful frameworks include:

PICO

For clinical intervention questions:

* P – Population
* I – Intervention
* C – Comparison
* O – Outcome

PECO

For observational and exposure-related questions:

* P – Population
* E – Exposure
* C – Comparator
* O – Outcome

The framework should be selected according to the research question.

3. Conduct a Scientific Literature Search

Search for relevant publications using appropriate scientific databases.

Examples:

* PubMed
* Europe PMC
* OpenAlex
* DOAJ

Build the search from the main concepts in the research question:

* Separate the concepts in the PICO/PECO question.
* Identify likely synonyms and spelling variants for each concept.
* Use controlled vocabulary such as MeSH where the database supports it.
* Combine alternatives with OR.
* Combine distinct required concepts with AND.
* Use NOT cautiously because it can exclude relevant records. NOT binds before AND; AND binds before OR. Add parentheses to document the intended logic.
* Use parentheses whenever OR groups are combined with AND or NOT.

Example:

`hypertension AND (pregnancy OR postpartum)`

This means hypertension must be present, together with either pregnancy or postpartum. The parentheses are essential; do not rely on implicit operator order.

ResearchMate currently supports explicit AND, OR, NOT, and nested parentheses through a shared rule-based query parser. It can expand a limited set of predefined concepts (general hypertension, general diabetes, type 1/type 2 diabetes, gestational diabetes, pregnancy-induced hypertension, and pre-eclampsia). It does not infer a complete PICO/PECO strategy or automatically generate all synonyms for every medical topic.

For each database, inspect the actual query shown by the application. The query preview shows the source-specific core query and can copy the generated strings. Database filters such as publication year, publication type, and open-access status may be submitted separately. PubMed free-text clauses are explicitly field-tagged to Title/Abstract; supported mapped concepts also include MeSH. This avoids silently relying on PubMed Automatic Term Mapping for unrecognized search terms.

The same concept cannot be assumed to behave identically across all databases. Search fields, vocabularies, date semantics, indexing delays, phrase handling, and Boolean support differ. Record each database's exact query, filters, search date, and result window when conducting a formal review. The application is a discovery tool, not a validated systematic-review platform.

4. Verify Scientific References

Every reference should be traceable to its original publication or authoritative metadata record.

Verification checklist:

* Does the publication actually exist?
* Is the title accurate?
* Are the authors correctly identified?
* Is the publication year correct?
* Is the journal information accurate?
* Does the DOI resolve to the intended publication?
* Does the publication support the statement being cited?

Important distinction:

A valid DOI does not automatically mean that a study is methodologically sound.

Reference existence, metadata accuracy, and scientific quality must be evaluated separately.

5. Screen and Select Relevant Studies

Evaluate publications against predefined inclusion and exclusion criteria.

Consider:

* Population characteristics
* Study design
* Intervention or exposure
* Outcomes
* Publication type
* Relevance to the research question

For systematic reviews, follow an appropriate reporting framework such as PRISMA.

Avoid selecting studies only because their conclusions support a preferred hypothesis.

6. Critically Appraise the Evidence

Evaluate the strengths and limitations of each study.

Consider:

* Study design
* Risk of bias
* Sample size
* Measurement methods
* Statistical analysis
* Confounding factors
* Generalizability
* Limitations acknowledged by the authors

Use appraisal tools appropriate to the study design, such as CASP, JBI, or RoB 2 where applicable.

7. Extract and Organize Research Findings

Create a structured evidence table.

Suggested fields:

Variable	Description
Author and year	Publication identification
Research objective	Main research question
Study design	Methodology
Population	Study participants
Sample size	Number of participants
Main findings	Relevant results
Limitations	Study weaknesses
DOI or URL	Source verification

Do not invent missing study characteristics or numerical findings.

8. Synthesize the Literature

A literature review should do more than summarize individual papers.

It should:

* Identify similarities and differences.
* Compare study methodologies.
* Evaluate consistency of findings.
* Identify limitations in the existing evidence.
* Explain remaining research gaps.

Distinguish between established findings, conflicting evidence, and unanswered questions.

9. Develop the Research Methodology

Select a methodology that can appropriately answer the research question.

Consider:

* Study design
* Setting and study period
* Population and sampling
* Inclusion and exclusion criteria
* Variables and operational definitions
* Data collection procedures
* Statistical analysis
* Ethical considerations

Clinical and human-subject research must follow applicable institutional requirements and obtain ethical approval when required.

10. Prepare a Scientific Abstract

A structured abstract commonly includes:

Background

Explain the scientific context and research problem.

Objective

State the main purpose of the study.

Methods

Describe the study design, population, procedures, and analysis.

Results

Report actual findings, including relevant numerical results when available.

Conclusion

Provide a conclusion supported by the results.

Always follow the specific abstract format, word limit, and submission requirements of the target symposium.

Never invent results to make an abstract appear complete.

11. Maintain Research Integrity

ResearchMate AI promotes the following practices:

1. Never fabricate scientific references.
2. Never invent research participants or study results.
3. Clearly distinguish facts from interpretations.
4. Preserve the original meaning of cited publications.
5. Provide appropriate attribution.
6. Disclose AI assistance when required by institutional or conference policies.
7. Maintain confidentiality of unpublished or sensitive research data.
8. Ensure that researchers remain responsible for their scientific work.

⸻

12. The Role of Artificial Intelligence

AI may assist with:

* Developing search strategies.
* Organizing scientific literature.
* Explaining research terminology.
* Comparing study findings.
* Improving language and structure.
* Checking reference metadata.

AI must not independently determine that a scientific claim is true simply because it generates a convincing explanation.

All references, extracted findings, and scientific interpretations require human verification.

⸻

References and Further Reading

* PubMed
* PRISMA Statement
* Cochrane Handbook
* JBI Evidence Synthesis
* Crossref

⸻

Document status: Initial educational guideline.

Project: ResearchMate AI

Maintained by: Iqbal Ibrahim
