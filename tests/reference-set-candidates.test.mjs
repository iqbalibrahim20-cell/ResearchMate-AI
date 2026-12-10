import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const candidates = JSON.parse(
  readFileSync(new URL("../validation/reference-set-candidates-nutr-06-08-2026-12-10.json", import.meta.url), "utf8")
);
const activeReferenceSet = JSON.parse(
  readFileSync(new URL("../validation/known-item-reference-set-v1.json", import.meta.url), "utf8")
);
const candidates0911 = JSON.parse(
  readFileSync(new URL("../validation/reference-set-candidates-nutr-09-11-2026-12-10.json", import.meta.url), "utf8")
);

const candidates1214 = JSON.parse(
  readFileSync(new URL("../validation/reference-set-candidates-nutr-12-14-2026-12-10.json", import.meta.url), "utf8")
);

const candidatesclin1517 = JSON.parse(
  readFileSync(new URL("../validation/reference-set-candidates-clin-15-17-2026-12-10.json", import.meta.url), "utf8")
);

const candidatesclin1820 = JSON.parse(
  readFileSync(new URL("../validation/reference-set-candidates-clin-18-20-2026-12-10.json", import.meta.url), "utf8")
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
      assert.ok(hasValidDoi(item.doi));
    assert.ok(/^[0-9]+$/.test(item.pmid));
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
  assert.match(singleTimeout.source_presence_evidence.europepmc, /europepmc/);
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

function hasValidDoi(value) {
  if (typeof value !== "string") return false;
  const separator = value.indexOf("/");
  if (separator < 7 || separator >= value.length - 1) return false;
  const prefix = value.slice(0, separator);
  const registrant = prefix.slice(3);
  return prefix.startsWith("10.")
    && registrant.length >= 4
    && registrant.length <= 9
    && [...registrant].every(char => char >= "0" && char <= "9")
    && [...value].every(char => char > " ");
}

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
  assert.match(guidelineRow[byId.get("notes")], /Guest Editor: Masafumi Kuzuya/);

  const timeoutRow = rows.slice(1).find(row => row[byId.get("reference_id")] === "NUTR-06-C02");
  assert.equal(timeoutRow[byId.get("europepmc_presence")], "uncertain");
  assert.match(timeoutRow[byId.get("notes")], /do not interpret as absent/);
});

test("NUTR-09 to NUTR-11 candidate batch is independent, provisional and not scored", () => {
  assert.equal(candidates0911.candidate_set_id, "RESEARCHMATE-REFERENCE-CANDIDATES-NUTR-09-11");
  assert.equal(candidates0911.version, "0.1.0");
  assert.equal(candidates0911.status, "proposed_candidates_not_adjudicated_not_for_scoring");
  assert.match(candidates0911.selection_method, /independently of ResearchMate result rankings/i);
  assert.equal(candidates0911.articles.length, 15);
  for (const caseId of ["NUTR-09", "NUTR-10", "NUTR-11"]) {
    assert.equal(candidates0911.articles.filter(item => item.case_id === caseId).length, 5, caseId);
  }
});

test("NUTR-09 to NUTR-11 proposals have strong IDs and all reviewer/provider states pending", () => {
  const ids = candidates0911.articles.map(item => item.reference_id);
  assert.equal(new Set(ids).size, 15);
  for (const item of candidates0911.articles) {
    assert.ok(item.title);
    assert.ok(item.publication_year >= 2010);
      assert.ok(hasValidDoi(item.doi));
    assert.ok(/^[0-9]+$/.test(item.pmid));
    assert.equal(item.reviewer1_decision, "pending");
    assert.equal(item.reviewer2_decision, "pending");
    assert.equal(item.final_decision, "pending");
    for (const provider of ["openalex", "pubmed", "europepmc", "doaj"]) {
      assert.equal(item.source_presence?.[provider], "not_assessed");
      assert.equal(item.source_presence_checked_at?.[provider], null);
    }
  }
});

test("NUTR-09 to NUTR-11 proposals do not modify the active reference set", () => {
  assert.equal(activeReferenceSet.version, "1.0.2");
  assert.equal(activeReferenceSet.articles.length, 20);
  assert.ok(activeReferenceSet.articles.every(item =>
    !["NUTR-09", "NUTR-10", "NUTR-11"].includes(item.case_id)
  ));
});

test("NUTR-10 and NUTR-11 correction and negative-result flags are preserved", () => {
  const lookAhead = candidates0911.articles.find(item => item.reference_id === "NUTR-10-C01");
  const esmo = candidates0911.articles.find(item => item.reference_id === "NUTR-11-C02");
  const epaTrial = candidates0911.articles.find(item => item.reference_id === "NUTR-11-C05");

  assert.ok(lookAhead.linked_corrections_or_retractions.length > 0);
  assert.ok(esmo.linked_corrections_or_retractions.length > 0);
  assert.match(epaTrial.study_design, /single-arm/i);
  assert.match(epaTrial.scope_limitations, /primary endpoint/i);
});

test("NUTR-09 to NUTR-11 provider audit shares the serialized provider-audit group", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/reference-candidate-presence-audit-nutr09-11.yml", import.meta.url),
    "utf8"
  );
  const existingWorkflow = readFileSync(
    new URL("../.github/workflows/reference-candidate-presence-audit.yml", import.meta.url),
    "utf8"
  );
  assert.match(workflow, /group: known-item-presence-audit/);
  assert.match(existingWorkflow, /group: known-item-presence-audit/);
  assert.match(workflow, /reference-set-candidates-nutr-09-11-2026-12-10\.json/);
});

test("prefilled NUTR-09 to NUTR-11 adjudication CSV has 56 aligned columns and all candidates", () => {
  const csv = readFileSync(
    new URL("../validation/reference-candidate-adjudication-nutr09-11-2026-12-10.csv", import.meta.url),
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
  assert.deepEqual(new Set(csvIds), new Set(candidates0911.articles.map(item => item.reference_id)));
  assert.equal(new Set(csvIds).size, 15);

  for (const row of rows.slice(1)) {
    for (const field of ["reviewer1_decision", "reviewer2_decision", "final_decision"]) {
      assert.equal(row[byId.get(field)], "pending");
    }
    for (const field of ["openalex_presence", "pubmed_presence", "europepmc_presence", "doaj_presence"]) {
      assert.equal(row[byId.get(field)], "not_assessed");
    }
  }

  const lookAheadRow = rows.slice(1).find(row => row[byId.get("reference_id")] === "NUTR-10-C01");
  assert.match(lookAheadRow[byId.get("retraction_or_correction_status")], /publisher_correction_or_update/);
  const esmoRow = rows.slice(1).find(row => row[byId.get("reference_id")] === "NUTR-11-C02");
  assert.match(esmoRow[byId.get("retraction_or_correction_status")], /36567081/);
  const epaRow = rows.slice(1).find(row => row[byId.get("reference_id")] === "NUTR-11-C05");
  assert.match(epaRow[byId.get("notes")], /primary endpoint/);
});


test("NUTR-12 to NUTR-14 candidate batch is independent, provisional and not scored", () => {
  assert.equal(candidates1214.candidate_set_id, "RESEARCHMATE-REFERENCE-CANDIDATES-NUTR-12-14");
  assert.equal(candidates1214.version, "0.1.0");
  assert.equal(candidates1214.status, "proposed_candidates_not_adjudicated_not_for_scoring");
  assert.match(candidates1214.selection_method, /not used for nomination/i);
  assert.equal(candidates1214.articles.length, 15);
  for (const caseId of ["NUTR-12", "NUTR-13", "NUTR-14"]) {
    assert.equal(candidates1214.articles.filter(item => item.case_id === caseId).length, 5, caseId);
  }
});

test("NUTR-12 to NUTR-14 proposals retain identifiers and await independent adjudication", () => {
  const ids = candidates1214.articles.map(item => item.reference_id);
  assert.equal(new Set(ids).size, 15);
  for (const item of candidates1214.articles) {
    assert.ok(item.title);
    assert.ok(item.publication_year >= 2010);
    assert.ok(/^[0-9]+$/.test(item.pmid));
    if (item.reference_id === "NUTR-12-C01") {
      assert.equal(item.doi, "");
    } else {
      assert.ok(hasValidDoi(item.doi));
    }
    assert.equal(item.reviewer1_decision, "pending");
    assert.equal(item.reviewer2_decision, "pending");
    assert.equal(item.final_decision, "pending");
    for (const provider of ["openalex", "pubmed", "europepmc", "doaj"]) {
      assert.equal(item.source_presence?.[provider], "not_assessed");
      assert.equal(item.source_presence_checked_at?.[provider], null);
    }
  }
});

test("NUTR-12 to NUTR-14 batch does not alter the active reference set", () => {
  assert.equal(activeReferenceSet.version, "1.0.2");
  assert.equal(activeReferenceSet.articles.length, 20);
  assert.ok(activeReferenceSet.articles.every(item =>
    !["NUTR-12", "NUTR-13", "NUTR-14"].includes(item.case_id)
  ));
});

test("NUTR-12 no-DOI guideline and trial-overlap warnings remain explicit", () => {
  const who = candidates1214.articles.find(item => item.reference_id === "NUTR-12-C01");
  const ethiopia = candidates1214.articles.find(item => item.reference_id === "NUTR-12-C04");
  const ration = candidates1214.articles.find(item => item.reference_id === "NUTR-12-C05");
  assert.equal(who.doi, "");
  assert.match(who.primary_record_url, /37871145/);
  assert.equal(who.source_presence.doaj, "not_assessed");
  assert.match(ethiopia.scope_limitations, /NCT05871346/);
  assert.match(ethiopia.scope_limitations, /companion report/i);
  assert.ok(ration.scope_limitations.includes("p=0.130"));
});

test("NUTR-13 and NUTR-14 caveats about evidence design remain explicit", () => {
  const cochrane = candidates1214.articles.find(item => item.reference_id === "NUTR-13-C02");
  const gdm = candidates1214.articles.find(item => item.reference_id === "NUTR-13-C04");
  const masld = candidates1214.articles.find(item => item.reference_id === "NUTR-14-C05");
  assert.match(cochrane.scope_limitations, /awaiting classification|trustworthiness|certainty/i);
  assert.match(gdm.scope_limitations, /400 IU|macrosomia/i);
  assert.match(masld.scope_limitations, /NCT07366463/);
  assert.match(masld.scope_limitations, /allocation|randomization/i);
});

test("NUTR-12 to NUTR-14 provider audit uses the serialized presence-audit group", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/reference-candidate-presence-audit-nutr12-14.yml", import.meta.url),
    "utf8"
  );
  const existingWorkflow = readFileSync(
    new URL("../.github/workflows/reference-candidate-presence-audit.yml", import.meta.url),
    "utf8"
  );
  assert.match(workflow, /group: known-item-presence-audit/);
  assert.match(existingWorkflow, /group: known-item-presence-audit/);
  assert.ok(workflow.includes("reference-set-candidates-nutr-12-14-2026-12-10.json"));
});

test("prefilled NUTR-12 to NUTR-14 adjudication CSV has 56 aligned columns and all candidates", () => {
  const csv = readFileSync(
    new URL("../validation/reference-candidate-adjudication-nutr12-14-2026-12-10.csv", import.meta.url),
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
  assert.deepEqual(new Set(csvIds), new Set(candidates1214.articles.map(item => item.reference_id)));
  assert.equal(new Set(csvIds).size, 15);

  for (const row of rows.slice(1)) {
    for (const field of ["reviewer1_decision", "reviewer2_decision", "final_decision"]) {
      assert.equal(row[byId.get(field)], "pending");
    }
    for (const provider of ["openalex", "pubmed", "europepmc", "doaj"]) {
      assert.equal(row[byId.get(provider + "_presence")], "not_assessed");
      assert.equal(row[byId.get(provider + "_checked_at")], "");
    }
  }

  const whoRow = rows.slice(1).find(row => row[byId.get("reference_id")] === "NUTR-12-C01");
  assert.equal(whoRow[byId.get("doi")], "");
  assert.equal(whoRow[byId.get("doaj_presence")], "not_assessed");
  const ethiopiaRow = rows.slice(1).find(row => row[byId.get("reference_id")] === "NUTR-12-C04");
  assert.match(ethiopiaRow[byId.get("notes")], /companion report/i);
});


test("CLIN-15 to CLIN-17 candidate batch is independent, provisional and not scored", () => {
  assert.equal(candidatesclin1517.candidate_set_id, "RESEARCHMATE-REFERENCE-CANDIDATES-CLIN-15-17");
  assert.equal(candidatesclin1517.version, "0.1.0");
  assert.equal(candidatesclin1517.status, "proposed_candidates_not_adjudicated_not_for_scoring");
  assert.match(candidatesclin1517.selection_method, /rankings were not used for nomination/i);
  assert.equal(candidatesclin1517.articles.length, 15);
  for (const caseId of ["CLIN-15", "CLIN-16", "CLIN-17"]) {
    assert.equal(candidatesclin1517.articles.filter(item => item.case_id === caseId).length, 5, caseId);
  }
});
test("CLIN-15 to CLIN-17 candidates have traceable IDs and await adjudication", () => {
  assert.equal(new Set(candidatesclin1517.articles.map(item => item.reference_id)).size, 15);
  for (const item of candidatesclin1517.articles) {
    assert.ok(item.title);
    assert.ok(item.publication_year >= 2010);
    assert.ok(hasValidDoi(item.doi));
    assert.ok(/^[0-9]+$/.test(item.pmid));
    assert.equal(item.reviewer1_decision, "pending");
    assert.equal(item.reviewer2_decision, "pending");
    assert.equal(item.final_decision, "pending");
    for (const provider of ["openalex", "pubmed", "europepmc", "doaj"]) {
      assert.equal(item.source_presence?.[provider], "not_assessed");
      assert.equal(item.source_presence_checked_at?.[provider], null);
    }
  }
});
test("CLIN-15 to CLIN-17 do not alter the active reference set", () => {
  assert.equal(activeReferenceSet.version, "1.0.2");
  assert.equal(activeReferenceSet.articles.length, 20);
  assert.ok(activeReferenceSet.articles.every(item => !["CLIN-15", "CLIN-16", "CLIN-17"].includes(item.case_id)));
});
test("CLIN-15 sodium candidates distinguish salt, sodium and fluid restrictions", () => {
  const sodium = candidatesclin1517.articles.find(item => item.reference_id === "CLIN-15-C01");
  const aha = candidatesclin1517.articles.find(item => item.reference_id === "CLIN-15-C02");
  const esc = candidatesclin1517.articles.find(item => item.reference_id === "CLIN-15-C03");
  assert.match(sodium.scope_limitations, /36216004/);
  assert.match(aha.scope_limitations, /<2300 mg/);
  assert.match(esc.scope_limitations, /1.5–2 L/);
});
test("CLIN-16 dysphagia candidates preserve route and evidence caveats", () => {
  const guideline = candidatesclin1517.articles.find(item => item.reference_id === "CLIN-16-C01");
  const rct = candidatesclin1517.articles.find(item => item.reference_id === "CLIN-16-C03");
  const meta = candidatesclin1517.articles.find(item => item.reference_id === "CLIN-16-C04");
  const ngt = candidatesclin1517.articles.find(item => item.reference_id === "CLIN-16-C05");
  assert.match(guideline.scope_limitations, /early NG/i);
  assert.match(rct.scope_limitations, /Case Reports/);
  assert.match(meta.scope_limitations, /SMD albumin 2.08/);
  assert.match(ngt.scope_limitations, /seven pre-post/);
});
test("CLIN-17 pancreatitis candidates distinguish oral, enteral and parenteral routes", () => {
  const guideline = candidatesclin1517.articles.find(item => item.reference_id === "CLIN-17-C01");
  const nma = candidatesclin1517.articles.find(item => item.reference_id === "CLIN-17-C02");
  const oralMA = candidatesclin1517.articles.find(item => item.reference_id === "CLIN-17-C04");
  const trial = candidatesclin1517.articles.find(item => item.reference_id === "CLIN-17-C05");
  assert.match(guideline.scope_limitations, /tube EN preferably within 72h/);
  assert.match(nma.scope_limitations, /sparse network/);
  assert.match(oralMA.scope_limitations, /not evidence for tube EN/);
  assert.match(trial.scope_limitations, /Single-center open-label RCT/);
});
test("CLIN-15 to CLIN-17 audit workflow shares serialized provider-audit concurrency group", () => {
  const workflow = readFileSync(new URL("../.github/workflows/reference-candidate-presence-audit-clin15-17.yml", import.meta.url), "utf8");
  const existingWorkflow = readFileSync(new URL("../.github/workflows/reference-candidate-presence-audit.yml", import.meta.url), "utf8");
  assert.match(workflow, /group: known-item-presence-audit/);
  assert.match(existingWorkflow, /group: known-item-presence-audit/);
  assert.ok(workflow.includes("reference-set-candidates-clin-15-17-2026-12-10.json"));
});
test("prefilled CLIN-15 to CLIN-17 adjudication CSV has 56 aligned columns and 15 candidates", () => {
  const csv = readFileSync(new URL("../validation/reference-candidate-adjudication-clin15-17-2026-12-10.csv", import.meta.url), "utf8");
  const rows = parseCsvRows(csv);
  const h = rows[0];
  assert.equal(h.length, 56);
  assert.equal(new Set(h).size, h.length);
  assert.equal(rows.length, 16);
  for (const [i,row] of rows.slice(1).entries()) assert.equal(row.length, h.length, "row "+(i+2)+" misaligned");
  const ix = new Map(h.map((v,i)=>[v,i]));
  const ids = rows.slice(1).map(row=>row[ix.get("reference_id")]);
  assert.deepEqual(new Set(ids), new Set(candidatesclin1517.articles.map(a=>a.reference_id)));
  for (const row of rows.slice(1)) {
    for (const field of ["reviewer1_decision","reviewer2_decision","final_decision"]) assert.equal(row[ix.get(field)],"pending");
    for (const p of ["openalex","pubmed","europepmc","doaj"]) {
      assert.equal(row[ix.get(p+"_presence")],"not_assessed");
      assert.equal(row[ix.get(p+"_checked_at")],"");
    }
  }
});


test("CLIN-18 to CLIN-20 candidate batch is independent, provisional and not scored", () => {
  assert.equal(candidatesclin1820.candidate_set_id, "RESEARCHMATE-REFERENCE-CANDIDATES-CLIN-18-20");
  assert.equal(candidatesclin1820.version, "0.1.0");
  assert.equal(candidatesclin1820.status, "proposed_candidates_not_adjudicated_not_for_scoring");
  assert.match(candidatesclin1820.selection_method, /not used for nomination/i);
  assert.equal(candidatesclin1820.articles.length, 15);
  for (const caseId of ["CLIN-18", "CLIN-19", "CLIN-20"]) {
    assert.equal(candidatesclin1820.articles.filter(item => item.case_id === caseId).length, 5, caseId);
  }
});
test("CLIN-18 to CLIN-20 proposals have traceable identifiers and pending adjudication", () => {
  assert.equal(new Set(candidatesclin1820.articles.map(item => item.reference_id)).size, 15);
  for (const item of candidatesclin1820.articles) {
    assert.ok(item.title);
    assert.ok(item.publication_year >= 2010);
    assert.ok(hasValidDoi(item.doi));
    assert.ok(/^[0-9]+$/.test(item.pmid));
    assert.equal(item.reviewer1_decision, "pending");
    assert.equal(item.reviewer2_decision, "pending");
    assert.equal(item.final_decision, "pending");
    for (const provider of ["openalex", "pubmed", "europepmc", "doaj"]) {
      assert.equal(item.source_presence?.[provider], "not_assessed");
      assert.equal(item.source_presence_checked_at?.[provider], null);
    }
  }
});
test("CLIN-18 to CLIN-20 proposals leave active reference set unchanged", () => {
  assert.equal(activeReferenceSet.version, "1.0.2");
  assert.equal(activeReferenceSet.articles.length, 20);
  assert.ok(activeReferenceSet.articles.every(item => !["CLIN-18", "CLIN-19", "CLIN-20"].includes(item.case_id)));
});
test("CLIN-18 candidates distinguish sepsis-specific evidence, mixed shock and calorie dose", () => {
  const espen = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-18-C01");
  const nutrirea2 = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-18-C02");
  const nutrirea3 = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-18-C03");
  const sepsisMA = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-18-C04");
  const shockMA = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-18-C05");
  assert.match(espen.scope_limitations, /not a sepsis-only/);
  assert.match(nutrirea2.scope_limitations, /not limited to sepsis/);
  assert.match(nutrirea3.scope_limitations, /direct EN-versus-PN trial/i);
  assert.match(sepsisMA.scope_limitations, /5 RCTs/);
  assert.match(shockMA.scope_limitations, /post hoc/i);
});
test("CLIN-19 candidates distinguish COPD-only, mixed cohorts and supplementation adherence", () => {
  const macroMA = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-19-C01");
  const sarcMA = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-19-C02");
  const pilot = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-19-C03");
  const mixed = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-19-C04");
  const recent = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-19-C05");
  assert.match(macroMA.scope_limitations, /heterogeneity/i);
  assert.match(sarcMA.scope_limitations, /overlap RCTs/i);
  assert.match(pilot.scope_limitations, /no significant between-group difference/i);
  assert.match(mixed.scope_limitations, /only 52% COPD/i);
  assert.match(recent.scope_limitations, /Single-centre/);
});
test("CLIN-20 candidates distinguish operation type, timing and long-term missing-data limitations", () => {
  const bomss = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-20-C01");
  const repletion = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-20-C03");
  const meta = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-20-C04");
  const sleev = candidatesclin1820.articles.find(item => item.reference_id === "CLIN-20-C05");
  assert.match(bomss.scope_limitations, /procedure/);
  assert.match(repletion.scope_limitations, /only five were interventional/);
  assert.match(meta.scope_limitations, /Pooled prevalence is affected/);
  assert.match(sleev.scope_limitations, /incomplete/);
});
test("CLIN-18 to CLIN-20 audit workflow uses serialized provider-audit concurrency group", () => {
  const workflow = readFileSync(new URL("../.github/workflows/reference-candidate-presence-audit-clin18-20.yml", import.meta.url), "utf8");
  const existingWorkflow = readFileSync(new URL("../.github/workflows/reference-candidate-presence-audit.yml", import.meta.url), "utf8");
  assert.match(workflow, /group: known-item-presence-audit/);
  assert.match(existingWorkflow, /group: known-item-presence-audit/);
  assert.ok(workflow.includes("reference-set-candidates-clin-18-20-2026-12-10.json"));
});
test("prefilled CLIN-18 to CLIN-20 adjudication CSV has 56 aligned columns and 15 candidates", () => {
  const rows = parseCsvRows(readFileSync(new URL("../validation/reference-candidate-adjudication-clin18-20-2026-12-10.csv", import.meta.url), "utf8"));
  const headers = rows[0];
  assert.equal(headers.length, 56);
  assert.equal(new Set(headers).size, headers.length);
  assert.equal(rows.length, 16);
  for (const [index,row] of rows.slice(1).entries()) assert.equal(row.length,headers.length,"row "+(index+2)+" misaligned");
  const ix = new Map(headers.map((h,i)=>[h,i]));
  assert.deepEqual(new Set(rows.slice(1).map(row=>row[ix.get("reference_id")])),new Set(candidatesclin1820.articles.map(a=>a.reference_id)));
  for (const row of rows.slice(1)) {
    for (const field of ["reviewer1_decision","reviewer2_decision","final_decision"]) assert.equal(row[ix.get(field)],"pending");
    for (const provider of ["openalex","pubmed","europepmc","doaj"]) {
      assert.equal(row[ix.get(provider+"_presence")],"not_assessed");
      assert.equal(row[ix.get(provider+"_checked_at")],"");
    }
  }
});


test("consolidated adjudication CSV contains all 75 provisional candidates exactly once", () => {
  const csv = readFileSync(
    new URL("../validation/reference-candidate-adjudication-all-2026-12-10.csv", import.meta.url),
    "utf8"
  );
  const rows = parseCsvRows(csv);
  const headers = rows[0];
  assert.equal(headers.length, 56);
  assert.equal(new Set(headers).size, headers.length);
  assert.equal(rows.length, 76);

  for (const [index, row] of rows.slice(1).entries()) {
    assert.equal(row.length, headers.length, "row " + (index + 2) + " has misaligned fields");
  }

  const allCandidateSets = [
    candidates,
    candidates0911,
    candidates1214,
    candidatesclin1517,
    candidatesclin1820
  ];
  const expectedItems = allCandidateSets.flatMap(set => set.articles);
  const expectedById = new Map(expectedItems.map(item => [item.reference_id, item]));
  assert.equal(expectedItems.length, 75);
  assert.equal(expectedById.size, 75);

  const byId = new Map(headers.map((header, index) => [header, index]));
  const csvIds = rows.slice(1).map(row => row[byId.get("reference_id")]);
  assert.equal(new Set(csvIds).size, 75);
  assert.deepEqual(new Set(csvIds), new Set(expectedById.keys()));

  const caseCounts = new Map();
  for (const row of rows.slice(1)) {
    const id = row[byId.get("reference_id")];
    const item = expectedById.get(id);
    assert.ok(item, id);
    const caseId = row[byId.get("case_id")];
    caseCounts.set(caseId, (caseCounts.get(caseId) || 0) + 1);

    for (const field of ["reviewer1_decision", "reviewer2_decision", "final_decision"]) {
      assert.equal(row[byId.get(field)], "pending", id + " " + field);
    }

    for (const provider of ["openalex", "pubmed", "europepmc", "doaj"]) {
      assert.equal(
        row[byId.get(provider + "_presence")],
        item.source_presence?.[provider] || "not_assessed",
        id + " " + provider + " nomination-time status"
      );
      assert.equal(
        row[byId.get(provider + "_checked_at")],
        item.source_presence_checked_at?.[provider] || "",
        id + " " + provider + " nomination-time date"
      );
    }
  }

  assert.equal(caseCounts.size, 15);
  for (const [caseId, count] of caseCounts) assert.equal(count, 5, caseId);
});


test("reviewer-specific packets keep the two independent assessments blinded", () => {
  const reviewer1 = parseCsvRows(readFileSync(
    new URL("../validation/reviewer-packets/reviewer-1-independent-review-75-2026-12-10.csv", import.meta.url),
    "utf8"
  ));
  const reviewer2 = parseCsvRows(readFileSync(
    new URL("../validation/reviewer-packets/reviewer-2-independent-review-75-2026-12-10.csv", import.meta.url),
    "utf8"
  ));
  for (const [name, rows, own, other] of [
    ["reviewer1", reviewer1, "reviewer1_", "reviewer2_"],
    ["reviewer2", reviewer2, "reviewer2_", "reviewer1_"]
  ]) {
    const headers = rows[0];
    assert.equal(headers.length, 47, name + " column count");
    assert.equal(new Set(headers).size, headers.length, name + " unique headers");
    assert.equal(rows.length, 76, name + " candidate count");
    assert.ok(headers.includes(own + "identity_status"));
    assert.ok(headers.includes(own + "relevance_status"));
    assert.ok(headers.includes(own + "publication_status"));
    assert.ok(headers.includes(own + "decision"));
    assert.ok(headers.includes(own + "notes"));
    assert.ok(!headers.some(header => header.startsWith(other)), name + " must not expose other reviewer columns");
    for (const forbidden of ["adjudicator", "final_decision", "final_reason", "review_complete_at"]) {
      assert.ok(!headers.includes(forbidden), name + " must not expose " + forbidden);
    }
    for (const [index, row] of rows.slice(1).entries()) {
      assert.equal(row.length, headers.length, name + " row " + (index + 2) + " alignment");
      const ix = new Map(headers.map((header, i) => [header, i]));
      assert.equal(row[ix.get(own + "decision")], "pending");
    }
  }

  const ids1 = reviewer1.slice(1).map(row => row[0]);
  const ids2 = reviewer2.slice(1).map(row => row[0]);
  assert.deepEqual(ids1, ids2);
  assert.equal(new Set(ids1).size, 75);
  assert.deepEqual(ids1, [
    ...candidates.articles,
    ...candidates0911.articles,
    ...candidates1214.articles,
    ...candidatesclin1517.articles,
    ...candidatesclin1820.articles
  ].map(item => item.reference_id));
});
