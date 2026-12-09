import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const report = JSON.parse(
  readFileSync(new URL("../validation/provider-retrieval-sort-comparison-2026-12-09.json", import.meta.url), "utf8")
);

test("retrieval sort comparison contains all planned provider/query/sort combinations", () => {
  assert.equal(report.test_design.expected_runs, 80);
  assert.equal(report.test_design.completed_runs, 80);
  assert.equal(report.test_design.errors, 0);
  assert.equal(report.test_design.incomplete, 0);
  assert.deepEqual(report.test_design.query_modes, ["broad", "focused"]);
  assert.deepEqual(report.test_design.sort_modes, ["year-desc", "relevance"]);
  assert.deepEqual(report.test_design.providers, ["openalex", "pubmed", "europepmc", "doaj"]);
});

test("retrieval denominators are provider-specific and match presence eligibility", () => {
  assert.deepEqual(report.reference_set.eligible_positive_denominator, {
    openalex: 19,
    pubmed: 19,
    europepmc: 18,
    doaj: 3
  });
});

test("relevance and newest-first results remain separately recorded", () => {
  assert.equal(report.results.openalex["year-desc"].broad.retrieved, 0);
  assert.equal(report.results.openalex.relevance.broad.retrieved, 1);
  assert.equal(report.results.openalex.relevance.focused.retrieved, 2);
  assert.equal(report.results.pubmed["year-desc"].focused.retrieved, 1);
  assert.equal(report.results.pubmed.relevance.broad.retrieved, 4);
  assert.equal(report.results.pubmed.relevance.focused.retrieved, 2);
  assert.equal(report.results.europepmc["year-desc"].focused.retrieved, 1);
  assert.equal(report.results.europepmc.relevance.focused.retrieved, 1);
  assert.equal(report.results.doaj.relevance.broad.retrieved, 0);
  assert.equal(report.results.doaj.relevance.focused.retrieved, 0);
});

test("boundary probe is explicitly excluded from positive retrieval scoring", () => {
  const probe = report.results.pubmed.boundary_probe;
  assert.equal(probe.reference_id, "NUTR-03-R05");
  assert.equal(probe.scoring, "Excluded from positive known-item retrieval numerator and denominator.");
  assert.deepEqual(probe.retrieved_in.map(item => item.rank), [15, 20]);
});

test("retrieval report states its scope and unresolved validation limitations", () => {
  assert.equal(report.reference_set.status, "provisional_not_human_adjudicated");
  assert.match(report.next_scientific_step, /Reviewer-adjudicate/);
  assert.ok(report.test_design.limitations.some(item => /not exhaustive recall/i.test(item)));
});
