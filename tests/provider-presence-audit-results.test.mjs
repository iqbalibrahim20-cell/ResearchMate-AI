import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const referenceSet = JSON.parse(
  readFileSync(new URL("../validation/known-item-reference-set-v1.json", import.meta.url), "utf8")
);
const audit = JSON.parse(
  readFileSync(new URL("../validation/provider-presence-audit-2026-12-10.json", import.meta.url), "utf8")
);
const historicalAudit = JSON.parse(
  readFileSync(new URL("../validation/provider-presence-audit-2026-12-09.json", import.meta.url), "utf8")
);
const providers = ["openalex", "europepmc", "doaj"];

test("latest provider-presence audit is traceable to reference-set v1.0.1 and workflow run #3", () => {
  assert.equal(referenceSet.version, "1.0.2");
  assert.equal(audit.audit_id, "RESEARCHMATE-PROVIDER-PRESENCE-2026-12-10-RUN-3");
  assert.equal(audit.reference_set_id, referenceSet.reference_set_id);
  assert.equal(audit.reference_set_version_at_audit, "1.0.1");
  assert.equal(audit.reference_set_version_after_adjudication, "1.0.2");
  assert.equal(audit.reference_count, 20);
  assert.equal(audit.positive_reference_count, 19);
  assert.equal(audit.boundary_probe_count, 1);
});

test("latest audit summary agrees with every current reference row", () => {
  for (const provider of providers) {
    const counts = { present: 0, absent: 0, uncertain: 0, not_assessed: 0 };
    for (const article of referenceSet.articles) counts[article.source_presence[provider]] += 1;
    assert.deepEqual(counts, audit.status_counts[provider], provider);
  }
});

test("current positive retrieval denominators exclude boundary probes and absent records", () => {
  const expected = {
    openalex: { present: 19, absent: 0, uncertain: 0, eligible_for_later_retrieval_test: 19 },
    europepmc: { present: 19, absent: 0, uncertain: 0, eligible_for_later_retrieval_test: 19 },
    doaj: { present: 3, absent: 16, uncertain: 0, eligible_for_later_retrieval_test: 3 }
  };
  for (const provider of providers) {
    const counts = { present: 0, absent: 0, uncertain: 0 };
    for (const article of referenceSet.articles.filter(item => item.reference_role === "positive_reference")) {
      counts[article.source_presence[provider]] += 1;
    }
    assert.deepEqual({ ...counts, eligible_for_later_retrieval_test: counts.present }, expected[provider], provider);
    assert.deepEqual(audit.positive_reference_eligibility[provider], expected[provider], provider);
  }
  assert.equal(audit.pubmed_reference_baseline.present, 20);
});

test("boundary probe is present but never part of positive reference scoring", () => {
  const boundary = referenceSet.articles.find(item => item.reference_role === "boundary_probe");
  assert.equal(boundary.reference_id, "NUTR-03-R05");
  for (const provider of ["openalex", "pubmed", "europepmc", "doaj"]) {
    assert.equal(boundary.source_presence[provider], "present");
  }
  assert.equal(audit.boundary_probe.excluded_from_positive_retrieval_metrics, true);
});

test("previously unresolved provider statuses are resolved with exact identifier evidence", () => {
  const europePmcRecord = referenceSet.articles.find(item => item.reference_id === "NUTR-03-R02");
  const doajRecord = referenceSet.articles.find(item => item.reference_id === "NUTR-02-R02");
  assert.equal(europePmcRecord.source_presence.europepmc, "present");
  assert.equal(doajRecord.source_presence.doaj, "absent");
  assert.match(audit.changed_statuses.find(x => x.reference_id === "NUTR-03-R02").evidence_url, /EXT_ID%3A39163033/);
  assert.match(audit.changed_statuses.find(x => x.reference_id === "NUTR-02-R02").evidence_url, /10\.1016%2Fj\.cpcardiol\.2023\.102217/);
  assert.deepEqual(audit.unresolved, {});
});

test("historical 2026-12-09 provider audit remains preserved as an immutable snapshot", () => {
  assert.equal(historicalAudit.audit_id, "RESEARCHMATE-PROVIDER-PRESENCE-2026-12-09-RUN-1");
  assert.equal(historicalAudit.status_counts.europepmc.present, 19);
  assert.equal(historicalAudit.status_counts.europepmc.uncertain, 1);
  assert.equal(historicalAudit.status_counts.doaj.present, 4);
  assert.equal(historicalAudit.status_counts.doaj.absent, 15);
  assert.equal(historicalAudit.status_counts.doaj.uncertain, 1);
});

test("DOAJ absence is scoped to the DOAJ article index", () => {
  const record = referenceSet.articles.find(item => item.reference_id === "NUTR-02-R02");
  assert.equal(record.source_presence.doaj, "absent");
  assert.match(audit.interpretation.join(" "), /DOAJ article index/);
  assert.match(audit.interpretation.join(" "), /other scholarly databases/);
});
