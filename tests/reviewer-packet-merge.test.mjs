import test from "node:test";
import assert from "node:assert/strict";

import {
  parseCsv,
  stringifyCsv,
  mergeReviewerPackets
} from "../validation/merge-reviewer-packets.mjs";

const MASTER_HEADERS = [
  "reference_id",
  "case_id",
  "title",
  "doi",
  "notes",
  "reviewer1_identity_status",
  "reviewer1_relevance_status",
  "reviewer1_publication_status",
  "reviewer1_decision",
  "reviewer1_notes",
  "reviewer2_identity_status",
  "reviewer2_relevance_status",
  "reviewer2_publication_status",
  "reviewer2_decision",
  "reviewer2_notes",
  "adjudicator",
  "final_decision",
  "final_reason",
  "review_complete_at"
];

const REVIEWER_FIELDS = [
  "identity_status",
  "relevance_status",
  "publication_status",
  "decision",
  "notes"
];

function fixture() {
  const masterRows = [
    {
      reference_id: "NUTR-06-C01",
      case_id: "NUTR-06",
      title: "Consensus, refeeding syndrome",
      doi: "10.1002/ncp.10474",
      notes: "Candidate-level caveat.",
      reviewer1_identity_status: "pending",
      reviewer1_relevance_status: "pending",
      reviewer1_publication_status: "pending",
      reviewer1_decision: "pending",
      reviewer1_notes: "",
      reviewer2_identity_status: "pending",
      reviewer2_relevance_status: "pending",
      reviewer2_publication_status: "pending",
      reviewer2_decision: "pending",
      reviewer2_notes: "",
      adjudicator: "",
      final_decision: "pending",
      final_reason: "",
      review_complete_at: ""
    },
    {
      reference_id: "NUTR-06-C02",
      case_id: "NUTR-06",
      title: "AuSPEN consensus statement",
      doi: "10.1111/1747-0080.70003",
      notes: "Check population and guidance differences.",
      reviewer1_identity_status: "pending",
      reviewer1_relevance_status: "pending",
      reviewer1_publication_status: "pending",
      reviewer1_decision: "pending",
      reviewer1_notes: "",
      reviewer2_identity_status: "pending",
      reviewer2_relevance_status: "pending",
      reviewer2_publication_status: "pending",
      reviewer2_decision: "pending",
      reviewer2_notes: "",
      adjudicator: "",
      final_decision: "pending",
      final_reason: "",
      review_complete_at: ""
    }
  ];

  const reviewer1Headers = MASTER_HEADERS.filter(header =>
    !header.startsWith("reviewer2_") &&
    !["adjudicator", "final_decision", "final_reason", "review_complete_at"].includes(header)
  );
  const reviewer2Headers = MASTER_HEADERS.filter(header =>
    !header.startsWith("reviewer1_") &&
    !["adjudicator", "final_decision", "final_reason", "review_complete_at"].includes(header)
  );
  const reviewer1Rows = masterRows.map((row, index) => ({
    ...Object.fromEntries(reviewer1Headers.map(header => [header, row[header] ?? ""])),
    reviewer1_identity_status: "verified",
    reviewer1_relevance_status: "relevant",
    reviewer1_publication_status: "journal_article",
    reviewer1_decision: index === 0 ? "include_positive" : "uncertain",
    reviewer1_notes: index === 0 ? "DOI and PMID record agree." : "Need to inspect adult subgroup."
  }));
  const reviewer2Rows = masterRows.map((row, index) => ({
    ...Object.fromEntries(reviewer2Headers.map(header => [header, row[header] ?? ""])),
    reviewer2_identity_status: "verified",
    reviewer2_relevance_status: index === 0 ? "relevant" : "uncertain",
    reviewer2_publication_status: "journal_article",
    reviewer2_decision: index === 0 ? "include_positive" : "include_positive",
    reviewer2_notes: index === 0 ? "Identity verified." : "Broadly relevant; check subgroup."
  }));

  return {
    masterCsv: stringifyCsv(MASTER_HEADERS, masterRows),
    reviewer1Csv: stringifyCsv(reviewer1Headers, reviewer1Rows),
    reviewer2Csv: stringifyCsv(reviewer2Headers, reviewer2Rows),
    masterRows,
    reviewer1Rows,
    reviewer2Rows
  };
}

test("CSV parser and serializer preserve commas, quotes, and embedded newlines", () => {
  const headers = ["reference_id", "title", "notes"];
  const rows = [{
    reference_id: "X-01",
    title: 'Diet, "protein" and clinical nutrition',
    notes: "Line one\nLine two"
  }];
  const csv = stringifyCsv(headers, rows);
  const parsed = parseCsv(csv);

  assert.deepEqual(parsed.headers, headers);
  assert.deepEqual(parsed.rows, rows);
});

test("merger combines blinded decisions while leaving final adjudication untouched", () => {
  const data = fixture();
  const merged = mergeReviewerPackets(data);

  assert.equal(merged.rows.length, 2);
  assert.equal(merged.rows[0].reviewer1_decision, "include_positive");
  assert.equal(merged.rows[0].reviewer2_decision, "include_positive");
  assert.equal(merged.rows[1].reviewer1_decision, "uncertain");
  assert.equal(merged.rows[1].reviewer2_decision, "include_positive");

  assert.equal(merged.rows[0].adjudicator, "");
  assert.equal(merged.rows[0].final_decision, "pending");
  assert.equal(merged.rows[0].final_reason, "");
  assert.equal(merged.rows[0].review_complete_at, "");

  assert.deepEqual(merged.summary.reviewer1_decisions, {
    include_positive: 1,
    include_boundary: 0,
    exclude: 0,
    uncertain: 1
  });
  assert.deepEqual(merged.summary.reviewer2_decisions, {
    include_positive: 2,
    include_boundary: 0,
    exclude: 0,
    uncertain: 0
  });
  assert.equal(merged.summary.initial_decision_agreement_count, 1);
  assert.equal(merged.summary.initial_decision_disagreement_count, 1);
  assert.deepEqual(merged.summary.initial_decision_disagreement_ids, ["NUTR-06-C02"]);
  assert.equal(merged.summary.final_decisions_written, 0);
  assert.match(merged.csv, /NUTR-06-C01/);
});

test("merger rejects unfinished reviewer decisions instead of treating them as exclusions", () => {
  const data = fixture();
  const reviewer1 = parseCsv(data.reviewer1Csv);
  reviewer1.rows[0].reviewer1_decision = "pending";

  assert.throws(
    () => mergeReviewerPackets({
      ...data,
      reviewer1Csv: stringifyCsv(reviewer1.headers, reviewer1.rows)
    }),
    /invalid or unfinished reviewer1_decision/
  );
});

test("merger rejects an invalid decision vocabulary", () => {
  const data = fixture();
  const reviewer2 = parseCsv(data.reviewer2Csv);
  reviewer2.rows[0].reviewer2_decision = "maybe";

  assert.throws(
    () => mergeReviewerPackets({
      ...data,
      reviewer2Csv: stringifyCsv(reviewer2.headers, reviewer2.rows)
    }),
    /invalid or unfinished reviewer2_decision/
  );
});

test("merger requires a reason note for exclude and uncertain decisions", () => {
  const data = fixture();
  const reviewer1 = parseCsv(data.reviewer1Csv);
  reviewer1.rows[1].reviewer1_notes = "";

  assert.throws(
    () => mergeReviewerPackets({
      ...data,
      reviewer1Csv: stringifyCsv(reviewer1.headers, reviewer1.rows)
    }),
    /requires reviewer1_notes/
  );
});

test("merger rejects a blinded packet that exposes the other reviewer or adjudication", () => {
  const data = fixture();
  const packet = parseCsv(data.reviewer1Csv);
  const badHeaders = [...packet.headers, "reviewer2_decision"];
  const badRows = packet.rows.map(row => ({
    ...row,
    reviewer2_decision: "pending"
  }));

  assert.throws(
    () => mergeReviewerPackets({
      ...data,
      reviewer1Csv: stringifyCsv(badHeaders, badRows)
    }),
    /does not match the blinded reviewer1 packet schema/
  );
});

test("merger rejects mismatched or duplicate reference IDs", () => {
  const data = fixture();
  const reviewer2 = parseCsv(data.reviewer2Csv);
  reviewer2.rows[1].reference_id = "NUTR-99-C99";

  assert.throws(
    () => mergeReviewerPackets({
      ...data,
      reviewer2Csv: stringifyCsv(reviewer2.headers, reviewer2.rows)
    }),
    /reference IDs do not match the master/
  );

  const duplicate = parseCsv(data.reviewer1Csv);
  duplicate.rows[1].reference_id = duplicate.rows[0].reference_id;
  assert.throws(
    () => mergeReviewerPackets({
      ...data,
      reviewer1Csv: stringifyCsv(duplicate.headers, duplicate.rows)
    }),
    /duplicate reference_id/
  );
});

test("merger rejects silent metadata edits and a master that already contains decisions", () => {
  const data = fixture();
  const reviewer1 = parseCsv(data.reviewer1Csv);
  reviewer1.rows[0].title = "Changed title without evidence";
  assert.throws(
    () => mergeReviewerPackets({
      ...data,
      reviewer1Csv: stringifyCsv(reviewer1.headers, reviewer1.rows)
    }),
    /changed shared metadata/
  );

  const master = parseCsv(data.masterCsv);
  master.rows[0].reviewer1_decision = "include_positive";
  assert.throws(
    () => mergeReviewerPackets({
      ...data,
      masterCsv: stringifyCsv(master.headers, master.rows)
    }),
    /already contains reviewer data/
  );
});
