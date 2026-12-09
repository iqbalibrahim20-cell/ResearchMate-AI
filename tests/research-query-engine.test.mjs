import test from "node:test";
import assert from "node:assert/strict";

import {
  buildSearchQuery,
  describeResearchQuery,
  parseResearchQuery,
  validateEuropePmcIdentity,
  buildEuropePmcIdentityLookup,
  buildEuropePmcRecordUrl,
  findConflictingStrongIdentifierFields,
  extractPubMedIdentifier
} from "../research-query-engine.mjs";

test("nested Boolean parentheses are preserved", () => {
  assert.equal(
    describeResearchQuery("hypertension AND (pregnancy OR diabetes)"),
    "(hypertension AND (pregnancy OR diabetes))"
  );
  assert.equal(
    describeResearchQuery("(hypertension OR diabetes) AND pregnancy"),
    "((hypertension OR diabetes) AND pregnancy)"
  );
});

test("AND has higher precedence than OR", () => {
  assert.equal(
    describeResearchQuery("hypertension OR diabetes AND pregnancy"),
    "(hypertension OR (diabetes AND pregnancy))"
  );
});

test("NOT is a Boolean exclusion operator", () => {
  const query = buildSearchQuery("hypertension NOT diabetes", "pubmed");
  assert.match(query, /\) NOT \(/);
  assert.doesNotMatch(query, /not\[Title\/Abstract\]/i);
});

test("NOT binds tighter than AND, which binds tighter than OR", () => {
  assert.equal(
    describeResearchQuery("hypertension NOT diabetes AND pregnancy"),
    "((hypertension NOT diabetes) AND pregnancy)"
  );
  assert.equal(
    describeResearchQuery("hypertension OR diabetes NOT pregnancy"),
    "(hypertension OR (diabetes NOT pregnancy))"
  );
  assert.equal(
    describeResearchQuery("hypertension NOT (diabetes AND pregnancy)"),
    "(hypertension NOT (diabetes AND pregnancy))"
  );
  assert.equal(
    describeResearchQuery("hypertension AND NOT diabetes"),
    "(hypertension NOT diabetes)"
  );
});

test("Indonesian Boolean operators are supported", () => {
  assert.equal(
    describeResearchQuery("hipertensi DAN (kehamilan ATAU diabetes)"),
    "(hipertensi AND (kehamilan OR diabetes))"
  );
  assert.equal(
    describeResearchQuery("hipertensi BUKAN diabetes"),
    "(hipertensi NOT diabetes)"
  );
});

test("pregnancy qualifier remains mandatory in mapped PubMed concepts", () => {
  const query = buildSearchQuery("hypertension in pregnancy", "pubmed");
  assert.match(query, /"Hypertension"\[MeSH Terms\]/);
  assert.match(query, /"Pregnancy"\[MeSH Terms\]/);
  assert.match(query, /"pregnancy"\[Title\/Abstract\]/);
});

test("gestational diabetes does not expand to type 1 or type 2 diabetes", () => {
  const query = buildSearchQuery("gestational diabetes", "pubmed");
  assert.match(query, /"Diabetes, Gestational"\[MeSH Terms\]/);
  assert.doesNotMatch(query, /Diabetes Mellitus, Type [12]/);
  assert.doesNotMatch(query, /T[12]DM/);
});

test("type 2 diabetes does not expand to type 1 or gestational diabetes", () => {
  const query = buildSearchQuery("type 2 diabetes", "pubmed");
  assert.match(query, /"Diabetes Mellitus, Type 2"\[MeSH Terms\]/);
  assert.doesNotMatch(query, /Diabetes Mellitus, Type 1/);
  assert.doesNotMatch(query, /Diabetes, Gestational/);
});

test("unmapped PubMed terms are field-tagged and do not rely on ATM", () => {
  const query = buildSearchQuery("chronic kidney disease", "pubmed");
  assert.match(query, /chronic\[Title\/Abstract\]/);
  assert.match(query, /kidney\[Title\/Abstract\]/);
  assert.match(query, /disease\[Title\/Abstract\]/);
});

test("grammatical stop words do not become mandatory PubMed terms", () => {
  const query = buildSearchQuery("pregnancy in women with type 2 diabetes", "pubmed");
  assert.match(query, /"Pregnancy"\[MeSH Terms\]/);
  assert.match(query, /"pregnancy"\[Title\/Abstract\]/);
  assert.match(query, /women\[Title\/Abstract\]/);
  assert.match(query, /"Diabetes Mellitus, Type 2"\[MeSH Terms\]/);
  assert.doesNotMatch(query, /\bin\[Title\/Abstract\]/);
});

test("common scientific phrases preserve meaningful in-phrases", () => {
  const query = buildSearchQuery("in vitro fertilization", "pubmed");
  assert.match(query, /in\[Title\/Abstract\]/);
  assert.match(query, /vitro\[Title\/Abstract\]/);
  assert.match(query, /fertilization\[Title\/Abstract\]/);
});

test("numeric clinical qualifiers are preserved after concept expansion", () => {
  const query = buildSearchQuery("hypertension stage 2", "pubmed");
  assert.match(query, /"Hypertension"\[MeSH Terms\]/);
  assert.match(query, /stage\[Title\/Abstract\]/);
  assert.match(query, /2\[Title\/Abstract\]/);
});

test("vitamin A is not reduced to vitamin when another concept is expanded", () => {
  const query = buildSearchQuery("hypertension AND vitamin A deficiency", "pubmed");
  assert.match(query, /"Hypertension"\[MeSH Terms\]/);
  assert.match(query, /vitamin\[Title\/Abstract\]/);
  assert.match(query, /a\[Title\/Abstract\]/);
  assert.match(query, /deficiency\[Title\/Abstract\]/);
});

test("exact phrase mode applies one whole-phrase search", () => {
  const query = buildSearchQuery("chronic kidney disease", "pubmed", true);
  assert.equal(query, '"chronic kidney disease"[Title/Abstract]');
});

test("quoted phrase is not split by Boolean-looking words", () => {
  assert.equal(
    describeResearchQuery('"diabetes AND pregnancy" OR hypertension'),
    '("diabetes AND pregnancy" OR hypertension)'
  );
});

test("malformed Boolean syntax is rejected instead of silently flattened", () => {
  for (const query of [
    "hypertension AND (pregnancy OR diabetes",
    "hypertension OR )",
    "hypertension AND",
    "NOT diabetes",
    "hypertension AND OR diabetes",
    '"unclosed phrase'
  ]) {
    assert.throws(() => parseResearchQuery(query));
  }
});

test("all database builders retain Boolean grouping", () => {
  for (const source of ["openalex", "pubmed", "europepmc", "doaj"]) {
    const query = buildSearchQuery("(hypertension OR diabetes) AND pregnancy", source);
    assert.match(query, /\) AND /);
    assert.match(query, /pregnancy/);
  }
});

test("Europe PMC source records receive a source-specific record URL", () => {
  assert.equal(
    buildEuropePmcRecordUrl({ source: "MED", id: "12345678", pmid: "12345678" }),
    "https://europepmc.org/article/MED/12345678"
  );
  assert.equal(
    buildEuropePmcRecordUrl({ source: "AGR", id: "ADL88035909" }),
    "https://europepmc.org/article/AGR/ADL88035909"
  );
  assert.equal(
    buildEuropePmcRecordUrl({ source: "PMC", id: "PMC1234567" }),
    "https://europepmc.org/article/PMC/PMC1234567"
  );
});

test("Europe PMC record URL rejects unknown sources and unsafe IDs", () => {
  assert.equal(buildEuropePmcRecordUrl({ source: "UNKNOWN", id: "123" }), "");
  assert.equal(buildEuropePmcRecordUrl({ source: "MED", id: "../123" }), "");
});

test("Europe PMC full-text lookup scopes PMID to MED records", () => {
  assert.equal(
    buildEuropePmcIdentityLookup({ pmid: "12345678" }),
    "EXT_ID:12345678 AND SRC:MED"
  );
});

test("Europe PMC identity requires every known shared identifier to agree", () => {
  assert.equal(
    validateEuropePmcIdentity(
      { pmid: "12345678", doi: "10.1234/example" },
      { pmid: "12345678", doi: "10.1234/example", pmcid: "PMC123" }
    ).ok,
    true
  );

  assert.equal(
    validateEuropePmcIdentity(
      { pmid: "12345678", doi: "10.1234/original" },
      { pmid: "12345678", doi: "10.1234/wrong", pmcid: "PMC123" }
    ).reason,
    "doi_mismatch"
  );

  assert.equal(
    validateEuropePmcIdentity(
      { pmid: "12345678", doi: "10.1234/original" },
      { pmid: "99999999", doi: "10.1234/original" }
    ).reason,
    "pmid_mismatch"
  );
});

test("PubMed identifier extraction accepts explicit and numeric PMID values", () => {
  assert.equal(extractPubMedIdentifier("12345678"), "12345678");
  assert.equal(extractPubMedIdentifier("PMID:12345678"), "12345678");
  assert.equal(extractPubMedIdentifier(" pmid: 0012345678 "), "12345678");
  assert.equal(extractPubMedIdentifier("12345"), "");
  assert.equal(extractPubMedIdentifier("not a PMID"), "");
  assert.equal(extractPubMedIdentifier("10.1234/example"), "");
});

test("invalid DOI strings are not treated as strong identifiers", () => {
  assert.deepEqual(
    findConflictingStrongIdentifierFields(
      { doi: "not-a-doi" },
      { doi: "also-not-a-doi" }
    ),
    []
  );
  assert.equal(
    validateEuropePmcIdentity(
      { title: "A sufficiently long article title for matching", year: "2024", doi: "not-a-doi" },
      { title: "A sufficiently long article title for matching", pubYear: "2024" }
    ).ok,
    true
  );
});

test("same DOI with different PMID is a strong identity conflict", () => {
  assert.deepEqual(
    findConflictingStrongIdentifierFields(
      { doi: "10.1234/shared", pmid: "12345678" },
      { doi: "10.1234/shared", pmid: "99999999" }
    ),
    ["pmid"]
  );
});

test("same PMID with different DOI is a strong identity conflict", () => {
  assert.deepEqual(
    findConflictingStrongIdentifierFields(
      { pmid: "12345678", doi: "10.1234/original" },
      { pmid: "12345678", doi: "10.1234/other" }
    ),
    ["doi"]
  );
});

test("shared identifiers without another conflicting strong ID remain compatible", () => {
  assert.deepEqual(
    findConflictingStrongIdentifierFields(
      { pmid: "12345678", doi: "10.1234/original" },
      { pmid: "12345678" }
    ),
    []
  );
});

test("conflicting OpenAlex work IDs prevent cross-record identity merge", () => {
  assert.deepEqual(
    findConflictingStrongIdentifierFields(
      { openAlexId: "https://openalex.org/W1234567890", doi: "10.1234/example" },
      { openAlexId: "https://openalex.org/W9999999999", doi: "10.1234/example" }
    ),
    ["openAlexId"]
  );
});

test("title/year fallback is strict and only allowed without strong identifiers", () => {
  assert.equal(
    validateEuropePmcIdentity(
      { title: "A sufficiently long article title for matching", year: "2024" },
      { title: "A sufficiently long article title for matching", pubYear: "2024" }
    ).ok,
    true
  );

  assert.equal(
    validateEuropePmcIdentity(
      { title: "A sufficiently long article title for matching", year: "2024" },
      { title: "A sufficiently long article title for matching" }
    ).reason,
    "year_missing_or_mismatch"
  );

  assert.equal(
    validateEuropePmcIdentity(
      { pmid: "12345678", title: "A sufficiently long article title for matching", year: "2024" },
      { title: "A sufficiently long article title for matching", pubYear: "2024" }
    ).reason,
    "no_shared_strong_identifier"
  );
});

test("intra-record identifier variants are treated as conflict", () => {
  assert.equal(
    validateEuropePmcIdentity(
      { doi: "10.1234/example" },
      { doi: "10.1234/example", rawIdentityCandidates: { doi: ["10.1234/conflict"] } }
    ).reason,
    "candidate_identifier_conflict"
  );
});

test("commas and semicolons outside quoted phrases mean AND", () => {
  assert.equal(
    describeResearchQuery("hipertensi, diabetes"),
    "(hipertensi AND diabetes)"
  );
  assert.equal(
    describeResearchQuery("hipertensi; diabetes"),
    "(hipertensi AND diabetes)"
  );

  const pubmedQuery = buildSearchQuery("hypertension, diabetes", "pubmed");
  assert.match(pubmedQuery, / AND /);
  assert.match(pubmedQuery, /Hypertension/);
  assert.match(pubmedQuery, /Diabetes/);
});

test("commas inside quoted phrases remain literal phrase content", () => {
  assert.equal(
    describeResearchQuery('"heart failure, preserved ejection fraction"'),
    '"heart failure, preserved ejection fraction"'
  );
  assert.equal(
    buildSearchQuery('"heart failure, preserved ejection fraction"', "pubmed"),
    '"heart failure, preserved ejection fraction"[Title/Abstract]'
  );
});



test("clinical nutrition queries expand to current 2026 MeSH descriptors", () => {
  const ironQuery = buildSearchQuery("pregnancy AND iron deficiency anemia", "pubmed");
  assert.match(ironQuery, /"Pregnancy"\[MeSH Terms\]/);
  assert.match(ironQuery, /"Anemia, Iron-Deficiency"\[MeSH Terms\]/);

  const calciumQuery = buildSearchQuery("calcium supplementation AND preeclampsia AND pregnancy", "pubmed");
  assert.match(calciumQuery, /"Calcium, Dietary"\[MeSH Terms\]/);
  assert.match(calciumQuery, /"Pre-Eclampsia"\[MeSH Terms\]/);

  const malnutritionQuery = buildSearchQuery("hospital malnutrition AND inpatients", "pubmed");
  assert.match(malnutritionQuery, /"Malnutrition"\[MeSH Terms\]/);
  assert.match(malnutritionQuery, /"Inpatients"\[MeSH Terms\]/);

  const criticalCareQuery = buildSearchQuery(
    "(critically ill OR intensive care) AND (protein intake OR protein delivery) AND (nutrition support OR enteral nutrition)",
    "pubmed"
  );
  assert.match(criticalCareQuery, /"Critical Illness"\[MeSH Terms\]/);
  assert.match(criticalCareQuery, /"Critical Care"\[MeSH Terms\]/);
  assert.match(criticalCareQuery, /"Dietary Proteins"\[MeSH Terms\]/);
  assert.match(criticalCareQuery, /"Nutritional Support"\[MeSH Terms\]/);
  assert.match(criticalCareQuery, /"Enteral Nutrition"\[MeSH Terms\]/);
});

test("new clinical nutrition concepts build source-specific syntax for all four providers", () => {
  const raw = "pregnancy AND iron deficiency anemia AND medical nutrition therapy";
  const openAlex = buildSearchQuery(raw, "openalex");
  const pubmed = buildSearchQuery(raw, "pubmed");
  const europePmc = buildSearchQuery(raw, "europepmc");
  const doaj = buildSearchQuery(raw, "doaj");

  assert.match(openAlex, /"iron deficiency anemia"/);
  assert.match(pubmed, /\[MeSH Terms\]/);
  assert.match(europePmc, /TITLE:/);
  assert.match(europePmc, /ABSTRACT:/);
  assert.match(doaj, /bibjson\.title:/);
  assert.match(doaj, /bibjson\.keywords:/);
});

test("synonyms that map to the same concept are not duplicated in explicit OR", () => {
  const query = buildSearchQuery("malnutrition OR undernutrition", "pubmed");
  assert.equal((query.match(/"Malnutrition"\[MeSH Terms\]/g) || []).length, 1);
});

test("exact phrase mode deliberately bypasses concept and MeSH expansion", () => {
  const query = buildSearchQuery("iron deficiency anemia", "pubmed", true);
  assert.equal(query, '"iron deficiency anemia"[Title/Abstract]');
});


test("critical care and intensive care units map to distinct MeSH headings", () => {
  const query = buildSearchQuery("critical care OR ICU OR intensive care unit", "pubmed");
  assert.match(query, /"Critical Care"\[MeSH Terms\]/);
  assert.match(query, /"Intensive Care Units"\[MeSH Terms\]/);
});

test("protein dosing remains free text instead of being mislabeled dietary protein", () => {
  const query = buildSearchQuery("protein dosing", "pubmed");
  assert.doesNotMatch(query, /"Dietary Proteins"\[MeSH Terms\]/);
});
