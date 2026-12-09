import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const seedSet = JSON.parse(
  readFileSync(new URL("../validation/seed-set-pilot-v1.json", import.meta.url), "utf8")
);
const VALID_PRESENCE = new Set(["present", "absent", "not_assessed", "uncertain"]);
const PROVIDERS = ["openalex", "pubmed", "europepmc", "doaj"];

test("seed candidate file is clearly provisional and not frozen", () => {
  assert.equal(seedSet.status, "provisional_candidate_not_yet_frozen");
  assert.ok(seedSet.candidates.length >= 15);
  assert.ok(seedSet.reviewer_workflow.length >= 4);
});

test("every candidate has a stable ID, PubMed record, and source-presence states", () => {
  const ids = seedSet.candidates.map(item => item.seed_id);
  assert.equal(new Set(ids).size, ids.length);

  for (const item of seedSet.candidates) {
    assert.ok(item.case_id);
    assert.ok(item.title);
    assert.match(item.pmid, /^\d+$/);
    assert.equal(item.pubmed_record_url, `https://pubmed.ncbi.nlm.nih.gov/${item.pmid}/`);
    assert.equal(item.candidate_status, "provisional_candidate_not_yet_frozen");
    assert.equal(item.reviewer_decision, "pending");
    for (const provider of PROVIDERS) {
      assert.ok(VALID_PRESENCE.has(item.source_presence[provider]), `${item.seed_id}: invalid ${provider} presence`);
    }
    assert.equal(item.source_presence.pubmed, "present");
  }
});

test("boundary probes are kept separate from positive seed candidates", () => {
  const boundary = seedSet.candidates.filter(item => item.seed_kind === "boundary_probe");
  assert.ok(boundary.length >= 1);
  assert.ok(seedSet.candidates.some(item => item.seed_kind === "positive_candidate"));
});

test("source-presence guidance does not count unassessed/uncertain sources as misses", () => {
  const rule = seedSet.source_eligibility_policy.scoring_rule;
  assert.match(rule, /not_assessed/);
  assert.match(rule, /uncertain/);
  assert.match(rule, /denominator/);
});
