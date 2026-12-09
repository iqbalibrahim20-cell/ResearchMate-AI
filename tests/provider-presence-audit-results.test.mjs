import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const referenceSet = JSON.parse(
  readFileSync(new URL("../validation/known-item-reference-set-v1.json", import.meta.url), "utf8")
);
const audit = JSON.parse(
  readFileSync(new URL("../validation/provider-presence-audit-2026-12-09.json", import.meta.url), "utf8")
);

const providers = ["openalex", "europepmc", "doaj"];

test("provider-presence audit snapshot belongs to the current known-item set", () => {
  assert.equal(audit.reference_set_id, referenceSet.reference_set_id);
  assert.equal(audit.reference_count, referenceSet.articles.length);
  assert.equal(audit.reference_count, 20);
  assert.equal(audit.positive_reference_count, 19);
  assert.equal(audit.boundary_probe_count, 1);
});

test("provider audit summary agrees with per-reference statuses", () => {
  for (const provider of providers) {
    const counts = { present: 0, absent: 0, uncertain: 0, not_assessed: 0 };
    for (const article of referenceSet.articles) {
      counts[article.source_presence[provider]] += 1;
    }
    assert.deepEqual(counts, audit.status_counts[provider], provider);
  }
});

test("positive retrieval denominators exclude boundary probes and unresolved records", () => {
  const expected = {
    openalex: { present: 19, absent: 0, uncertain: 0, eligible_for_later_retrieval_test: 19 },
    europepmc: { present: 18, absent: 0, uncertain: 1, eligible_for_later_retrieval_test: 18 },
    doaj: { present: 3, absent: 15, uncertain: 1, eligible_for_later_retrieval_test: 3 }
  };

  for (const provider of providers) {
    const counts = { present: 0, absent: 0, uncertain: 0 };
    for (const article of referenceSet.articles.filter(item => item.reference_role === "positive_reference")) {
      counts[article.source_presence[provider]] += 1;
    }
    const eligible = counts.present;
    assert.deepEqual({ ...counts, eligible_for_later_retrieval_test: eligible }, expected[provider], provider);
    assert.deepEqual(audit.positive_reference_eligibility[provider], expected[provider], provider);
  }
});

test("boundary probe is present but never part of positive reference scoring", () => {
  const boundary = referenceSet.articles.find(item => item.reference_role === "boundary_probe");
  assert.equal(boundary.reference_id, "NUTR-03-R05");
  for (const provider of providers) {
    assert.equal(boundary.source_presence[provider], "present");
  }
  assert.equal(audit.boundary_probe.excluded_from_positive_retrieval_metrics, true);
});

test("uncertain references are never silently converted into absence", () => {
  const epmc = referenceSet.articles.find(item => item.reference_id === "NUTR-03-R02");
  const doaj = referenceSet.articles.find(item => item.reference_id === "NUTR-02-R02");
  assert.equal(epmc.source_presence.europepmc, "uncertain");
  assert.equal(doaj.source_presence.doaj, "uncertain");
  assert.match(audit.unresolved.europepmc.reason, /not mark absent/i);
  assert.match(audit.unresolved.doaj.reason, /No verified DOI/i);
});
