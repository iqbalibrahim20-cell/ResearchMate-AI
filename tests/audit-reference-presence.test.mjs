import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeTitle,
  titleAgreement,
  classifyOpenAlex,
  classifyPubMed,
  classifyEuropePmc,
  classifyDoaj
} from "../validation/audit-reference-presence.mjs";

const reference = {
  reference_id: "NUTR-01-R01",
  title: "Guidelines for Medical Nutrition Therapy in Gestational Diabetes Mellitus: Systematic Review and Critical Appraisal",
  doi: "10.1016/j.jand.2019.04.002",
  pmid: "31201104",
  publication_year: 2019
};

test("title normalization ignores punctuation, accents, and case", () => {
  assert.equal(normalizeTitle("Café, Nutrition—Therapy!"), "cafe nutrition therapy");
  assert.equal(
    titleAgreement("Medical-Nutrition Therapy in Gestational Diabetes", "medical nutrition therapy in gestational diabetes"),
    true
  );
});

test("OpenAlex presence requires persistent identifier and concordant title", () => {
  const present = classifyOpenAlex(reference, 200, {
    id: "https://openalex.org/W123",
    ids: { pmid: "https://pubmed.ncbi.nlm.nih.gov/31201104/" },
    doi: reference.doi,
    display_name: reference.title
  });
  assert.equal(present.status, "present");

  const uncertain = classifyOpenAlex(reference, 200, {
    id: "https://openalex.org/W999",
    ids: { pmid: "https://pubmed.ncbi.nlm.nih.gov/99999999/" },
    doi: "",
    display_name: "A different unrelated publication"
  });
  assert.equal(uncertain.status, "uncertain");
});

test("OpenAlex exact PMID 404 is classified absent", () => {
  assert.equal(classifyOpenAlex(reference, 404, null).status, "absent");
  assert.equal(classifyOpenAlex(reference, 429, null).status, "uncertain");
});

test("PubMed presence requires the exact PMID and a concordant title", () => {
  const present = classifyPubMed(reference, 200, {
    result: {
      uids: ["31201104"],
      "31201104": {
        uid: "31201104",
        title: reference.title,
        articleids: [
          { idtype: "doi", value: reference.doi }
        ]
      }
    }
  });
  assert.equal(present.status, "present");
  assert.equal(present.evidence.matched_by, "PMID");

  const doiConflict = classifyPubMed(reference, 200, {
    result: {
      uids: ["31201104"],
      "31201104": {
        uid: "31201104",
        title: reference.title,
        articleids: [
          { idtype: "doi", value: "10.9999/different.article" }
        ]
      }
    }
  });
  assert.equal(doiConflict.status, "uncertain");
  assert.equal(doiConflict.evidence.doi_conflict, true);

  const absent = classifyPubMed(reference, 200, {
    result: { uids: [] }
  });
  assert.equal(absent.status, "absent");
  const incompleteDetails = classifyPubMed(reference, 200, {
    result: { uids: ["31201104"] }
  });
  assert.equal(incompleteDetails.status, "uncertain");
  assert.equal(incompleteDetails.evidence.detail_record_missing, true);
  assert.equal(classifyPubMed(reference, 200, { error: "temporary upstream issue" }).status, "uncertain");
  assert.equal(classifyPubMed(reference, 429, null).status, "uncertain");
});

test("Europe PMC requires exact MED PMID plus concordant title", () => {
  const present = classifyEuropePmc(reference, 200, {
    hitCount: 1,
    resultList: { result: [{
      source: "MED",
      pmid: "31201104",
      doi: reference.doi,
      title: reference.title
    }] }
  });
  assert.equal(present.status, "present");

  const absent = classifyEuropePmc(reference, 200, {
    hitCount: 0,
    resultList: { result: [] }
  });
  assert.equal(absent.status, "absent");
});

test("DOAJ only confirms presence from exact DOI and concordant title", () => {
  const present = classifyDoaj(reference, 200, {
    total: 1,
    results: [{
      id: "doaj-id",
      bibjson: {
        title: reference.title,
        year: "2019",
        identifier: [{ type: "doi", id: reference.doi }]
      }
    }]
  });
  assert.equal(present.status, "present");

  const absent = classifyDoaj(reference, 200, { total: 0, results: [] });
  assert.equal(absent.status, "absent");
  assert.equal(classifyDoaj(reference, 503, null).status, "uncertain");
});

test("DOAJ article without DOI remains uncertain, never silently absent", () => {
  const noDoi = { ...reference, doi: "" };
  const result = classifyDoaj(noDoi, 200, { total: 0, results: [] });
  assert.equal(result.status, "uncertain");

  const matchedByTitleOnly = classifyDoaj(noDoi, 200, {
    total: 1,
    results: [{ bibjson: { title: reference.title, year: "2019" } }]
  });
  assert.equal(matchedByTitleOnly.status, "uncertain");
});
