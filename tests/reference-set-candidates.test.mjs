import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const candidates = JSON.parse(
  readFileSync(new URL("../validation/reference-set-candidates-nutr-06-08-2026-12-10.json", import.meta.url), "utf8")
);
const activeReferenceSet = JSON.parse(
  readFileSync(new URL("../validation/known-item-reference-set-v1.json", import.meta.url), "utf8")
);

test("candidate expansion batch is clearly provisional and independent of live results", () => {
  assert.equal(candidates.candidate_set_id, "RESEARCHMATE-REFERENCE-CANDIDATES-NUTR-06-08");
  assert.equal(candidates.version, "0.1.0");
  assert.equal(candidates.status, "proposed_candidates_not_adjudicated_not_for_scoring");
  assert.match(candidates.selection_method, /independently of ResearchMate result rankings/i);
  assert.equal(candidates.articles.length, 15);
});

test("candidate batch contains five proposals for each of NUTR-06 to NUTR-08", () => {
  for (const caseId of ["NUTR-06", "NUTR-07", "NUTR-08"]) {
    assert.equal(candidates.articles.filter(item => item.case_id === caseId).length, 5, caseId);
  }
});

test("every proposed item has traceable identifiers and awaits reviewer adjudication", () => {
  const ids = candidates.articles.map(item => item.reference_id);
  assert.equal(new Set(ids).size, ids.length);

  for (const item of candidates.articles) {
    assert.ok(item.title);
    assert.ok(item.publication_year >= 2010);
    assert.match(item.doi, /^10\.\d{4,9}\/\S+$/);
    assert.match(item.pmid, /^\d+$/);
    assert.equal(item.reviewer1_decision, "pending");
    assert.equal(item.reviewer2_decision, "pending");
    assert.equal(item.final_decision, "pending");
    assert.equal(item.integrity_review_status.startsWith("pending") || item.integrity_review_status.endsWith("pending"), true);
    for (const provider of ["openalex", "pubmed", "europepmc", "doaj"]) {
      assert.equal(item.source_presence?.[provider], "not_assessed");
      assert.equal(item.source_presence_checked_at?.[provider], null);
    }
  }
});

test("proposal expansion never alters the active provisional reference set", () => {
  assert.equal(activeReferenceSet.version, "1.0.2");
  assert.equal(activeReferenceSet.articles.length, 20);
  assert.ok(activeReferenceSet.articles.every(item => !["NUTR-06", "NUTR-07", "NUTR-08"].includes(item.case_id)));
});

test("linked KDOQI erratum and ahead-of-print/year discrepancy remain explicitly visible", () => {
  const kdoqi = candidates.articles.find(item => item.reference_id === "NUTR-08-C03");
  const sarcopeniaGuideline = candidates.articles.find(item => item.reference_id === "NUTR-07-C05");
  assert.equal(kdoqi.linked_corrections_or_retractions[0].pmid, "33229127");
  assert.match(sarcopeniaGuideline.publication_date, /Wiley first published/);
  assert.equal(sarcopeniaGuideline.title, "Nutritional Management Guidelines for Sarcopenia and Frailty 2025");
  assert.match(sarcopeniaGuideline.provider_title_variants.pubmed_and_europepmc, /Guest Editor: Masafumi Kuzuya/);
  assert.match(sarcopeniaGuideline.publisher_record_url, /onlinelibrary.wiley.com/);
  assert.match(sarcopeniaGuideline.scope_limitations, /issue year/);
});
