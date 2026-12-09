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
  assert.match(readme, /not an allowlist or limit on live searches/i);
  assert.match(readme, /any matching records supplied by the selected databases/i);
});
