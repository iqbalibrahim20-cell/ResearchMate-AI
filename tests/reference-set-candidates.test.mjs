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
      assert.ok(["present", "absent", "uncertain", "not_assessed"].includes(item.source_presence?.[provider]));
      assert.equal(item.source_presence_checked_at?.[provider], "2026-12-10");
      assert.match(item.source_presence_evidence?.[provider] || "", /^https:\/\//);
    }
  }
});

test("four-provider candidate presence audit is traceable and keeps transient errors uncertain", () => {
  assert.equal(candidates.provider_presence_audit.workflow_run_id, 48456690909);
  assert.equal(candidates.provider_presence_audit.artifact_id, 16359503135);
  assert.deepEqual(candidates.provider_presence_summary, {
    openalex: { present: 15, absent: 0, uncertain: 0, not_assessed: 0 },
    pubmed: { present: 15, absent: 0, uncertain: 0, not_assessed: 0 },
    europepmc: { present: 14, absent: 0, uncertain: 1, not_assessed: 0 },
    doaj: { present: 2, absent: 13, uncertain: 0, not_assessed: 0 }
  });

  const singleTimeout = candidates.articles.find(item => item.reference_id === "NUTR-06-C02");
  assert.equal(singleTimeout.source_presence.europepmc, "uncertain");
  assert.match(singleTimeout.provider_presence_evidence.europepmc, /europepmc/);
  assert.equal(singleTimeout.source_presence.doaj, "absent");

  const titleVariant = candidates.articles.find(item => item.reference_id === "NUTR-07-C05");
  assert.equal(titleVariant.source_presence.openalex, "present");
  assert.equal(titleVariant.source_presence.pubmed, "present");
  assert.equal(titleVariant.source_presence.europepmc, "present");
  assert.equal(titleVariant.source_presence.doaj, "absent");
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

function parseCsvRows(source) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        value += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        value += char;
      }
    } else if (char === '"' && value === "") {
      quoted = true;
    } else if (char === ",") {
      row.push(value);
      value = "";
    } else if (char === "\n") {
      row.push(value.replace(/\r$/, ""));
      if (row.some(cell => cell !== "")) rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }
  if (quoted) throw new Error("CSV ended inside a quoted field.");
  if (row.length || value.length) {
    row.push(value.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

test("candidate and active-set provider audits share one concurrency group", () => {
  const candidateWorkflow = readFileSync(
    new URL("../.github/workflows/reference-candidate-presence-audit.yml", import.meta.url),
    "utf8"
  );
  const activeWorkflow = readFileSync(
    new URL("../.github/workflows/known-item-presence-audit.yml", import.meta.url),
    "utf8"
  );
  assert.match(candidateWorkflow, /group: known-item-presence-audit/);
  assert.match(activeWorkflow, /group: known-item-presence-audit/);
});

test("prefilled NUTR-06 to NUTR-08 adjudication CSV has 56 aligned columns and all candidates", () => {
  const csv = readFileSync(
    new URL("../validation/reference-candidate-adjudication-nutr06-08-2026-12-10.csv", import.meta.url),
    "utf8"
  );
  const rows = parseCsvRows(csv);
  const headers = rows[0];
  assert.equal(headers.length, 56);
  assert.equal(new Set(headers).size, headers.length);
  assert.equal(rows.length, 16);

  for (const [index, row] of rows.slice(1).entries()) {
    assert.equal(row.length, headers.length, "row " + (index + 2) + " has misaligned fields");
  }

  const byId = new Map(headers.map((header, index) => [header, index]));
  const csvIds = rows.slice(1).map(row => row[byId.get("reference_id")]);
  assert.deepEqual(new Set(csvIds), new Set(candidates.articles.map(item => item.reference_id)));
  assert.equal(new Set(csvIds).size, 15);

  for (const row of rows.slice(1)) {
    for (const field of ["reviewer1_decision", "reviewer2_decision", "final_decision"]) {
      assert.equal(row[byId.get(field)], "pending");
    }
    const item = candidates.articles.find(candidate => candidate.reference_id === row[byId.get("reference_id")]);
    for (const provider of ["openalex", "pubmed", "europepmc", "doaj"]) {
      assert.equal(row[byId.get(provider + "_presence")], item.source_presence[provider]);
      assert.equal(row[byId.get(provider + "_checked_at")], "2026-12-10");
      assert.match(row[byId.get(provider + "_evidence_url")], /^https:\/\//);
    }
  }

  const guidelineRow = rows.slice(1).find(row => row[byId.get("reference_id")] === "NUTR-07-C05");
  assert.equal(guidelineRow[byId.get("title")], "Nutritional Management Guidelines for Sarcopenia and Frailty 2025");
  assert.match(guidelineRow[byId.get("notes")], /Guest Editor: Masafumi Kuzuya/);\n\n  const timeoutRow = rows.slice(1).find(row => row[byId.get("reference_id")] === "NUTR-06-C02");\n  assert.equal(timeoutRow[byId.get("europepmc_presence")], "uncertain");\n  assert.match(timeoutRow[byId.get("notes")], /do not interpret as absent/);
});
