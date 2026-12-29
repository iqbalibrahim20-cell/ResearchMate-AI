import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { resortProviderMergeBuffers } from "../retrieval-sort.mjs";
import { buildSearchQuery } from "../research-query-engine.mjs";
import { buildDOAJArticleQuery } from "../retrieval-query.mjs";

import {
  normalizeDOI,
  normalizePMID,
  normalizePMCID,
  normalizeOpenAlexId,
  extractRecordIdentifiers,
  deduplicateSourceRecords,
  deduplicateAcrossProviders,
  reciprocalRankFusionScore,
  sortProviderRecordsByRelevance,
  rankProviderRecordsByRelevance,
  sortCombinedGroups,
  rankCombinedGroupsByRelevance,
  assessCombinedFirstPageCompleteness,
  getCombinedCandidateRecords,
  paginationCapReached,
  matchReferenceToRecord,
  eligiblePositiveReferences,
  filterAndSortDoajCandidates,
  countDoajYearFilterOutcomes,
  frontendVisibleYear,
  filterFutureYearRecords,
  summarizeQueryResult,
  summarizeMetadataCoverage,
  summarizeCombinedQueryResult,
  summarizeBenchmarkRunStatus
} from "../validation/run-known-item-retrieval.mjs";

const reference = {
  reference_id: "NUTR-01-R01",
  case_id: "NUTR-01",
  reference_role: "positive_reference",
  doi: "10.1016/j.jand.2019.04.002",
  pmid: "31201104",
  source_presence: { openalex: "present", pubmed: "present", europepmc: "present", doaj: "absent" }
};

test("DOI, PMID, PMCID, and OpenAlex ID normalizers accept canonical and URL forms", () => {
  assert.equal(normalizeDOI("https://doi.org/10.1016/J.JAND.2019.04.002"), "10.1016/j.jand.2019.04.002");
  assert.equal(normalizeDOI("doi:10.1016/j.jand.2019.04.002."), "10.1016/j.jand.2019.04.002");
  assert.equal(normalizePMID("https://pubmed.ncbi.nlm.nih.gov/0031201104/"), "31201104");
  assert.equal(normalizePMID("PMID: 31201104"), "31201104");
  assert.equal(normalizePMCID("PMC1234567"), "1234567");
  assert.equal(normalizePMCID("PMCID: PMC001234567"), "1234567");
  assert.equal(normalizePMCID("https://pmc.ncbi.nlm.nih.gov/articles/PMC1234567/"), "1234567");
  assert.equal(normalizeOpenAlexId("https://openalex.org/W1234567890/"), "https://openalex.org/w1234567890");
  assert.equal(normalizeOpenAlexId("https://example.org/W1234567890"), "");
});

test("identifier extraction handles OpenAlex, PubMed, Europe PMC and DOAJ shapes", () => {
  assert.deepEqual(extractRecordIdentifiers({
    id: "https://openalex.org/W12345",
    ids: { pmid: "https://pubmed.ncbi.nlm.nih.gov/31201104/" },
    doi: "https://doi.org/10.1016/j.jand.2019.04.002"
  }, "openalex"), {
    doi: "10.1016/j.jand.2019.04.002",
    pmid: "31201104",
    pmcid: "",
    openAlexId: "https://openalex.org/w12345"
  });

  assert.deepEqual(extractRecordIdentifiers({
    pmid: "31201104",
    articleids: [
      { idtype: "doi", value: "10.1016/j.jand.2019.04.002" },
      { idtype: "pmc", value: "PMC1234567" }
    ]
  }, "pubmed"), {
    doi: "10.1016/j.jand.2019.04.002",
    pmid: "31201104",
    pmcid: "1234567",
    openAlexId: ""
  });

  assert.deepEqual(extractRecordIdentifiers({
    pmid: "31201104",
    pmcid: "PMC1234567",
    doi: "10.1016/j.jand.2019.04.002"
  }, "europepmc"), {
    doi: "10.1016/j.jand.2019.04.002",
    pmid: "31201104",
    pmcid: "1234567",
    openAlexId: ""
  });

  assert.deepEqual(extractRecordIdentifiers({
    bibjson: {
      identifier: [{ type: "doi", id: "10.1016/j.jand.2019.04.002" }]
    }
  }, "doaj"), {
    doi: "10.1016/j.jand.2019.04.002",
    pmid: "",
    pmcid: "",
    openAlexId: ""
  });
});

test("reference matches by exact PMID or DOI only", () => {
  assert.equal(matchReferenceToRecord(reference, {
    ids: { pmid: "https://pubmed.ncbi.nlm.nih.gov/31201104/" },
    display_name: "Some title"
  }, "openalex").matched, true);

  assert.equal(matchReferenceToRecord(reference, {
    bibjson: {
      identifier: [{ type: "doi", id: "10.1016/j.jand.2019.04.002" }]
    }
  }, "doaj").matched, true);

  assert.equal(matchReferenceToRecord(reference, {
    title: "Guidelines for Medical Nutrition Therapy in Gestational Diabetes Mellitus",
    publication_year: 2019
  }, "openalex").matched, false);
});

test("conflicting strong identifiers prevent a false known-item match", () => {
  const result = matchReferenceToRecord(reference, {
    pmid: "31201104",
    doi: "10.9999/different.article"
  }, "europepmc");
  assert.equal(result.matched, false);
  assert.equal(result.reason, "strong_identifier_conflict");
});

test("only present positive references are eligible; boundary probes are excluded", () => {
  const set = {
    articles: [
      reference,
      { ...reference, reference_id: "NUTR-01-R02", source_presence: { openalex: "absent" } },
      { ...reference, reference_id: "NUTR-01-R03", reference_role: "boundary_probe", source_presence: { openalex: "present" } },
      { ...reference, reference_id: "NUTR-01-R04", source_presence: { openalex: "uncertain" } }
    ]
  };
  assert.deepEqual(
    eligiblePositiveReferences(set, "NUTR-01", "openalex").map(item => item.reference_id),
    ["NUTR-01-R01"]
  );
});

test("DOAJ candidates are filtered by the app year range and sorted newest first", () => {
  const rows = [
    { bibjson: { year: "2009", title: "Too old" } },
    { bibjson: { year: "2024", title: "Newer" } },
    { bibjson: { year: "2019", title: "Older" } },
    { bibjson: { year: "2027", title: "Future" } },
    { bibjson: { year: "", title: "Missing year" } }
  ];
  const result = filterAndSortDoajCandidates(rows, 2010, 2026);
  assert.deepEqual(result.map(item => item.bibjson.title), ["Newer", "Older"]);
});

test("DOAJ year-filter audit partitions old, future, and missing-year candidates", () => {
  const rows = [
    { bibjson: { year: "2009", title: "Too old" } },
    { bibjson: { year: "2010", title: "Lower boundary" } },
    { bibjson: { year: "2026", title: "Upper boundary" } },
    { bibjson: { year: "2027", title: "Future" } },
    { bibjson: { year: "", title: "Empty year" } },
    { bibjson: { year: "not supplied", title: "Unparseable year" } },
    { bibjson: { title: "No year field" } }
  ];

  const counts = countDoajYearFilterOutcomes(rows, 2010, 2026);
  assert.deepEqual(counts, {
    in_range_records: 2,
    below_min_year_records_filtered: 1,
    future_year_records_filtered: 1,
    missing_or_unparseable_year_records_filtered: 3
  });

  const excluded = counts.below_min_year_records_filtered +
    counts.future_year_records_filtered +
    counts.missing_or_unparseable_year_records_filtered;
  assert.equal(rows.length - counts.in_range_records, excluded);
  assert.deepEqual(
    filterAndSortDoajCandidates(rows, 2010, 2026).map(item => item.bibjson.title),
    ["Upper boundary", "Lower boundary"]
  );
});

test("provider deduplication mirrors PMCID and OpenAlex Work ID identity keys", () => {
  const pmcidRecords = [
    { pmcid: "PMC1234567", title: "Same article title", pubdate: "2022", author: [{ name: "Jane Smith" }] },
    { pmcid: "https://pmc.ncbi.nlm.nih.gov/articles/PMC1234567/", title: "Same article title", pubdate: "2022", author: [{ name: "Jane Smith" }] }
  ];
  const pmcidResult = deduplicateSourceRecords(pmcidRecords, "pubmed");
  assert.equal(pmcidResult.records.length, 1);
  assert.equal(pmcidResult.duplicate_count, 1);

  const openAlexRecords = [
    { id: "https://openalex.org/W12345", display_name: "Same article title", publication_year: 2022 },
    { id: "https://openalex.org/W12345/", display_name: "A slightly different title from the same indexed work", publication_year: 2022 }
  ];
  assert.equal(deduplicateSourceRecords(openAlexRecords, "openalex").records.length, 1);
});

test("provider deduplication mirrors title-year-author and title-year-journal fallbacks", () => {
  const authorRecords = [
    { title: "GLIM criteria for hospital malnutrition", year: "2022", authors: [{ name: "Jane Smith" }], journal: "Clinical Nutrition" },
    { title: "GLIM criteria for hospital malnutrition", year: "2022", authors: [{ name: "Jane Smith" }], journal: "Clinical Nutrition" }
  ];
  assert.equal(deduplicateSourceRecords(authorRecords, "europepmc").records.length, 1);

  const journalRecords = [
    { title: "Hospital malnutrition screening methods", year: "2021", journal: "Clinical Nutrition" },
    { title: "Hospital malnutrition screening methods", year: "2021", journal: "Clinical Nutrition" }
  ];
  assert.equal(deduplicateSourceRecords(journalRecords, "europepmc").records.length, 1);
});

test("metadata conflicts after a strong-ID merge make title fallback keys ambiguous", () => {
  const records = [
    { doi: "10.1000/same-work", title: "Original indexed title", year: "2021", authors: [{ name: "Jane Smith" }] },
    { doi: "10.1000/same-work", title: "Corrected title variant", year: "2022", authors: [{ name: "Jane Smith" }] },
    { title: "Original indexed title", year: "2021", authors: [{ name: "Jane Smith" }] }
  ];
  const result = deduplicateSourceRecords(records, "europepmc");
  // The first two share one DOI and merge. Their title/year conflict makes
  // the old fallback key ambiguous, so the third record must remain separate.
  assert.equal(result.records.length, 2);
  assert.equal(result.duplicate_count, 1);
});

test("provider deduplication never merges on title-year alone or through conflicting shared IDs", () => {
  const insufficientMetadata = [
    { title: "Hospital malnutrition screening methods", year: "2021" },
    { title: "Hospital malnutrition screening methods", year: "2021" }
  ];
  assert.equal(deduplicateSourceRecords(insufficientMetadata, "europepmc").records.length, 2);

  const conflictingDOI = [
    { title: "Hospital malnutrition screening methods", year: "2021", pmid: "12345678", doi: "10.1000/first" },
    { title: "Hospital malnutrition screening methods", year: "2021", pmid: "12345678", doi: "10.1000/second" }
  ];
  assert.equal(deduplicateSourceRecords(conflictingDOI, "europepmc").records.length, 2);

  const conflictingPMCID = [
    { title: "Hospital malnutrition screening methods", year: "2021", pmcid: "PMC1234", doi: "10.1000/same" },
    { title: "Hospital malnutrition screening methods", year: "2021", pmcid: "PMC9999", doi: "10.1000/same" }
  ];
  assert.equal(deduplicateSourceRecords(conflictingPMCID, "europepmc").records.length, 2);
});

test("cross-provider deduplication merges the same article and preserves each source rank", () => {
  const result = deduplicateAcrossProviders([
    {
      source: "openalex",
      record: {
        id: "https://openalex.org/W12345",
        doi: "https://doi.org/10.1000/shared.article",
        ids: { pmid: "https://pubmed.ncbi.nlm.nih.gov/12345678/" },
        title: "Shared clinical nutrition article",
        publication_year: 2022,
        authorships: [{ author: { display_name: "Jane Smith" } }],
        primary_location: { source: { display_name: "Clinical Nutrition" } },
        __researchmate_source_rank: 2
      }
    },
    {
      source: "pubmed",
      record: {
        pmid: "12345678",
        articleids: [{ idtype: "doi", value: "10.1000/shared.article" }],
        title: "Shared clinical nutrition article",
        pubdate: "2022",
        authors: [{ name: "Jane Smith" }],
        journal: "Clinical Nutrition",
        __researchmate_source_rank: 5
      }
    }
  ]);

  assert.equal(result.groups.length, 1);
  assert.equal(result.duplicate_count, 1);
  assert.equal(result.cross_provider_duplicate_count, 1);
  assert.equal(result.within_provider_duplicate_count, 0);
  assert.deepEqual(result.groups[0].sources, ["openalex", "pubmed"]);
  assert.deepEqual(result.groups[0].source_ranks, { openalex: 2, pubmed: 5 });
  assert.equal(result.groups[0].identity.doi, "10.1000/shared.article");
  assert.equal(result.groups[0].identity.pmid, "12345678");
});

test("cross-provider identity conflicts prevent an unsafe merge", () => {
  const result = deduplicateAcrossProviders([
    {
      source: "openalex",
      record: {
        id: "https://openalex.org/W12345",
        doi: "10.1000/shared.article",
        ids: { pmid: "12345678" },
        title: "Conflicting identifier article",
        publication_year: 2022,
        __researchmate_source_rank: 1
      }
    },
    {
      source: "pubmed",
      record: {
        doi: "10.1000/shared.article",
        pmid: "99999999",
        title: "Conflicting identifier article",
        pubdate: "2022",
        __researchmate_source_rank: 1
      }
    }
  ]);

  assert.equal(result.groups.length, 2);
  assert.equal(result.duplicate_count, 0);
  assert.equal(result.cross_provider_duplicate_count, 0);
  assert.equal(result.within_provider_duplicate_count, 0);
});

test("cross-provider fallback identity requires matching title, year and author", () => {
  const result = deduplicateAcrossProviders([
    {
      source: "europepmc",
      record: {
        title: "Clinical nutrition support in adult inpatients",
        pubYear: "2021",
        authorString: "Jane Smith, Alex Doe",
        journalTitle: "Clinical Nutrition",
        __researchmate_source_rank: 4
      }
    },
    {
      source: "doaj",
      record: {
        id: "doaj-article-1",
        bibjson: {
          title: "Clinical nutrition support in adult inpatients",
          year: "2021",
          authors: [{ name: "Jane Smith" }, { name: "Alex Doe" }],
          journal: { title: "Clinical Nutrition" }
        },
        __researchmate_source_rank: 9
      }
    }
  ]);

  assert.equal(result.groups.length, 1);
  assert.equal(result.duplicate_count, 1);
  assert.equal(result.cross_provider_duplicate_count, 1);
  assert.equal(result.within_provider_duplicate_count, 0);
  assert.deepEqual(result.groups[0].source_ranks, { europepmc: 4, doaj: 9 });
});

test("within-provider duplicates are distinguished from cross-provider duplicates", () => {
  const result = deduplicateAcrossProviders([
    {
      source: "openalex",
      record: {
        id: "https://openalex.org/W55555",
        doi: "10.1000/repeated.article",
        title: "Repeated source article",
        publication_year: 2022,
        __researchmate_source_rank: 2
      }
    },
    {
      source: "openalex",
      record: {
        id: "https://openalex.org/W55555",
        doi: "10.1000/repeated.article",
        title: "Repeated source article",
        publication_year: 2022,
        __researchmate_source_rank: 6
      }
    },
    {
      source: "pubmed",
      record: {
        pmid: "12345678",
        articleids: [{ idtype: "doi", value: "10.1000/repeated.article" }],
        title: "Repeated source article",
        pubdate: "2022",
        __researchmate_source_rank: 3
      }
    }
  ]);

  assert.equal(result.groups.length, 1);
  assert.equal(result.duplicate_count, 2);
  assert.equal(result.within_provider_duplicate_count, 1);
  assert.equal(result.cross_provider_duplicate_count, 1);
  assert.deepEqual(result.groups[0].source_ranks, { openalex: 2, pubmed: 3 });
});

test("provider relevance sorting combines query text with upstream rank", () => {
  const records = [
    {
      title: "Calcium biomarkers in older adults",
      __researchmate_source_rank: 1
    },
    {
      title: "Calcium for pre-eclampsia prevention during pregnancy",
      abstract: "This systematic review evaluates calcium supplementation.",
      __researchmate_source_rank: 10
    }
  ];

  const sorted = sortProviderRecordsByRelevance(
    records,
    "pubmed",
    "calcium supplementation preeclampsia pregnancy"
  );

  assert.equal(sorted[0].title, "Calcium for pre-eclampsia prevention during pregnancy");
});

test("ranking diagnostics retain reproducible provider and combined hybrid score components", () => {
  const providerRows = rankProviderRecordsByRelevance([
    { title: "Calcium biomarkers in older adults", __researchmate_source_rank: 1 },
    {
      title: "Calcium for pre-eclampsia prevention during pregnancy",
      abstract: "This systematic review evaluates calcium supplementation.",
      __researchmate_source_rank: 10
    }
  ], "pubmed", "calcium supplementation preeclampsia pregnancy");

  assert.equal(providerRows.length, 2);
  for (const item of providerRows) {
    assert.ok(item.ranking_inputs);
    assert.ok(typeof item.ranking_inputs.title === "string");
    assert.ok(Array.isArray(item.ranking_inputs.keywords));
    assert.ok(item.lexical_score >= 0 && item.lexical_score <= 1);
    assert.ok(item.normalized_rrf_score >= 0 && item.normalized_rrf_score <= 1);
    assert.ok(Math.abs(
      item.hybrid_score -
      (item.lexical_score * 0.7 + item.normalized_rrf_score * 0.3)
    ) < 1e-12);
  }
  assert.equal(providerRows[0].record.title,
    "Calcium for pre-eclampsia prevention during pregnancy");

  const groups = [
    { title: "Rank-only record", source_ranks: { pubmed: 1 } },
    {
      title: "Query-matching record",
      abstract: "Calcium supplementation for pre-eclampsia during pregnancy",
      source_ranks: { openalex: 8 }
    }
  ];
  const combinedRows = rankCombinedGroupsByRelevance(
    groups,
    "calcium supplementation preeclampsia pregnancy"
  );
  assert.equal(combinedRows.length, 2);
  for (const item of combinedRows) {
    assert.ok(item.ranking_inputs);
    assert.ok(typeof item.ranking_inputs.title === "string");
    assert.ok(Array.isArray(item.ranking_inputs.keywords));
    assert.ok(item.lexical_score >= 0 && item.lexical_score <= 1);
    assert.ok(item.normalized_rrf_score >= 0 && item.normalized_rrf_score <= 1);
    assert.ok(Math.abs(
      item.hybrid_score -
      (item.lexical_score * 0.7 + item.normalized_rrf_score * 0.3)
    ) < 1e-12);
  }
  assert.equal(combinedRows[0].group.title, "Query-matching record");
  assert.equal(
    combinedRows[0].ranking_inputs.abstract,
    "Calcium supplementation for pre-eclampsia during pregnancy"
  );
});

test("combined report persists the hybrid score breakdown after cross-provider deduplication", () => {
  const referenceSet = {
    articles: [{
      ...reference,
      source_presence: {
        openalex: "present",
        pubmed: "present",
        europepmc: "present",
        doaj: "absent"
      }
    }]
  };
  const matchingRecord = {
    title: "Guidelines for medical nutrition therapy in gestational diabetes",
    year: 2020,
    doi: reference.doi,
    pmid: reference.pmid,
    abstract: "Gestational diabetes nutrition therapy and pregnancy outcomes.",
    __researchmate_source_rank: 1
  };
  const providerRows = [
    {
      source: "openalex",
      fetchResult: {
        first_page_records: [{ ...matchingRecord, id: "https://openalex.org/W12345" }],
        first_page_has_more: false,
        first_page_year_candidate_count: 1
      }
    },
    {
      source: "pubmed",
      fetchResult: {
        first_page_records: [{ ...matchingRecord, pmid: reference.pmid }],
        first_page_has_more: false,
        first_page_year_candidate_count: 1
      }
    },
    {
      source: "europepmc",
      fetchResult: {
        first_page_records: [],
        first_page_has_more: false,
        first_page_year_candidate_count: 0
      }
    },
    {
      source: "doaj",
      fetchResult: {
        first_page_records: [],
        first_page_has_more: false,
        first_page_year_candidate_count: 0
      }
    }
  ];

  const result = summarizeCombinedQueryResult(
    referenceSet,
    { id: "NUTR-01", topic: "Gestational diabetes and nutrition therapy" },
    "broad",
    "relevance",
    "gestational diabetes nutrition therapy",
    providerRows
  );

  assert.equal(result.status, "completed");
  assert.equal(result.retrieved_positive_reference_count, 1);
  assert.equal(result.unique_candidate_count_after_cross_provider_deduplication, 1);
  const candidate = result.first_page_candidates[0];
  const ranking = candidate.ranking;
  assert.equal(ranking.algorithm, "query-aware-hybrid-v1");
  assert.equal(
    candidate.ranking_inputs.abstract,
    "Gestational diabetes nutrition therapy and pregnancy outcomes."
  );
  assert.ok(candidate.ranking_inputs.title_variants.includes(candidate.title));
  assert.ok(Math.abs(
    ranking.hybrid_score -
    (ranking.lexical_score * 0.7 + ranking.normalized_rrf_score * 0.3)
  ) < 0.000001);
  assert.ok(ranking.raw_rrf_score > 0);
});

test("RRF uses preserved provider ranks and title sorting breaks exact-score ties", () => {
  const score = reciprocalRankFusionScore({ openalex: 1, pubmed: 3 });
  assert.equal(score, (1 / 61) + (1 / 63));

  const groups = [
    { title: "Zeta article", year: 2022, source_ranks: { openalex: 4 } },
    { title: "Alpha article", year: 2020, source_ranks: { pubmed: 4 } },
    { title: "Shared high-rank article", year: 2024, source_ranks: { openalex: 1, pubmed: 1 } }
  ];
  const sorted = sortCombinedGroups(groups, "relevance");
  assert.equal(sorted[0].title, "Shared high-rank article");
  assert.deepEqual(
    sortCombinedGroups(groups.slice(0, 2), "relevance").map(item => item.title),
    ["Alpha article", "Zeta article"]
  );
  assert.deepEqual(
    sortCombinedGroups(groups, "year-desc").map(item => item.year),
    [2024, 2022, 2020]
  );
});

test("combined relevance reranking promotes query-matching titles over rank-only candidates", () => {
  const groups = [
    {
      title: "Unrelated article about calcium biomarkers in older adults",
      year: 2024,
      source_ranks: { pubmed: 1 }
    },
    {
      title: "Calcium for pre-eclampsia prevention during pregnancy",
      year: 2022,
      source_ranks: { openalex: 8 },
      abstract: "This systematic review evaluates calcium supplementation."
    },
    {
      title: "Pre-eclampsia and calcium supplementation in pregnancy",
      year: 2023,
      source_ranks: { europepmc: 5 },
      keywords: ["calcium", "pre-eclampsia", "pregnancy"]
    }
  ];

  const sorted = sortCombinedGroups(
    groups,
    "relevance",
    "calcium supplementation preeclampsia pregnancy"
  );

  assert.equal(sorted[0].title, "Pre-eclampsia and calcium supplementation in pregnancy");
  assert.equal(sorted[1].title, "Calcium for pre-eclampsia prevention during pregnancy");
  assert.equal(sorted[2].title, "Unrelated article about calcium biomarkers in older adults");
});

test("combined relevance reranking retains RRF as fallback when metadata has no lexical match", () => {
  const groups = [
    { title: "Alpha record", source_ranks: { openalex: 4 } },
    { title: "Beta record", source_ranks: { openalex: 1, pubmed: 1 } }
  ];

  assert.equal(
    sortCombinedGroups(groups, "relevance", "unmatched clinical concept")[0].title,
    "Beta record"
  );
});

test("year-desc prioritizes publication year and preserves input order for equal-year candidates", () => {
  const groups = [
    { title: "First source candidate", year: 2026, source_ranks: { openalex: 8 } },
    { title: "Higher RRF candidate from later source", year: 2026, source_ranks: { pubmed: 1, europepmc: 1, doaj: 1 } },
    { title: "Newer candidate", year: 2027, source_ranks: { doaj: 20 } },
    { title: "Older candidate", year: 2025, source_ranks: { openalex: 1 } }
  ];

  assert.ok(
    reciprocalRankFusionScore(groups[1].source_ranks) >
    reciprocalRankFusionScore(groups[0].source_ranks)
  );
  assert.deepEqual(
    sortCombinedGroups(groups, "year-desc").map(item => item.title),
    [
      "Newer candidate",
      "First source candidate",
      "Higher RRF candidate from later source",
      "Older candidate"
    ]
  );
});

test("matching DOI with a conflicting PMID is not accepted as the same record", () => {
  const result = matchReferenceToRecord(reference, {
    pmid: "99999999",
    doi: "10.1016/j.jand.2019.04.002"
  }, "openalex");
  assert.equal(result.matched, false);
  assert.equal(result.reason, "strong_identifier_conflict");
});

test("a record with conflicting DOI values cannot produce a false positive hit", () => {
  const result = matchReferenceToRecord(reference, {
    doi: "10.1016/j.jand.2019.04.002",
    articleids: [
      { idtype: "doi", value: "10.9999/different.record" }
    ]
  }, "pubmed");

  assert.equal(result.matched, false);
  assert.equal(result.reason, "intra_record_identifier_conflict");
  assert.deepEqual(result.conflicting_fields, ["doi"]);
});

test("conflicting candidate identity is unresolved rather than counted as a retrieval miss", () => {
  const summary = summarizeQueryResult(
    { articles: [reference] },
    { id: "NUTR-01", topic: "Clinical nutrition" },
    "pubmed",
    "broad",
    "relevance",
    "gestational diabetes nutrition therapy",
    {
      records: [{
        doi: "10.1016/j.jand.2019.04.002",
        articleids: [
          { idtype: "doi", value: "10.9999/different.record" }
        ]
      }],
      pages_fetched: 1,
      unique_candidate_count: 1,
      has_more: false
    },
    null
  );

  assert.equal(summary.status, "completed");
  assert.equal(summary.eligible_positive_reference_count, 1);
  assert.equal(summary.assessable_positive_reference_count, 0);
  assert.deepEqual(summary.unresolved_positive_reference_ids, ["NUTR-01-R01"]);
  assert.deepEqual(summary.not_retrieved_positive_reference_ids, []);
  assert.equal(summary.retrieved_positive_reference_count, 0);
  assert.equal(summary.retrieval_rate_first_page, null);
  assert.equal(summary.identity_conflicts[0].reason, "intra_record_identifier_conflict");
});

test("unrelated conflicting identifiers remain a confirmed no-hit, not an unresolved reference", () => {
  const result = matchReferenceToRecord(reference, {
    doi: "10.9999/unrelated.first",
    articleids: [
      { idtype: "doi", value: "10.9999/unrelated.second" }
    ]
  }, "pubmed");

  assert.equal(result.matched, false);
  assert.equal(result.reason, "no_exact_identifier_match");
});

test("equivalent DOI representations inside one record do not create a conflict", () => {
  const result = matchReferenceToRecord(reference, {
    doi: "https://doi.org/10.1016/j.jand.2019.04.002",
    articleids: [
      { idtype: "doi", value: "10.1016/j.jand.2019.04.002" }
    ]
  }, "pubmed");

  assert.equal(result.matched, true);
  assert.equal(result.reason, "exact_doi");
});

test("unrelated records with different identifiers are not identity conflicts", () => {
  const result = matchReferenceToRecord(reference, {
    pmid: "99999999",
    doi: "10.9999/unrelated.article"
  }, "europepmc");
  assert.equal(result.matched, false);
  assert.equal(result.reason, "no_exact_identifier_match");
});

test("frontend publication-year mapping is replicated for each provider", () => {
  assert.equal(frontendVisibleYear({ publication_year: 2026 }, "openalex"), 2026);
  assert.equal(frontendVisibleYear({ epubdate: "2025 Sep 10", pubdate: "2027 Jan" }, "pubmed"), 2025);
  assert.equal(frontendVisibleYear({ epubdate: "2027 Jan", pubdate: "2026 Dec" }, "pubmed"), 2026);
  assert.equal(frontendVisibleYear({ pubdate: "2027 Jan" }, "pubmed"), 2027);
  assert.equal(frontendVisibleYear({ pubYear: "2026" }, "europepmc"), 2026);
  assert.equal(frontendVisibleYear({ bibjson: { year: "2025" } }, "doaj"), 2025);
});

test("future-year records are excluded by first-publication year, not later print issue year", () => {
  const rows = [
    { pmid: "1", pubdate: "2027 Jan" },
    { pmid: "2", pubdate: "2026 Dec" },
    { pmid: "3", pubdate: "2025 Nov" },
    { pmid: "4", epubdate: "2025 Sep 10", pubdate: "2027 Jan" },
    { pmid: "5", epubdate: "2027 Jan", pubdate: "2025 Dec" }
  ];
  assert.deepEqual(
    filterFutureYearRecords(rows, "pubmed", 2026).map(row => row.pmid),
    ["2", "3", "4", "5"]
  );
});

test("a record without a parsed year remains visible, matching the frontend", () => {
  const rows = [
    { pmid: "1", pubdate: "" },
    { pmid: "2", pubdate: "2027 Jan" }
  ];
  assert.deepEqual(
    filterFutureYearRecords(rows, "pubmed", 2026).map(row => row.pmid),
    ["1"]
  );
});

test("combined relevance page is complete when 20 unique initial-page records are available", () => {
  const providerRows = ["openalex", "pubmed", "europepmc", "doaj"].map(source => ({
    source,
    fetchResult: {
      first_page_records: Array.from({ length: 20 }, (_, index) => ({ id: source + "-" + index })),
      first_page_year_candidate_count: 20,
      first_page_has_more: true
    }
  }));

  const result = assessCombinedFirstPageCompleteness(providerRows, "relevance", 20);
  assert.equal(result.status, "completed");
  assert.equal(result.reason, null);
});

test("DOAJ year-desc combined candidates retain the full bounded 100-record window", () => {
  const records = Array.from({ length: 20 }, (_, index) => ({ id: "visible-" + index }));
  const combinedRecords = Array.from({ length: 60 }, (_, index) => ({ id: "doaj-" + index }));
  const selected = getCombinedCandidateRecords("doaj", {
    records,
    combined_records: combinedRecords,
    first_page_records: Array(100).fill({})
  }, "year-desc");
  assert.equal(selected.length, 60);
  assert.equal(selected[0].id, "doaj-0");
  assert.equal(getCombinedCandidateRecords("doaj", { records }, "relevance").length, 20);
});

test("provider follow-up pagination errors keep combined first-page scores unscored", () => {
  const providerRows = [
    { source: "openalex", fetchResult: { records: Array(20).fill({}), first_page_records: Array(20).fill({}), has_more: false } },
    { source: "pubmed", fetchResult: { records: Array(20).fill({}), first_page_records: Array(20).fill({}), has_more: false, pagination_error: "cursor request failed" } }
  ];
  const result = assessCombinedFirstPageCompleteness(providerRows, "year-desc", 30);
  assert.equal(result.status, "incomplete");
  assert.equal(result.reason, "one_or_more_provider_pagination_windows_incomplete");
  assert.deepEqual(result.incomplete_sources, ["pubmed"]);
});

test("combined relevance page is incomplete when fewer than 20 visible unique records remain and a provider has more", () => {
  const providerRows = [
    { source: "openalex", fetchResult: { records: [], first_page_records: [], first_page_year_candidate_count: 20, first_page_has_more: true, has_more: true } },
    { source: "pubmed", fetchResult: { records: [], first_page_records: [], first_page_year_candidate_count: 20, first_page_has_more: true, has_more: true } }
  ];

  const result = assessCombinedFirstPageCompleteness(providerRows, "relevance", 17);
  assert.equal(result.status, "incomplete");
  assert.equal(result.reason, "visible_cross_provider_candidate_pool_has_fewer_than_20_while_a_provider_reports_more");
  assert.deepEqual(result.incomplete_sources, ["openalex", "pubmed"]);
});

test("combined year-desc page is complete after provider cursors fill 20 valid candidates", () => {
  const providerRows = [
    { source: "openalex", fetchResult: { records: Array(20).fill({}), first_page_records: Array(20).fill({}), first_page_year_candidate_count: 20, first_page_has_more: true, has_more: true } },
    { source: "pubmed", fetchResult: { records: Array(20).fill({}), first_page_records: Array(11).fill({}), first_page_year_candidate_count: 11, first_page_has_more: true, has_more: true } },
    { source: "europepmc", fetchResult: { records: Array(20).fill({}), first_page_records: Array(20).fill({}), first_page_year_candidate_count: 20, first_page_has_more: true, has_more: true } },
    { source: "doaj", fetchResult: { records: Array(20).fill({}), combined_records: Array(60).fill({}), first_page_records: Array(60).fill({}), first_page_year_candidate_count: 60, first_page_has_more: false, has_more: false } }
  ];

  const result = assessCombinedFirstPageCompleteness(providerRows, "year-desc", 45);
  assert.equal(result.status, "completed");
  assert.equal(result.reason, null);
  assert.deepEqual(result.incomplete_sources, []);
});

test("combined year-desc page remains incomplete when a provider still has fewer than 20 candidates and more pages", () => {
  const providerRows = [
    { source: "openalex", fetchResult: { records: Array(20).fill({}), first_page_records: Array(20).fill({}), has_more: true } },
    { source: "pubmed", fetchResult: { records: Array(19).fill({}), first_page_records: Array(11).fill({}), has_more: true } },
    { source: "europepmc", fetchResult: { records: Array(20).fill({}), first_page_records: Array(20).fill({}), has_more: true } },
    { source: "doaj", fetchResult: { records: Array(20).fill({}), combined_records: Array(60).fill({}), first_page_records: Array(60).fill({}), has_more: false } }
  ];

  const result = assessCombinedFirstPageCompleteness(providerRows, "year-desc", 45);
  assert.equal(result.status, "incomplete");
  assert.equal(result.reason, "year_desc_provider_has_fewer_than_20_visible_candidates_and_reports_more");
  assert.deepEqual(result.incomplete_sources, ["pubmed"]);
});

test("year-desc treats 20 raw records with a within-provider duplicate as only 19 unique year candidates", () => {
  const first = {
    id: "https://openalex.org/W1000",
    doi: "10.1000/unique-window.1",
    title: "First unique article in the provider window",
    publication_year: 2024
  };
  const raw = [
    first,
    ...Array.from({ length: 18 }, (_, index) => ({
      id: "https://openalex.org/W" + (1001 + index),
      doi: "10.1000/unique-window." + (index + 2),
      title: "Unique provider article " + (index + 2),
      publication_year: 2023
    })),
    { ...first, __researchmate_source_rank: 20 }
  ];
  const unique = deduplicateSourceRecords(raw, "openalex");
  assert.equal(raw.length, 20);
  assert.equal(unique.records.length, 19);

  const providerRows = [
    { source: "openalex", fetchResult: {
      records: unique.records,
      first_page_records: raw,
      first_page_year_candidate_count: unique.records.length,
      first_page_has_more: true,
      has_more: true
    } },
    { source: "pubmed", fetchResult: {
      records: Array(20).fill({}),
      first_page_records: Array(20).fill({}),
      first_page_year_candidate_count: 20,
      first_page_has_more: true,
      has_more: true
    } },
    { source: "europepmc", fetchResult: {
      records: Array(20).fill({}),
      first_page_records: Array(20).fill({}),
      first_page_year_candidate_count: 20,
      first_page_has_more: true,
      has_more: true
    } },
    { source: "doaj", fetchResult: {
      records: Array(20).fill({}),
      combined_records: Array(100).fill({}),
      first_page_records: Array(100).fill({}),
      first_page_year_candidate_count: 100,
      first_page_has_more: false,
      has_more: false
    } }
  ];

  const result = assessCombinedFirstPageCompleteness(providerRows, "year-desc", 45);
  assert.equal(result.status, "incomplete");
  assert.equal(result.reason, "year_desc_provider_has_fewer_than_20_visible_candidates_and_reports_more");
  assert.deepEqual(result.incomplete_sources, ["openalex"]);

  const runnerSource = readFileSync(
    new URL("../validation/run-known-item-retrieval.mjs", import.meta.url),
    "utf8"
  );
  assert.match(runnerSource, /firstPageYearCandidateCount = deduplicateSourceRecords\(/);
});

test("frontend fallback identity merges count a provider's first unique year candidate exactly once", () => {
  const frontendSource = readFileSync(
    new URL("../index.html", import.meta.url),
    "utf8"
  );
  const fallbackBlock = frontendSource.match(
    /if \(fallbackMatches\.size === 1\) \{([\s\S]*?)\n    \}/
  )?.[1];

  assert.ok(fallbackBlock, "frontend fallback-merge branch must exist");
  assert.match(
    fallbackBlock,
    /if \(publicationYear && !existing\.sourceRanks\?\.\[source\]\) \{\s*state\.bySource\[source\]\.yearCandidateCount \+= 1;\s*\}/
  );
});

test("year-sort provider buffers are re-sorted when a cross-provider merge fills a missing year", () => {
  const enrichedFromOtherProvider = {
    title: "Previously undated indexed article",
    year: ""
  };
  const olderArticle = { title: "Older article", year: "2021" };
  const pubmedRecent = { title: "PubMed recent", year: "2024" };
  const pubmedOlder = { title: "PubMed older", year: "2022" };

  const sourceStates = {
    openalex: { mergeBuffer: [olderArticle, enrichedFromOtherProvider] },
    pubmed: { mergeBuffer: [pubmedRecent, pubmedOlder] },
    europepmc: { mergeBuffer: [] }
  };
  const sources = ["openalex", "pubmed", "europepmc"];
  const compareYearDesc = (left, right) =>
    (Number(right.year) || 0) - (Number(left.year) || 0);

  // Before the metadata merge, the undated record correctly sits last.
  assert.deepEqual(sourceStates.openalex.mergeBuffer, [
    olderArticle,
    enrichedFromOtherProvider
  ]);

  // A later provider contributes a valid publication year to the same article.
  enrichedFromOtherProvider.year = "2025";
  const sortedBuffers = resortProviderMergeBuffers(
    sourceStates,
    sources,
    compareYearDesc
  );

  assert.equal(sortedBuffers, 3);
  assert.deepEqual(sourceStates.openalex.mergeBuffer, [
    enrichedFromOtherProvider,
    olderArticle
  ]);
  assert.deepEqual(sourceStates.pubmed.mergeBuffer, [
    pubmedRecent,
    pubmedOlder
  ]);
});

test("frontend invokes provider-buffer re-sorting after merging each source page", () => {
  const frontendSource = readFileSync(
    new URL("../index.html", import.meta.url),
    "utf8"
  );

  assert.match(
    frontendSource,
    /import \{ resortProviderMergeBuffers \} from "\.\/retrieval-sort\.mjs";/
  );
  assert.match(
    frontendSource,
    /function addUniqueArticles\([\s\S]*?resortProviderMergeBuffers\(\s*state\.bySource,\s*state\.sources,\s*compareYearArticles\s*\)/
  );
});

test("combined year-desc page can complete with fewer than 20 results when no source reports more", () => {
  const providerRows = [
    { source: "openalex", fetchResult: { first_page_records: Array(8).fill({}), first_page_year_candidate_count: 8, first_page_has_more: false } },
    { source: "pubmed", fetchResult: { first_page_records: Array(5).fill({}), first_page_year_candidate_count: 5, first_page_has_more: false } }
  ];

  const result = assessCombinedFirstPageCompleteness(providerRows, "year-desc", 13);
  assert.equal(result.status, "completed");
});

test("combined first-page errors are reported even when other sources return candidates", () => {
  const providerRows = [
    { source: "openalex", fetchResult: { first_page_records: Array(20).fill({}), first_page_year_candidate_count: 20, first_page_has_more: false } },
    { source: "pubmed", error: "HTTP 503", fetchResult: null }
  ];

  const result = assessCombinedFirstPageCompleteness(providerRows, "relevance", 20);
  assert.equal(result.status, "error");
  assert.deepEqual(result.provider_errors, [{ source: "pubmed", error: "HTTP 503" }]);
});

test("combined results mirror frontend-visible provider candidate windows and preserve ranking audit", () => {
  const runnerSource = readFileSync(new URL("../validation/run-known-item-retrieval.mjs", import.meta.url), "utf8");
  assert.match(runnerSource, /getCombinedCandidateRecords\(row\.source, row\.fetchResult, sortMode\)/);
  assert.match(runnerSource, /fetchResult\.combined_records/);
  assert.match(runnerSource, /fetchResult\.records/);
  assert.match(runnerSource, /combined_first_page_only: false/);
  assert.match(runnerSource, /schema_version: "1\.9\.0"/);
  assert.match(runnerSource, /score_breakdown_persisted: true/);
  assert.match(runnerSource, /score_inputs_persisted: true/);
  assert.match(runnerSource, /score_input_fields/);
  assert.match(runnerSource, /normalized_rrf_score/);
  assert.match(runnerSource, /hybrid_score/);
  assert.match(runnerSource, /max_concurrent_requests_per_provider: 1/);
});

test("provider-specific retrieval is distinguished from the combined All-provider page", () => {
  const runnerSource = readFileSync(new URL("../validation/run-known-item-retrieval.mjs", import.meta.url), "utf8");
  assert.match(runnerSource, /source_selection_mode: SOURCES\.length > 1/);
  assert.match(runnerSource, /combined_all_mode_tested: SOURCES\.length > 1/);
  assert.match(runnerSource, /combined_results/);
  assert.match(runnerSource, /reciprocalRankFusionScore/);
  assert.match(runnerSource, /combined_first_page_only: false/);
  assert.match(runnerSource, /DOI, PMID, PMCID, and OpenAlex Work ID/);
  assert.match(runnerSource, /worker_validation_scope:/);
  assert.match(runnerSource, /does not execute a worker/);
  assert.match(runnerSource, /RESEARCHMATE_SOURCES/);
  assert.match(runnerSource, /RESEARCHMATE_REPORT_PATH/);
  assert.match(runnerSource, /new URL\(WORKER_URL\)\.hostname\.toLowerCase\(\) === "researchmate-api\.baliemmm\.workers\.dev"/);
});

test("failed provider requests are unresolved and never counted as retrieval misses", () => {
  const referenceSet = { articles: [reference] };
  const benchmarkCase = { id: "NUTR-01", topic: "Gestational diabetes and nutrition therapy" };
  const result = summarizeQueryResult(
    referenceSet,
    benchmarkCase,
    "openalex",
    "broad",
    "year-desc",
    "gestational diabetes nutrition therapy",
    null,
    "Upstream HTTP 503"
  );
  assert.equal(result.status, "error");
  assert.equal(result.retrieved_positive_reference_count, null);
  assert.equal(result.retrieval_rate_first_page, null);
  assert.equal(result.not_retrieved_positive_reference_ids, null);
});

test("pagination cap is reported as incomplete rather than scored as a miss", () => {
  const referenceSet = { articles: [reference] };
  const benchmarkCase = { id: "NUTR-01", topic: "Gestational diabetes and nutrition therapy" };
  const result = summarizeQueryResult(
    referenceSet,
    benchmarkCase,
    "openalex",
    "broad",
    "year-desc",
    "gestational diabetes nutrition therapy",
    {
      records: [],
      candidate_count_received: 400,
      unique_candidate_count: 7,
      pages_fetched: 20,
      pagination_cap_reached: true,
      request_url: "https://example.org/query"
    },
    ""
  );
  assert.equal(result.status, "incomplete");
  assert.equal(result.retrieved_positive_reference_count, null);
  assert.equal(result.retrieval_rate_first_page, null);
  assert.equal(result.not_retrieved_positive_reference_ids, null);
  assert.equal(result.pagination_cap_reached, true);
});

test("pagination cap is detected exactly at the configured request limit", () => {
  assert.equal(paginationCapReached(19, true, 19, 20), false);
  assert.equal(paginationCapReached(19, true, 20, 20), true);
  assert.equal(paginationCapReached(20, true, 20, 20), false);
  assert.equal(paginationCapReached(19, false, 20, 20), false);
  assert.equal(paginationCapReached(19, true, 49, 50), false);
  assert.equal(paginationCapReached(19, true, 50, 50), true);
});

test("candidate title and publication-year precedence mirror frontend mapArticle", () => {
  const result = summarizeQueryResult(
    { articles: [reference] },
    { id: "NUTR-01", topic: "Gestational diabetes and nutrition therapy" },
    "openalex",
    "broad",
    "relevance",
    "gestational diabetes nutrition therapy",
    {
      records: [{
        title: "Frontend-selected title",
        display_name: "Alternate display name",
        year: "2023",
        publication_year: 2020,
        doi: reference.doi,
        ids: { pmid: reference.pmid }
      }],
      request_url: "https://example.org/query",
      pages_fetched: 1,
      unique_candidate_count: 1
    },
    ""
  );
  assert.equal(result.first_page_candidates[0].title, "Frontend-selected title");
  assert.equal(result.first_page_candidates[0].year, 2023);
  assert.equal(result.first_page_candidates[0].ranking.algorithm, "query-aware-hybrid-v1");
  assert.equal(result.first_page_candidates[0].ranking_inputs.title, "Frontend-selected title");
  assert.equal(result.first_page_candidates[0].ranking_inputs.abstract, "");
  assert.ok(Math.abs(
    result.first_page_candidates[0].ranking.hybrid_score -
    (
      result.first_page_candidates[0].ranking.lexical_score * 0.7 +
      result.first_page_candidates[0].ranking.normalized_rrf_score * 0.3
    )
  ) < 0.000001);
  assert.equal(result.below_min_year_records_filtered, null);
  assert.equal(result.missing_or_unparseable_year_records_filtered, null);
});

test("DOAJ year-filter counters are preserved in query summaries", () => {
  const result = summarizeQueryResult(
    { articles: [reference] },
    { id: "NUTR-01", topic: "Gestational diabetes and nutrition therapy" },
    "doaj",
    "broad",
    "year-desc",
    "gestational diabetes nutrition therapy",
    {
      records: [],
      candidate_count_received: 7,
      candidate_count_after_year_filter: 2,
      below_min_year_records_filtered: 1,
      future_year_records_filtered: 1,
      missing_or_unparseable_year_records_filtered: 3,
      unique_candidate_count: 2,
      pages_fetched: 1
    },
    ""
  );
  assert.equal(result.candidate_count_received - result.candidate_count_after_year_filter, 5);
  assert.equal(result.below_min_year_records_filtered, 1);
  assert.equal(result.future_year_records_filtered, 1);
  assert.equal(result.missing_or_unparseable_year_records_filtered, 3);
});

test("query summaries retain selected sort mode", () => {
  const result = summarizeQueryResult(
    { articles: [reference] },
    { id: "NUTR-01", topic: "Gestational diabetes and nutrition therapy" },
    "openalex",
    "focused",
    "relevance",
    "gestational diabetes nutrition therapy",
    {
      records: [{
        doi: reference.doi,
        ids: { pmid: reference.pmid },
        display_name: "A matching reference record"
      }],
      request_url: "https://example.org/query",
      pages_fetched: 1,
      unique_candidate_count: 1
    },
    ""
  );
  assert.equal(result.sort_mode, "relevance");
  assert.equal(result.retrieved_positive_reference_count, 1);
  assert.equal(result.retrieval_rate_first_page, 1);
});


test("DOAJ query builder applies the benchmark year range before the provider result window", () => {
  const options = {
    yearFrom: 2020,
    yearTo: 2022,
    minYear: 2010,
    currentYear: 2026,
    exact: false
  };
  const query = buildDOAJArticleQuery("gestational diabetes nutrition", options);
  const baseQuery = buildSearchQuery("gestational diabetes nutrition", "doaj", false);

  assert.equal(query, "(" + baseQuery + ") AND bibjson.year:[2020 TO 2022]");
});

test("DOAJ shared query builder preserves exact-phrase mode and default year bounds", () => {
  const currentYear = 2026;
  const rawQuery = "gestational diabetes";
  const exactQuery = buildDOAJArticleQuery(rawQuery, {
    yearFrom: "",
    yearTo: "",
    minYear: 2010,
    currentYear,
    exact: true
  });
  const exactBase = buildSearchQuery(rawQuery, "doaj", true);

  assert.equal(exactQuery, "(" + exactBase + ") AND bibjson.year:[2010 TO 2026]");
  assert.notEqual(
    exactQuery,
    buildDOAJArticleQuery(rawQuery, {
      yearFrom: 2010,
      yearTo: 2026,
      minYear: 2010,
      currentYear,
      exact: false
    })
  );
});

test("DOAJ shared query builder rejects invalid ranges before making a provider request", () => {
  const base = { minYear: 2010, currentYear: 2026 };
  assert.throws(
    () => buildDOAJArticleQuery("hypertension", { ...base, yearFrom: 2023, yearTo: 2022 }),
    /Rentang tahun untuk pencarian DOAJ tidak valid/
  );
  assert.throws(
    () => buildDOAJArticleQuery("hypertension", { ...base, yearFrom: 2009, yearTo: 2022 }),
    /Rentang tahun untuk pencarian DOAJ tidak valid/
  );
  assert.throws(
    () => buildDOAJArticleQuery("hypertension", { ...base, yearFrom: 2020, yearTo: 2027 }),
    /Rentang tahun untuk pencarian DOAJ tidak valid/
  );
  assert.throws(
    () => buildDOAJArticleQuery("hypertension", { ...base, yearFrom: 2020.5, yearTo: 2022 }),
    /Rentang tahun untuk pencarian DOAJ tidak valid/
  );
});

test("frontend and known-item runner import the same DOAJ query builder", () => {
  const frontendSource = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const runnerSource = readFileSync(
    new URL("../validation/run-known-item-retrieval.mjs", import.meta.url),
    "utf8"
  );

  assert.match(
    frontendSource,
    /import \{ buildDOAJArticleQuery \} from "\.\/retrieval-query\.mjs";/
  );
  assert.match(
    frontendSource,
    /function buildDOAJQuery\([\s\S]*?return buildDOAJArticleQuery\(rawQuery, \{[\s\S]*?exact: state\.exact/
  );
  assert.match(
    runnerSource,
    /import \{ buildDOAJArticleQuery \} from "\.\.\/retrieval-query\.mjs";/
  );
  assert.match(
    runnerSource,
    /const query = buildDOAJArticleQuery\(rawQuery, \{[\s\S]*?exact: false/
  );
  assert.match(runnerSource, /doaj_year_filter_applied_upstream: true/);
});


test("benchmark run status distinguishes a completed runner from partial provider data", () => {
  const result = summarizeBenchmarkRunStatus({
    results: [
      { status: "completed" },
      { status: "error" },
      { status: "incomplete" },
      { status: "completed" }
    ],
    combined_results: [
      { status: "error" },
      { status: "incomplete" },
      { status: "completed" }
    ]
  });

  assert.deepEqual(result, {
    status: "partial",
    provider_completed: 2,
    provider_errors: 1,
    provider_incomplete: 1,
    provider_total: 4,
    combined_completed: 1,
    combined_errors: 1,
    combined_incomplete: 1,
    combined_total: 3,
    total_non_completed_rows: 4
  });
});

test("benchmark run status is complete only when all provider and combined rows completed", () => {
  assert.deepEqual(
    summarizeBenchmarkRunStatus({
      results: [{ status: "completed" }, { status: "completed" }],
      combined_results: [{ status: "completed" }]
    }),
    {
      status: "complete",
      provider_completed: 2,
      provider_errors: 0,
      provider_incomplete: 0,
      provider_total: 2,
      combined_completed: 1,
      combined_errors: 0,
      combined_incomplete: 0,
      combined_total: 1,
      total_non_completed_rows: 0
    }
  );
});


test("PubMed EFetch metadata coverage is measured from the same fields used by relevance ranking", () => {
  const coverage = summarizeMetadataCoverage([
    {
      pmid: "31201104",
      title: "Nutrition therapy in pregnancy",
      abstractText: "Medical nutrition therapy for gestational diabetes.",
      meshHeadings: ["Diabetes, Gestational", "Pregnancy"],
      keywords: ["Medical nutrition therapy"]
    },
    {
      pmid: "40000001",
      title: "A record without metadata"
    }
  ], "pubmed");

  assert.deepEqual(coverage, {
    candidate_count: 2,
    records_with_abstract: 1,
    records_with_keywords: 1,
    records_with_abstract_or_keywords: 1,
    keyword_values: 3
  });
});


test("PubMed Preview benchmark waits for production baseline to avoid overlapping NCBI quota use", () => {
  const workflowSource = readFileSync(
    new URL("../.github/workflows/known-item-retrieval-pilot.yml", import.meta.url),
    "utf8"
  );
  assert.match(
    workflowSource,
    /pubmed-preview-pilot:\s+needs: retrieval-pilot/
  );
  assert.match(
    workflowSource,
    /name: Check isolated Preview Worker availability[\s\S]*?method: "OPTIONS"/
  );
  assert.match(workflowSource, /available=true/);
  assert.match(workflowSource, /available=false/);
  assert.match(workflowSource, /error_code === 1042/);
  assert.match(workflowSource, /<title>Page not found/);
  assert.match(workflowSource, /Verify PubMed Preview benchmark contains only completed rows/);
  assert.match(workflowSource, /relevanceRows\.length !== 10/);
  assert.match(workflowSource, /yearDescRows\.length !== 10/);
  assert.match(workflowSource, /metadata\?\.status !== "complete"/);
  assert.match(workflowSource, /metadata\?\.matched_records !== 20/);
  assert.match(workflowSource, /metadata\?\.enriched_records !== 20/);
  assert.match(workflowSource, /chronological_sort_does_not_use_relevance_metadata/);
  assert.match(
    workflowSource,
    /if: steps\.preview\.outputs\.available == 'true'[\s\S]*?run: sleep 2/
  );
  assert.match(
    workflowSource,
    /if: always\(\) && steps\.preview\.outputs\.available == 'true'/
  );
});


test("documentation-only pull-request edits do not rerun expensive CI workflows", () => {
  for (const workflowPath of [
    "../.github/workflows/researchmate-tests.yml",
    "../.github/workflows/browser-e2e.yml"
  ]) {
    const workflowSource = readFileSync(
      new URL(workflowPath, import.meta.url),
      "utf8"
    );
    assert.ok(
      workflowSource.includes([
        "pull_request:",
        "    branches:",
        "      - main",
        "    paths-ignore:",
        '      - "**/*.md"'
      ].join("\n"))
    );
    assert.match(workflowSource, /workflow_dispatch:/);
  }
});
