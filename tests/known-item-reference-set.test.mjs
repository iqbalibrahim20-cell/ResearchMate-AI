import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const referenceSet = JSON.parse(
  readFileSync(new URL("../validation/known-item-reference-set-v1.json", import.meta.url), "utf8")
);
const VALID_PRESENCE = new Set(["present", "absent", "not_assessed", "uncertain"]);
const PROVIDERS = ["openalex", "pubmed", "europepmc", "doaj"];
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("known-item reference set is provisional and clearly limited to validation", () => {
  assert.equal(referenceSet.status, "provisional_reference_set_not_yet_frozen");
  assert.equal(referenceSet.articles.length, 20);
  assert.match(referenceSet.purpose, /not an article allowlist/i);
  assert.match(referenceSet.purpose, /does not restrict/i);
});

test("reference IDs are unique and each record has a PubMed identity", () => {
  const ids = referenceSet.articles.map(item => item.reference_id);
  assert.equal(new Set(ids).size, ids.length);

  for (const item of referenceSet.articles) {
    assert.ok(item.case_id);
    assert.ok(item.title);
    assert.match(item.pmid, /^\d+$/);
    assert.equal(item.pubmed_record_url, `https://pubmed.ncbi.nlm.nih.gov/${item.pmid}/`);
    assert.equal(item.review_status, "provisional_reference_not_yet_frozen");
    assert.equal(item.reviewer_decision, "pending");
    for (const provider of PROVIDERS) {
      assert.ok(VALID_PRESENCE.has(item.source_presence[provider]), `${item.reference_id}: invalid ${provider} presence`);
    }
    assert.equal(item.source_presence.pubmed, "present");
  }
});

test("boundary probes stay separate from positive retrieval references", () => {
  assert.ok(referenceSet.articles.some(item => item.reference_role === "boundary_probe"));
  assert.ok(referenceSet.articles.some(item => item.reference_role === "positive_reference"));
});

test("provider eligibility guidance excludes unassessed and uncertain references from misses", () => {
  const rule = referenceSet.source_eligibility_policy.scoring_rule;
  assert.match(rule, /not_assessed/);
  assert.match(rule, /uncertain/);
  assert.match(rule, /denominator/);
});

test("live frontend and Worker do not import the validation reference set", () => {
  const frontend = read("../index.html");
  const worker = read("../worker.js");
  for (const source of [frontend, worker]) {
    assert.doesNotMatch(source, /known-item-reference-set-v1\.json/i);
    assert.doesNotMatch(source, /seed-set-pilot-v1\.json/i);
  }
});

test("README explicitly states that reference articles do not restrict live searches", () => {
  const readme = read("../README.md");
  assert.match(readme, /not a whitelist or limit on live searches/i);
  assert.match(readme, /any matching records supplied by the selected databases/i);
});


test("known-item reference metadata correction is traceable and identifier-complete for NUTR-02-R02", () => {
  const calciumMetaAnalysis = referenceSet.articles.find(item => item.reference_id === "NUTR-02-R02");
  assert.equal(referenceSet.version, "1.0.2");
  assert.equal(calciumMetaAnalysis.pmid, "38013011");
  assert.equal(calciumMetaAnalysis.doi, "10.1016/j.cpcardiol.2023.102217");
  assert.equal(calciumMetaAnalysis.journal, "Current Problems in Cardiology");
  assert.equal(calciumMetaAnalysis.publication_year, 2024);
  assert.match(calciumMetaAnalysis.reviewer_note, /online-first article date as 2023-11-25/);
});

test("reviewer notes preserve important linked correction and retraction context", () => {
  const pregnancyIdaReview = referenceSet.articles.find(item => item.reference_id === "NUTR-03-R03");
  const effortProteinTrial = referenceSet.articles.find(item => item.reference_id === "NUTR-05-R02");
  assert.match(pregnancyIdaReview.reviewer_note, /one RCT included in the previous review had been retracted/);
  assert.match(effortProteinTrial.reviewer_note, /PMID 36965961/);
});

test("reviewer adjudication CSV template has consistent empty-row columns", () => {
  const csv = read("../validation/reference-set-adjudication-template.csv")
    .trimEnd()
    .split(/\r?\n/);
  assert.equal(csv.length, 2);
  const headers = csv[0].split(",");
  const emptyRow = csv[1].split(",");
  assert.equal(new Set(headers).size, headers.length, "CSV headers must be unique");
  assert.equal(emptyRow.length, headers.length, "empty template row must match header width");
  for (const required of [
    "reviewer1_decision",
    "reviewer2_decision",
    "final_decision",
    "doi",
    "pmid",
    "pmcid",
    "openalex_presence",
    "pubmed_presence",
    "europepmc_presence",
    "doaj_presence"
  ]) {
    assert.ok(headers.includes(required), "missing CSV column: " + required);
  }
});
