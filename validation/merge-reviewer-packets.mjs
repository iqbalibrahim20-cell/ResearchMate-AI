import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DECISIONS = new Set([
  "include_positive",
  "include_boundary",
  "exclude",
  "uncertain"
]);

const MASTER_ONLY_FIELDS = new Set([
  "adjudicator",
  "final_decision",
  "final_reason",
  "review_complete_at"
]);

const REVIEWER_FIELDS = [
  "identity_status",
  "relevance_status",
  "publication_status",
  "decision",
  "notes"
];

function assertUniqueHeaders(headers, label) {
  if (!headers.length || headers.some(header => !header)) {
    throw new Error(label + " has an empty or missing CSV header.");
  }
  if (new Set(headers).size !== headers.length) {
    throw new Error(label + " contains duplicate CSV column names.");
  }
}

export function parseCsv(source, label = "CSV") {
  const input = String(source || "").replace(/^\uFEFF/, "");
  const rawRows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];

    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field === "") {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      if (row.some(cell => cell !== "")) rawRows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (quoted) throw new Error(label + " ended inside a quoted CSV field.");
  if (row.length || field.length) {
    row.push(field.replace(/\r$/, ""));
    if (row.some(cell => cell !== "")) rawRows.push(row);
  }
  if (!rawRows.length) throw new Error(label + " is empty.");

  const headers = rawRows[0].map(value => value.trim());
  assertUniqueHeaders(headers, label);

  const rows = rawRows.slice(1).map((cells, rowIndex) => {
    if (cells.length !== headers.length) {
      throw new Error(
        label + " row " + (rowIndex + 2) + " has " + cells.length +
        " columns; expected " + headers.length + "."
      );
    }
    return Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""]));
  });

  return { headers, rows };
}

function csvEscape(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function stringifyCsv(headers, rows) {
  assertUniqueHeaders(headers, "Output CSV");
  return [
    headers.map(csvEscape).join(","),
    ...rows.map(row => headers.map(header => csvEscape(row[header])).join(","))
  ].join("\r\n") + "\r\n";
}

function requireHeaders(headers, required, label) {
  const missing = required.filter(header => !headers.includes(header));
  if (missing.length) {
    throw new Error(label + " is missing required column(s): " + missing.join(", ") + ".");
  }
}

function indexByReferenceId(rows, label) {
  const index = new Map();
  for (const row of rows) {
    const id = String(row.reference_id || "").trim();
    if (!id) throw new Error(label + " contains a row without reference_id.");
    if (index.has(id)) throw new Error(label + " contains duplicate reference_id " + id + ".");
    index.set(id, row);
  }
  return index;
}

function validatePacketShape(packet, masterHeaders, reviewer, label) {
  const otherReviewer = reviewer === "reviewer1" ? "reviewer2" : "reviewer1";
  const expected = masterHeaders.filter(header =>
    !header.startsWith(otherReviewer + "_") && !MASTER_ONLY_FIELDS.has(header)
  );

  if (
    packet.headers.length !== expected.length ||
    packet.headers.some((header, index) => header !== expected[index])
  ) {
    throw new Error(
      label + " does not match the blinded " + reviewer +
      " packet schema. Do not add the other reviewer's fields or adjudication columns."
    );
  }

  requireHeaders(
    packet.headers,
    REVIEWER_FIELDS.map(field => reviewer + "_" + field),
    label
  );
}

function validateReviewerRow(row, reviewer, label) {
  const id = row.reference_id;
  const decision = String(row[reviewer + "_decision"] || "").trim();
  if (!DECISIONS.has(decision)) {
    throw new Error(
      label + " " + id + " has invalid or unfinished " + reviewer +
      "_decision: " + (decision || "(blank)") + "."
    );
  }

  for (const field of ["identity_status", "relevance_status", "publication_status"]) {
    const value = String(row[reviewer + "_" + field] || "").trim();
    if (!value || value.toLowerCase() === "pending") {
      throw new Error(
        label + " " + id + " has unfinished " + reviewer + "_" + field + "."
      );
    }
  }

  const notes = String(row[reviewer + "_notes"] || "").trim();
  if ((decision === "exclude" || decision === "uncertain") && !notes) {
    throw new Error(
      label + " " + id + " requires " + reviewer +
      "_notes when the decision is " + decision + "."
    );
  }
}

export function mergeReviewerPackets({ masterCsv, reviewer1Csv, reviewer2Csv }) {
  const master = parseCsv(masterCsv, "Master adjudication CSV");
  const reviewer1 = parseCsv(reviewer1Csv, "Reviewer 1 packet");
  const reviewer2 = parseCsv(reviewer2Csv, "Reviewer 2 packet");

  const requiredMaster = [
    "reference_id",
    ...REVIEWER_FIELDS.map(field => "reviewer1_" + field),
    ...REVIEWER_FIELDS.map(field => "reviewer2_" + field),
    "adjudicator",
    "final_decision",
    "final_reason",
    "review_complete_at"
  ];
  requireHeaders(master.headers, requiredMaster, "Master adjudication CSV");
  validatePacketShape(reviewer1, master.headers, "reviewer1", "Reviewer 1 packet");
  validatePacketShape(reviewer2, master.headers, "reviewer2", "Reviewer 2 packet");

  const masterIndex = indexByReferenceId(master.rows, "Master adjudication CSV");
  const reviewer1Index = indexByReferenceId(reviewer1.rows, "Reviewer 1 packet");
  const reviewer2Index = indexByReferenceId(reviewer2.rows, "Reviewer 2 packet");

  const masterIds = [...masterIndex.keys()];
  const expectedIds = new Set(masterIds);
  for (const [label, index] of [
    ["Reviewer 1 packet", reviewer1Index],
    ["Reviewer 2 packet", reviewer2Index]
  ]) {
    const missing = masterIds.filter(id => !index.has(id));
    const extra = [...index.keys()].filter(id => !expectedIds.has(id));
    if (missing.length || extra.length) {
      throw new Error(
        label + " reference IDs do not match the master. Missing: " +
        (missing.join(", ") || "none") + "; extra: " + (extra.join(", ") || "none") + "."
      );
    }
  }

  const reviewerFields = [
    ...REVIEWER_FIELDS.map(field => "reviewer1_" + field),
    ...REVIEWER_FIELDS.map(field => "reviewer2_" + field)
  ];
  const finalFields = ["adjudicator", "final_decision", "final_reason", "review_complete_at"];

  for (const id of masterIds) {
    const base = masterIndex.get(id);

    for (const field of reviewerFields) {
      const value = String(base[field] || "").trim().toLowerCase();
      if (value && value !== "pending") {
        throw new Error(
          "Master CSV already contains reviewer data for " + id +
          ". Use an untouched blank master so previous decisions are never overwritten."
        );
      }
    }
    if (String(base.final_decision || "").trim() &&
        String(base.final_decision).trim() !== "pending") {
      throw new Error(
        "Master CSV already contains a final decision for " + id +
        "; this merger must not overwrite adjudication."
      );
    }
    for (const field of ["adjudicator", "final_reason", "review_complete_at"]) {
      if (String(base[field] || "").trim()) {
        throw new Error(
          "Master CSV already contains " + field + " for " + id +
          "; use an untouched blank master."
        );
      }
    }

    for (const [label, packet, packetIndex, reviewer] of [
      ["Reviewer 1 packet", reviewer1, reviewer1Index, "reviewer1"],
      ["Reviewer 2 packet", reviewer2, reviewer2Index, "reviewer2"]
    ]) {
      const packetRow = packetIndex.get(id);

      for (const header of packet.headers) {
        if (header.startsWith(reviewer + "_")) continue;
        if (String(packetRow[header] ?? "") !== String(base[header] ?? "")) {
          throw new Error(
            label + " changed shared metadata for " + id + " in column " + header +
            ". Correct the evidence in a separate audited step; do not merge silently."
          );
        }
      }
      validateReviewerRow(packetRow, reviewer, label);
    }
  }

  const mergedRows = master.rows.map(base => {
    const id = base.reference_id;
    const row = { ...base };
    for (const field of REVIEWER_FIELDS) {
      row["reviewer1_" + field] = reviewer1Index.get(id)["reviewer1_" + field];
      row["reviewer2_" + field] = reviewer2Index.get(id)["reviewer2_" + field];
    }
    // Deliberately preserve adjudicator/final fields exactly as supplied by the blank master.
    return row;
  });

  const reviewer1Decisions = Object.fromEntries(
    [...DECISIONS].map(value => [value, 0])
  );
  const reviewer2Decisions = Object.fromEntries(
    [...DECISIONS].map(value => [value, 0])
  );
  const disagreementIds = [];

  for (const id of masterIds) {
    const decision1 = reviewer1Index.get(id).reviewer1_decision;
    const decision2 = reviewer2Index.get(id).reviewer2_decision;
    reviewer1Decisions[decision1] += 1;
    reviewer2Decisions[decision2] += 1;
    if (decision1 !== decision2) disagreementIds.push(id);
  }

  const summary = {
    candidate_count: masterIds.length,
    reviewer1_decisions: reviewer1Decisions,
    reviewer2_decisions: reviewer2Decisions,
    initial_decision_agreement_count: masterIds.length - disagreementIds.length,
    initial_decision_disagreement_count: disagreementIds.length,
    initial_decision_disagreement_ids: disagreementIds,
    final_decisions_written: 0,
    adjudication_required_for_disagreements: true
  };

  return {
    headers: master.headers,
    rows: mergedRows,
    csv: stringifyCsv(master.headers, mergedRows),
    summary
  };
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      return { help: true };
    }
    if (!["--master", "--reviewer1", "--reviewer2", "--out"].includes(arg)) {
      throw new Error("Unknown argument: " + arg);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new Error("Missing value after " + arg);
    const key = arg.slice(2);
    if (options[key]) throw new Error("Argument supplied more than once: " + arg);
    options[key] = value;
    index += 1;
  }
  for (const key of ["master", "reviewer1", "reviewer2", "out"]) {
    if (!options[key]) throw new Error("Missing required argument --" + key);
  }
  return options;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      "Usage: node validation/merge-reviewer-packets.mjs " +
      "--master <blank-master.csv> --reviewer1 <completed-reviewer1.csv> " +
      "--reviewer2 <completed-reviewer2.csv> --out <new-output.csv>"
    );
    return;
  }

  const [masterCsv, reviewer1Csv, reviewer2Csv] = await Promise.all([
    readFile(args.master, "utf8"),
    readFile(args.reviewer1, "utf8"),
    readFile(args.reviewer2, "utf8")
  ]);
  const merged = mergeReviewerPackets({ masterCsv, reviewer1Csv, reviewer2Csv });
  const outputPath = path.resolve(args.out);
  await writeFile(outputPath, merged.csv, { encoding: "utf8", flag: "wx" });
  console.log(JSON.stringify({
    output: outputPath,
    ...merged.summary
  }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message || error);
    process.exitCode = 1;
  });
}
