import { readFile, writeFile, appendFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { buildSearchQuery } from "../research-query-engine.mjs";
import { buildDOAJArticleQuery } from "../retrieval-query.mjs";
import { createArticleRelevanceScorer } from "../article-relevance.mjs";
import { extractArticleSearchMetadata } from "../article-metadata.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REFERENCE_PATH = path.join(ROOT, "validation", "known-item-reference-set-v1.json");
const BENCHMARK_PATH = path.join(ROOT, "validation", "clinical-query-benchmark-v1.json");
const REPORT_PATH = process.env.RESEARCHMATE_REPORT_PATH
  ? path.resolve(ROOT, process.env.RESEARCHMATE_REPORT_PATH)
  : path.join(ROOT, "validation", "known-item-retrieval-results-latest.json");

const ALL_SOURCES = ["openalex", "pubmed", "europepmc", "doaj"];
const requestedSources = String(process.env.RESEARCHMATE_SOURCES || "")
  .split(",")
  .map(source => source.trim().toLowerCase())
  .filter(Boolean);
const SOURCES = requestedSources.length ? [...new Set(requestedSources)] : ALL_SOURCES;
const invalidSources = SOURCES.filter(source => !ALL_SOURCES.includes(source));
if (!SOURCES.length || invalidSources.length || SOURCES.length !== (requestedSources.length || ALL_SOURCES.length)) {
  throw new Error("RESEARCHMATE_SOURCES must be a unique comma-separated subset of: " + ALL_SOURCES.join(", "));
}
const QUERY_TYPES = ["broad", "focused"];
const SORT_MODES = ["year-desc", "relevance"];
const PAGE_SIZE = 20;
const DOAJ_CANDIDATE_WINDOW = 100;
const MIN_YEAR = 2010;
const CURRENT_YEAR = new Date().getUTCFullYear();
const DEFAULT_WORKER_URL = "https://researchmate-api.baliemmm.workers.dev/";
const WORKER_URL = process.env.RESEARCHMATE_WORKER_URL || DEFAULT_WORKER_URL;
const IS_PRODUCTION_WORKER = (() => {
  try {
    return new URL(WORKER_URL).hostname.toLowerCase() === "researchmate-api.baliemmm.workers.dev";
  } catch {
    return false;
  }
})();
const TIMEOUT_MS = 35_000;
const MAX_ATTEMPTS = 3;
const USER_AGENT = "ResearchMate-known-item-retrieval-validation/1.0 (https://github.com/iqbalibrahim20-cell/ResearchMate-AI)";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function normalizeDOI(value) {
  return String(value || "")
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .replace(/[.,;]+$/g, "")
    .trim()
    .toLowerCase();
}

export function normalizePMID(value) {
  let text = String(value || "").trim();
  const urlMatch = text.match(
    /^https?:\/\/(?:www\.)?pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)(?:\/|$)/i
  );
  if (urlMatch) text = urlMatch[1];
  text = text.replace(/^PMID\s*:\s*/i, "").replace(/\/+$/, "");
  if (!/^\d{1,10}$/.test(text)) return "";
  const normalized = text.replace(/^0+(?=\d)/, "");
  return normalized && normalized !== "0" ? normalized : "";
}


export function paginationCapReached(visibleUniqueCount, hasMore, pagesFetched, maxPages) {
  return visibleUniqueCount < PAGE_SIZE &&
    hasMore === true &&
    Number.isInteger(pagesFetched) &&
    Number.isInteger(maxPages) &&
    pagesFetched >= maxPages;
}

export function normalizePMCID(value) {
  let text = String(value || "").trim();
  const urlMatch = text.match(
    /^https?:\/\/(?:www\.)?(?:ncbi\.nlm\.nih\.gov\/pmc\/articles|pmc\.ncbi\.nlm\.nih\.gov\/articles)\/(?:PMC)?(\d+)(?:\.\d+)?(?:\/|$)/i
  );
  if (urlMatch) text = urlMatch[1];
  text = text.replace(/^PMCID\s*:\s*/i, "").replace(/\/+$/, "").replace(/^PMC/i, "");
  const accession = text.match(/^(\d+)(?:\.\d+)?$/);
  return accession ? accession[1].replace(/^0+(?=\d)/, "") : "";
}

export function normalizeOpenAlexId(value) {
  const text = String(value || "").trim();
  return /^https:\/\/openalex\.org\/W\d+\/?$/i.test(text)
    ? text.replace(/\/$/, "").toLowerCase()
    : "";
}

function isValidDOI(value) {
  return value.length <= 500 &&
    /^10\.\d{4,9}\/\S+$/i.test(value) &&
    !/[\u0000-\u001F\u007F]/.test(value);
}

function asArray(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}


function recordArticleObject(record, source) {
  const item = record?.article && typeof record.article === "object"
    ? record.article
    : record;
  return source === "doaj" ? (record?.bibjson || {}) : item;
}

function normalizeCandidateSet(values, normalizer) {
  return new Set(values.map(normalizer).filter(Boolean));
}

function extractRecordIdentifierSets(record, source) {
  const article = recordArticleObject(record, source);
  const doiCandidates = [
    article?.doi,
    article?.DOI,
    article?.ids?.doi,
    ...asArray(article?.articleids)
      .filter(entry => entry?.idtype === "doi")
      .map(entry => entry?.value),
    ...asArray(article?.identifier)
      .filter(entry => String(entry?.type || "").toLowerCase() === "doi")
      .flatMap(entry => [entry?.id, entry?.value])
  ];
  const pmidCandidates = [
    article?.pmid,
    article?.uid,
    article?.ids?.pmid,
    ...asArray(article?.articleids)
      .filter(entry => ["pubmed", "pmid"].includes(String(entry?.idtype || "").toLowerCase()))
      .map(entry => entry?.value)
  ];
  const pmcidCandidates = [
    article?.pmcid,
    article?.ids?.pmcid,
    ...asArray(article?.articleids)
      .filter(entry => String(entry?.idtype || "").toLowerCase() === "pmc")
      .map(entry => entry?.value)
  ];

  return {
    doi: normalizeCandidateSet(doiCandidates, value => {
      const normalized = normalizeDOI(value);
      return isValidDOI(normalized) ? normalized : "";
    }),
    pmid: normalizeCandidateSet(pmidCandidates, normalizePMID),
    pmcid: normalizeCandidateSet(pmcidCandidates, normalizePMCID),
    openAlexId: normalizeCandidateSet([article?.id], normalizeOpenAlexId)
  };
}

export function extractRecordIdentifiers(record, source) {
  const values = extractRecordIdentifierSets(record, source);
  return {
    doi: [...values.doi][0] || "",
    pmid: [...values.pmid][0] || "",
    pmcid: [...values.pmcid][0] || "",
    openAlexId: [...values.openAlexId][0] || ""
  };
}

export function matchReferenceToRecord(reference, record, source) {
  const expected = {
    doi: normalizeDOI(reference?.doi),
    pmid: normalizePMID(reference?.pmid)
  };
  const identifierSets = extractRecordIdentifierSets(record, source);
  const conflictingFields = Object.entries(identifierSets)
    .filter(([field, values]) =>
      values.size > 1 &&
      Boolean(expected[field]) &&
      values.has(expected[field])
    )
    .map(([field]) => field);
  const actual = Object.fromEntries(
    Object.entries(identifierSets).map(([field, values]) => [
      field,
      [...values][0] || ""
    ])
  );

  // Do not accept a hit just because the first candidate identifier happens
  // to match when the same provider record contains multiple conflicting
  // values for a strong identifier field.
  if (conflictingFields.length) {
    return {
      matched: false,
      reason: "intra_record_identifier_conflict",
      expected,
      actual,
      conflicting_fields: conflictingFields
    };
  }

  const doiMatch = Boolean(expected.doi && actual.doi && expected.doi === actual.doi);
  const pmidMatch = Boolean(expected.pmid && actual.pmid && expected.pmid === actual.pmid);

  // A conflict exists only when at least one strong identifier agrees,
  // while another identifier shared by both records contradicts it.
  // Two unrelated records having different DOI/PMID values is not a conflict.
  const doiConflictAfterPmidMatch = Boolean(
    pmidMatch && expected.doi && actual.doi && expected.doi !== actual.doi
  );
  const pmidConflictAfterDoiMatch = Boolean(
    doiMatch && expected.pmid && actual.pmid && expected.pmid !== actual.pmid
  );
  if (doiConflictAfterPmidMatch || pmidConflictAfterDoiMatch) {
    return {
      matched: false,
      reason: "strong_identifier_conflict",
      expected,
      actual
    };
  }
  return {
    matched: doiMatch || pmidMatch,
    reason: doiMatch ? "exact_doi" : pmidMatch ? "exact_pmid" : "no_exact_identifier_match",
    expected,
    actual
  };
}

export function eligiblePositiveReferences(referenceSet, caseId, source) {
  return referenceSet.articles.filter(article =>
    article.case_id === caseId &&
    article.reference_role === "positive_reference" &&
    article.source_presence?.[source] === "present"
  );
}

export function countDoajYearFilterOutcomes(records, fromYear = MIN_YEAR, toYear = CURRENT_YEAR) {
  const counts = {
    in_range_records: 0,
    below_min_year_records_filtered: 0,
    future_year_records_filtered: 0,
    missing_or_unparseable_year_records_filtered: 0
  };

  for (const record of records) {
    const year = frontendVisibleYear(record, "doaj");
    if (!year) {
      counts.missing_or_unparseable_year_records_filtered += 1;
    } else if (year < fromYear) {
      counts.below_min_year_records_filtered += 1;
    } else if (year > toYear) {
      counts.future_year_records_filtered += 1;
    } else {
      counts.in_range_records += 1;
    }
  }

  return counts;
}

export function filterDoajCandidatesByYear(records, fromYear = MIN_YEAR, toYear = CURRENT_YEAR) {
  return records.filter(record => {
    const year = frontendVisibleYear(record, "doaj");
    return year >= fromYear && year <= toYear;
  });
}

export function filterAndSortDoajCandidates(records, fromYear = MIN_YEAR, toYear = CURRENT_YEAR) {
  return filterDoajCandidatesByYear(records, fromYear, toYear)
    .sort((left, right) => frontendVisibleYear(right, "doaj") - frontendVisibleYear(left, "doaj"));
}

async function fetchJSON(url, label, options = {}) {
  let lastError = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          Accept: "application/json",
          "User-Agent": USER_AGENT,
          ...(options.headers || {})
        },
        signal: controller.signal
      });
      const raw = await response.text();
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch {
        // Report malformed or non-JSON upstream response below.
      }
      if (!response.ok) {
        const message = `${label} HTTP ${response.status}: ${raw.slice(0, 350)}`;
        const error = new Error(message);
        error.retryable = response.status === 429 || response.status >= 500;
        if (error.retryable && attempt < MAX_ATTEMPTS) {
          const retryAfter = Number(response.headers.get("retry-after") || 0);
          const delay = response.status === 429
            ? Math.min(Math.max(retryAfter * 1000, 1000 * attempt), 30_000)
            : 1000 * attempt;
          await sleep(delay);
          continue;
        }
        throw error;
      }
      if (!data || typeof data !== "object") {
        throw new Error(`${label} returned a non-JSON response: ${raw.slice(0, 250)}`);
      }
      if (data.error) {
        throw new Error(`${label} returned an application error: ${String(data.message || data.error)}`);
      }
      return data;
    } catch (error) {
      lastError = error?.name === "AbortError"
        ? `${label} timed out after ${TIMEOUT_MS} ms`
        : String(error?.message || error);
      if (attempt < MAX_ATTEMPTS && error?.retryable !== false) {
        await sleep(750 * attempt);
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(lastError || `${label} failed after ${MAX_ATTEMPTS} attempts.`);
}

function workerSearchUrl(source, rawQuery, page = 0, cursor = "", sortMode = "year-desc") {
  const url = new URL(WORKER_URL);
  url.searchParams.set("source", source);
  url.searchParams.set("search", rawQuery);
  url.searchParams.set("per-page", String(PAGE_SIZE));
  url.searchParams.set("page", String(page));
  url.searchParams.set("sort", sortMode);
  url.searchParams.set("from-year", String(MIN_YEAR));
  url.searchParams.set("to-year", String(CURRENT_YEAR));
  if (cursor) url.searchParams.set("cursor", cursor);
  return url.toString();
}

export function frontendVisibleYear(record, source) {
  const article = source === "doaj"
    ? (record?.bibjson || {})
    : (record?.article && typeof record.article === "object" ? record.article : record);
  const rawYear = article?.year || article?.publication_year || article?.pubYear || article?.pubdate || article?.publication_date || "";
  const match = String(rawYear).match(/\b(?:18|19|20)\d{2}\b/);
  return match ? Number(match[0]) : 0;
}

export function filterFutureYearRecords(records, source, currentYear = CURRENT_YEAR) {
  return records.filter(record => frontendVisibleYear(record, source) <= currentYear);
}


function normalizeIdentityTitle(value) {
  return String(value || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function candidateAuthors(record, source) {
  const article = recordArticleObject(record, source);
  let authors = "Informasi penulis tidak tersedia";
  if (source === "europepmc" && article?.authorString) authors = article.authorString;
  else if (Array.isArray(article?.authors)) {
    authors = article.authors.map(value =>
      typeof value === "string"
        ? value
        : (value?.name || [value?.given, value?.family].filter(Boolean).join(" "))
    ).filter(Boolean).join(", ") || authors;
  } else if (Array.isArray(article?.authorships)) {
    authors = article.authorships.map(value => value?.author?.display_name).filter(Boolean).join(", ") || authors;
  } else if (Array.isArray(article?.author)) {
    authors = article.author.map(value => value?.name || "").filter(Boolean).join(", ") || authors;
  }
  if (typeof article?.authors === "string") authors = article.authors;
  return authors;
}

function candidateJournal(record, source) {
  const article = recordArticleObject(record, source);
  const journal = typeof article?.journal === "string"
    ? article.journal
    : (
        article?.journal?.title ||
        article?.journal?.name ||
        article?.journalTitle ||
        article?.fulljournalname ||
        article?.source ||
        article?.primary_location?.source?.display_name ||
        article?.best_oa_location?.source?.display_name ||
        ""
      );
  return String(journal || "");
}

function candidateIdentityProfile(record, source) {
  const identifierValues = extractRecordIdentifierSets(record, source);
  const selected = {
    doi: [...identifierValues.doi][0] || "",
    pmid: [...identifierValues.pmid][0] || "",
    pmcid: [...identifierValues.pmcid][0] || "",
    openAlexId: [...identifierValues.openAlexId][0] || ""
  };
  const fieldKeyTypes = {
    doi: "doi",
    pmid: "pmid",
    pmcid: "pmcid",
    openAlexId: "openalex"
  };
  const strongKeys = Object.entries(selected)
    .filter(([, value]) => Boolean(value))
    .map(([field, value]) => fieldKeyTypes[field] + ":" + value);

  const article = recordArticleObject(record, source);
  const title = normalizeIdentityTitle(
    article?.title || article?.display_name || record?.display_name || ""
  );
  const rawYear = article?.year ||
    article?.publication_year ||
    article?.pubYear ||
    article?.pubdate ||
    article?.publication_date ||
    "";
  const yearMatch = String(rawYear).match(/\b(?:18|19|20)\d{2}\b/);
  const year = yearMatch ? Number(yearMatch[0]) : 0;
  const authors = normalizeIdentityTitle(candidateAuthors(record, source));
  const journal = normalizeIdentityTitle(candidateJournal(record, source));
  const hasAuthors = authors && !authors.includes("informasi penulis tidak tersedia");
  const hasJournal = journal && !journal.includes("jurnal sumber tidak tersedia");
  const fallbackKeys = [];

  if (title.length >= 12 && year) {
    if (hasAuthors) {
      const firstAuthor = authors.split(" ").slice(0, 4).join(" ");
      fallbackKeys.push("titleyearauthor:" + title + ":" + year + ":" + firstAuthor);
    } else if (hasJournal) {
      fallbackKeys.push("titleyearjournal:" + title + ":" + year + ":" + journal);
    }
  }

  const metadataValues = {
    title: new Set(title ? [title] : []),
    year: new Set(year ? [String(year)] : [])
  };
  const conflictedFields = new Set([
    ...Object.entries(identifierValues)
      .filter(([, values]) => values.size > 1)
      .map(([field]) => field),
    ...Object.entries(metadataValues)
      .filter(([, values]) => values.size > 1)
      .map(([field]) => field)
  ]);

  return {
    identifierValues,
    metadataValues,
    selected,
    strongKeys,
    fallbackKeys,
    conflictedFields,
    allKeys: [...new Set([...strongKeys, ...fallbackKeys])]
  };
}

function conflictingIdentityFields(left, right) {
  const conflicts = [];
  for (const field of ["doi", "pmid", "pmcid", "openAlexId"]) {
    const leftValues = left.identifierValues[field];
    const rightValues = right.identifierValues[field];
    if (!leftValues.size || !rightValues.size) continue;
    if ([...leftValues].some(value => [...rightValues].some(other => other !== value))) {
      conflicts.push(field);
    }
  }
  return conflicts;
}

function mergeIdentityProfiles(existing, incoming) {
  for (const field of ["doi", "pmid", "pmcid", "openAlexId"]) {
    for (const value of incoming.identifierValues[field]) {
      existing.identifierValues[field].add(value);
    }
  }
  for (const field of ["title", "year"]) {
    for (const value of incoming.metadataValues[field]) {
      existing.metadataValues[field].add(value);
    }
  }
  for (const key of incoming.fallbackKeys) {
    if (!existing.fallbackKeys.includes(key)) existing.fallbackKeys.push(key);
  }
  existing.selected = {
    doi: [...existing.identifierValues.doi][0] || "",
    pmid: [...existing.identifierValues.pmid][0] || "",
    pmcid: [...existing.identifierValues.pmcid][0] || "",
    openAlexId: [...existing.identifierValues.openAlexId][0] || ""
  };
  existing.strongKeys = Object.entries(existing.selected)
    .filter(([, value]) => Boolean(value))
    .map(([field, value]) => ({
      doi: "doi",
      pmid: "pmid",
      pmcid: "pmcid",
      openAlexId: "openalex"
    })[field] + ":" + value);
  existing.conflictedFields = new Set([
    ...Object.entries(existing.identifierValues)
      .filter(([, values]) => values.size > 1)
      .map(([field]) => field),
    ...Object.entries(existing.metadataValues)
      .filter(([, values]) => values.size > 1)
      .map(([field]) => field)
  ]);
  existing.allKeys = [...new Set([...existing.strongKeys, ...existing.fallbackKeys])];
  return existing;
}

function profileKeyIsAmbiguous(profile, key) {
  const separator = key.indexOf(":");
  const keyType = separator >= 0 ? key.slice(0, separator) : "";
  const field = ({
    doi: "doi",
    pmid: "pmid",
    pmcid: "pmcid",
    openalex: "openAlexId"
  })[keyType];
  if (field && profile.conflictedFields.has(field)) return true;
  return keyType.startsWith("titleyear") && profile.conflictedFields.size > 0;
}

function registerIdentityProfile(profile, recordIndex, identityIndex, ambiguousKeys) {
  for (const key of profile.allKeys) {
    if (profileKeyIsAmbiguous(profile, key)) {
      identityIndex.delete(key);
      ambiguousKeys.add(key);
      continue;
    }
    if (ambiguousKeys.has(key)) continue;
    const previous = identityIndex.get(key);
    if (Number.isInteger(previous) && previous !== recordIndex) {
      identityIndex.delete(key);
      ambiguousKeys.add(key);
    } else {
      identityIndex.set(key, recordIndex);
    }
  }
}

function matchingRecordIndexes(keys, identityIndex, ambiguousKeys) {
  return new Set(
    keys
      .filter(key => !ambiguousKeys.has(key))
      .map(key => identityIndex.get(key))
      .filter(Number.isInteger)
  );
}

export function deduplicateSourceRecords(records, source) {
  const output = [];
  const profiles = [];
  const identityIndex = new Map();
  const ambiguousKeys = new Set();
  let duplicateCount = 0;

  for (const record of records) {
    const profile = candidateIdentityProfile(record, source);
    const strongMatches = matchingRecordIndexes(profile.strongKeys, identityIndex, ambiguousKeys);
    const ambiguousStrongKeys = profile.strongKeys.some(key => ambiguousKeys.has(key));

    if (strongMatches.size > 1) {
      const nextIndex = output.length;
      output.push(record);
      profiles.push(profile);
      registerIdentityProfile(profile, nextIndex, identityIndex, ambiguousKeys);
      continue;
    }

    if (strongMatches.size === 1) {
      const existingIndex = [...strongMatches][0];
      const existingProfile = profiles[existingIndex];
      if (conflictingIdentityFields(existingProfile, profile).length === 0) {
        mergeIdentityProfiles(existingProfile, profile);
        registerIdentityProfile(existingProfile, existingIndex, identityIndex, ambiguousKeys);
        duplicateCount += 1;
        continue;
      }
      const nextIndex = output.length;
      output.push(record);
      profiles.push(profile);
      registerIdentityProfile(profile, nextIndex, identityIndex, ambiguousKeys);
      continue;
    }

    if (ambiguousStrongKeys) {
      const nextIndex = output.length;
      output.push(record);
      profiles.push(profile);
      registerIdentityProfile(profile, nextIndex, identityIndex, ambiguousKeys);
      continue;
    }

    const fallbackMatches = matchingRecordIndexes(profile.fallbackKeys, identityIndex, ambiguousKeys);
    if (fallbackMatches.size === 1) {
      const existingIndex = [...fallbackMatches][0];
      const existingProfile = profiles[existingIndex];
      if (conflictingIdentityFields(existingProfile, profile).length === 0) {
        mergeIdentityProfiles(existingProfile, profile);
        registerIdentityProfile(existingProfile, existingIndex, identityIndex, ambiguousKeys);
        duplicateCount += 1;
        continue;
      }
    }

    const nextIndex = output.length;
    output.push(record);
    profiles.push(profile);
    registerIdentityProfile(profile, nextIndex, identityIndex, ambiguousKeys);
  }

  return { records: output, duplicate_count: duplicateCount };
}

export function reciprocalRankFusionScore(sourceRanks) {
  return Object.values(sourceRanks || {}).reduce((total, value) => {
    const rank = Number(value);
    return Number.isSafeInteger(rank) && rank > 0
      ? total + 1 / (60 + rank)
      : total;
  }, 0);
}

function candidateSearchableFields(record, source) {
  const article = recordArticleObject(record, source);
  return {
    title: candidateTitle(record, source),
    title_variants: [candidateTitle(record, source)],
    ...extractArticleSearchMetadata(article)
  };
}

export function rankProviderRecordsByRelevance(records, source, rawQuery) {
  const scorer = createArticleRelevanceScorer(rawQuery);
  const safeRecords = Array.isArray(records) ? records : [];
  const rrfByRecord = new Map(safeRecords.map(record => {
    const rank = Number(record?.__researchmate_source_rank);
    return [
      record,
      Number.isSafeInteger(rank) && rank > 0 ? 1 / (60 + rank) : 0
    ];
  }));
  const maximumRrf = Math.max(0, ...rrfByRecord.values());

  return safeRecords.map(record => {
    const rankingInputs = candidateSearchableFields(record, source);
    const lexicalScore = scorer(rankingInputs);
    const rawRrfScore = rrfByRecord.get(record) || 0;
    const normalizedRrfScore = maximumRrf > 0
      ? rawRrfScore / maximumRrf
      : 0;
    return {
      record,
      ranking_inputs: rankingInputs,
      lexical_score: lexicalScore,
      raw_rrf_score: rawRrfScore,
      normalized_rrf_score: normalizedRrfScore,
      lexical_weight: 0.7,
      normalized_rrf_weight: 0.3,
      hybrid_score: lexicalScore * 0.7 + normalizedRrfScore * 0.3
    };
  }).sort((left, right) => {
    const difference = right.hybrid_score - left.hybrid_score;
    if (Math.abs(difference) > 1e-9) return difference;
    return right.raw_rrf_score - left.raw_rrf_score;
  });
}

export function sortProviderRecordsByRelevance(records, source, rawQuery) {
  return rankProviderRecordsByRelevance(records, source, rawQuery)
    .map(item => item.record);
}

export function deduplicateAcrossProviders(entries) {
  const groups = [];
  const profiles = [];
  const identityIndex = new Map();
  const ambiguousKeys = new Set();
  let duplicateCount = 0;
  let crossProviderDuplicateCount = 0;
  let withinProviderDuplicateCount = 0;

  function countDuplicateMerge(groupIndex, source) {
    const alreadyPresentFromSource = groups[groupIndex].members.some(member => member.source === source);
    if (alreadyPresentFromSource) withinProviderDuplicateCount += 1;
    else crossProviderDuplicateCount += 1;
    duplicateCount += 1;
  }

  for (const entry of entries) {
    const source = String(entry?.source || "");
    const record = entry?.record;
    if (!SOURCES.includes(source) || !record || typeof record !== "object") continue;

    const profile = candidateIdentityProfile(record, source);
    const strongMatches = matchingRecordIndexes(profile.strongKeys, identityIndex, ambiguousKeys);
    const ambiguousStrongKeys = profile.strongKeys.some(key => ambiguousKeys.has(key));

    if (strongMatches.size > 1) {
      const nextIndex = groups.length;
      groups.push({ members: [entry] });
      profiles.push(profile);
      registerIdentityProfile(profile, nextIndex, identityIndex, ambiguousKeys);
      continue;
    }

    if (strongMatches.size === 1) {
      const existingIndex = [...strongMatches][0];
      const existingProfile = profiles[existingIndex];
      if (conflictingIdentityFields(existingProfile, profile).length === 0) {
        mergeIdentityProfiles(existingProfile, profile);
        countDuplicateMerge(existingIndex, source);
        groups[existingIndex].members.push(entry);
        registerIdentityProfile(existingProfile, existingIndex, identityIndex, ambiguousKeys);
        continue;
      }
      const nextIndex = groups.length;
      groups.push({ members: [entry] });
      profiles.push(profile);
      registerIdentityProfile(profile, nextIndex, identityIndex, ambiguousKeys);
      continue;
    }

    if (ambiguousStrongKeys) {
      const nextIndex = groups.length;
      groups.push({ members: [entry] });
      profiles.push(profile);
      registerIdentityProfile(profile, nextIndex, identityIndex, ambiguousKeys);
      continue;
    }

    const fallbackMatches = matchingRecordIndexes(profile.fallbackKeys, identityIndex, ambiguousKeys);
    if (fallbackMatches.size === 1) {
      const existingIndex = [...fallbackMatches][0];
      const existingProfile = profiles[existingIndex];
      if (conflictingIdentityFields(existingProfile, profile).length === 0) {
        mergeIdentityProfiles(existingProfile, profile);
        countDuplicateMerge(existingIndex, source);
        groups[existingIndex].members.push(entry);
        registerIdentityProfile(existingProfile, existingIndex, identityIndex, ambiguousKeys);
        continue;
      }
    }

    const nextIndex = groups.length;
    groups.push({ members: [entry] });
    profiles.push(profile);
    registerIdentityProfile(profile, nextIndex, identityIndex, ambiguousKeys);
  }

  const enrichedGroups = groups.map((group, index) => {
    const profile = profiles[index];
    const sourceRanks = {};
    const sources = [];

    for (const member of group.members) {
      if (!sources.includes(member.source)) sources.push(member.source);
      const rank = Number(member.record?.__researchmate_source_rank);
      if (!Number.isSafeInteger(rank) || rank < 1) continue;
      const current = sourceRanks[member.source];
      sourceRanks[member.source] =
        Number.isSafeInteger(current) && current > 0
          ? Math.min(current, rank)
          : rank;
    }

    const primary = group.members[0];
    return {
      members: group.members,
      sources,
      source_ranks: sourceRanks,
      reciprocal_rank_fusion_score: reciprocalRankFusionScore(sourceRanks),
      identity: {
        doi: profile.selected.doi,
        pmid: profile.selected.pmid,
        pmcid: profile.selected.pmcid,
        openalex_id: profile.selected.openAlexId
      },
      identity_conflicts: [...profile.conflictedFields],
      title: candidateTitle(primary.record, primary.source),
      title_variants: [...new Set(group.members.map(member =>
        candidateTitle(member.record, member.source)
      ).filter(Boolean))],
      year: candidateYear(primary.record, primary.source),
      abstract: [...new Set(group.members.map(member =>
        extractArticleSearchMetadata(
          recordArticleObject(member.record, member.source)
        ).abstract
      ).filter(Boolean))].sort((a, b) => b.length - a.length)[0] || "",
      keywords: [...new Set(group.members.flatMap(member =>
        extractArticleSearchMetadata(
          recordArticleObject(member.record, member.source)
        ).keywords
      ))]
    };
  });

  return {
    groups: enrichedGroups,
    duplicate_count: duplicateCount,
    cross_provider_duplicate_count: crossProviderDuplicateCount,
    within_provider_duplicate_count: withinProviderDuplicateCount
  };
}

export function rankCombinedGroupsByRelevance(groups, rawQuery = "") {
  const scorer = createArticleRelevanceScorer(rawQuery);
  const safeGroups = Array.isArray(groups) ? groups : [];
  const rrfScores = new Map(safeGroups.map(group => [
    group,
    reciprocalRankFusionScore(group.source_ranks)
  ]));
  const maximumRrf = Math.max(0, ...rrfScores.values());
  const lexicalWeight = 0.7;
  const normalizedRrfWeight = 0.3;

  return safeGroups.map(group => {
    const rankingInputs = {
      title: String(group?.title || ""),
      title_variants: Array.isArray(group?.title_variants) ? group.title_variants : [],
      abstract: String(group?.abstract || ""),
      keywords: Array.isArray(group?.keywords) ? group.keywords : []
    };
    const lexicalScore = scorer(rankingInputs);
    const rawRrfScore = rrfScores.get(group) || 0;
    const normalizedRrfScore = maximumRrf > 0
      ? rawRrfScore / maximumRrf
      : 0;
    return {
      group,
      ranking_inputs: rankingInputs,
      lexical_score: lexicalScore,
      raw_rrf_score: rawRrfScore,
      normalized_rrf_score: normalizedRrfScore,
      lexical_weight: lexicalWeight,
      normalized_rrf_weight: normalizedRrfWeight,
      hybrid_score: lexicalScore * lexicalWeight + normalizedRrfScore * normalizedRrfWeight
    };
  }).sort((left, right) => {
    const scoreDifference = right.hybrid_score - left.hybrid_score;
    if (Math.abs(scoreDifference) > 1e-9) return scoreDifference;
    const rrfDifference = right.raw_rrf_score - left.raw_rrf_score;
    if (Math.abs(rrfDifference) > 1e-12) return rrfDifference;
    return normalizeIdentityTitle(left.group.title).localeCompare(
      normalizeIdentityTitle(right.group.title),
      "id"
    );
  });
}

export function sortCombinedGroups(groups, sortMode = "relevance", rawQuery = "") {
  if (sortMode === "year-desc") {
    return [...groups].sort((left, right) => {
      const leftYear = Number(left.year) || 0;
      const rightYear = Number(right.year) || 0;
      if (!leftYear && rightYear) return 1;
      if (leftYear && !rightYear) return -1;
      return rightYear - leftYear;
    });
  }

  return rankCombinedGroupsByRelevance(groups, rawQuery)
    .map(item => item.group);
}

async function fetchWorkerSource(source, rawQuery, sortMode = "year-desc") {
  const records = [];
  const requestUrls = [];
  let rawCount = 0;
  let futureYearFiltered = 0;
  let providerTotal = null;
  let hasMore = false;
  let cursor = "";
  let page = 0;
  let duplicateCount = 0;
  let firstPageRecords = [];
  let firstPageMetadataEnrichment = null;
  let firstPageYearCandidateCount = 0;
  let firstPageHasMore = false;
  let paginationError = "";
  const maxPages = 20;
  while (records.length < PAGE_SIZE && page < maxPages) {
    const url = workerSearchUrl(source, rawQuery, page, cursor, sortMode);
    requestUrls.push(url);
    let payload;
    try {
      payload = await fetchJSON(url, source === "openalex" ? "ResearchMate Worker / OpenAlex" : "ResearchMate Worker / PubMed");
    } catch (error) {
      if (page === 0) throw error;
      paginationError = String(error?.message || error);
      break;
    }
    if (!Array.isArray(payload.results)) {
      const error = new Error("ResearchMate Worker returned no results array for " + source + ".");
      if (page === 0) throw error;
      paginationError = error.message;
      break;
    }
    const raw = payload.results;
    const sourceOffset = rawCount;
    rawCount += raw.length;
    if (payload.meta?.count !== undefined) providerTotal = payload.meta.count;
    const rankedRaw = raw.map((record, index) => ({
      ...record,
      __researchmate_source_rank: sourceOffset + index + 1
    }));
    const visible = filterFutureYearRecords(rankedRaw, source, CURRENT_YEAR);
    if (page === 0) {
      firstPageMetadataEnrichment = payload.meta?.metadata_enrichment || null;
      firstPageRecords = visible;
      firstPageYearCandidateCount = deduplicateSourceRecords(
        visible.filter(record => frontendVisibleYear(record, source) > 0),
        source
      ).records.length;
    }
    futureYearFiltered += raw.length - visible.length;
    const combined = [...records, ...visible];
    const deduped = deduplicateSourceRecords(combined, source);
    records.splice(0, records.length, ...deduped.records.slice(0, PAGE_SIZE));
    duplicateCount += deduped.duplicate_count;
    const nextCursor = String(payload.meta?.next_cursor || "");
    hasMore = payload.meta?.has_more === true && Boolean(nextCursor) && nextCursor !== cursor && raw.length > 0;
    if (page === 0) firstPageHasMore = hasMore;
    if (!hasMore || records.length >= PAGE_SIZE) break;
    cursor = nextCursor;
    page += 1;
  }
  return {
    records: records.slice(0, PAGE_SIZE),
    metadata_enrichment: firstPageMetadataEnrichment,
    first_page_records: firstPageRecords,
    first_page_year_candidate_count: firstPageYearCandidateCount,
    first_page_has_more: firstPageHasMore,
    pagination_error: paginationError || null,
    candidate_count_received: rawCount,
    candidate_count_after_year_filter: rawCount - futureYearFiltered,
    unique_candidate_count: records.length,
    duplicate_records_filtered: duplicateCount,
    future_year_records_filtered: futureYearFiltered,
    pages_fetched: requestUrls.length,
    provider_total: providerTotal,
    has_more: hasMore,
    request_urls: requestUrls,
    pagination_cap_reached: paginationCapReached(records.length, hasMore, requestUrls.length, maxPages),
    request_url: requestUrls[0] || ""
  };
}

async function fetchEuropePmc(rawQuery, sortMode = "year-desc") {
  let query = buildSearchQuery(rawQuery, "europepmc");
  query += " AND PUB_YEAR:[" + MIN_YEAR + " TO " + CURRENT_YEAR + "]";
  const allRecords = [];
  const requestUrls = [];
  let rawCount = 0;
  let futureYearFiltered = 0;
  let providerTotal = null;
  let cursorMark = "*";
  let hasMore = false;
  let duplicateCount = 0;
  let firstPageRecords = [];
  let firstPageYearCandidateCount = 0;
  let firstPageHasMore = false;
  let paginationError = "";
  const maxPages = 20;
  while (allRecords.length < PAGE_SIZE && requestUrls.length < maxPages) {
    const url = new URL("https://www.ebi.ac.uk/europepmc/webservices/rest/search");
    url.searchParams.set("query", query);
    url.searchParams.set("format", "json");
    url.searchParams.set("resultType", "core");
    url.searchParams.set("pageSize", String(PAGE_SIZE));
    url.searchParams.set("cursorMark", cursorMark);
    if (sortMode === "year-desc") url.searchParams.set("sort", "FIRST_PDATE_D desc");
    requestUrls.push(url.toString());
    let payload;
    try {
      payload = await fetchJSON(url.toString(), "Europe PMC");
    } catch (error) {
      if (requestUrls.length === 1) throw error;
      paginationError = String(error?.message || error);
      break;
    }
    const rows = asArray(payload?.resultList?.result);
    const sourceOffset = rawCount;
    rawCount += rows.length;
    providerTotal = Number(payload?.hitCount ?? 0);
    const rankedRows = rows.map((record, index) => ({
      ...record,
      __researchmate_source_rank: sourceOffset + index + 1
    }));
    const visible = filterFutureYearRecords(rankedRows, "europepmc", CURRENT_YEAR);
    if (requestUrls.length === 1) {
      firstPageRecords = visible;
      firstPageYearCandidateCount = deduplicateSourceRecords(
        visible.filter(record => frontendVisibleYear(record, "europepmc") > 0),
        "europepmc"
      ).records.length;
    }
    futureYearFiltered += rows.length - visible.length;
    const combined = [...allRecords, ...visible];
    const deduped = deduplicateSourceRecords(combined, "europepmc");
    allRecords.splice(0, allRecords.length, ...deduped.records.slice(0, PAGE_SIZE));
    duplicateCount += deduped.duplicate_count;
    const nextCursor = String(payload?.nextCursorMark || "");
    hasMore = Boolean(nextCursor && nextCursor !== cursorMark && rows.length);
    if (requestUrls.length === 1) firstPageHasMore = hasMore;
    if (!hasMore || allRecords.length >= PAGE_SIZE) break;
    cursorMark = nextCursor;
  }
  return {
    records: allRecords.slice(0, PAGE_SIZE),
    first_page_records: firstPageRecords,
    first_page_year_candidate_count: firstPageYearCandidateCount,
    first_page_has_more: firstPageHasMore,
    pagination_error: paginationError || null,
    candidate_count_received: rawCount,
    candidate_count_after_year_filter: rawCount - futureYearFiltered,
    unique_candidate_count: allRecords.length,
    duplicate_records_filtered: duplicateCount,
    future_year_records_filtered: futureYearFiltered,
    pages_fetched: requestUrls.length,
    provider_total: providerTotal,
    has_more: hasMore,
    request_urls: requestUrls,
    pagination_cap_reached: paginationCapReached(allRecords.length, hasMore, requestUrls.length, maxPages),
    request_url: requestUrls[0] || ""
  };
}
async function fetchDoaj(rawQuery, sortMode = "year-desc") {
  // Keep this query identical to the frontend DOAJ request for the benchmark
  // year range; the local metadata filter below remains a second safety guard.
  const query = buildDOAJArticleQuery(rawQuery, {
    yearFrom: MIN_YEAR,
    yearTo: CURRENT_YEAR,
    minYear: MIN_YEAR,
    currentYear: CURRENT_YEAR,
    exact: false
  });
  const requestUrls = [];

  if (sortMode === "year-desc") {
    const url = new URL(
      "https://doaj.org/api/search/articles/" + encodeURIComponent(query)
    );
    url.searchParams.set("page", "1");
    url.searchParams.set("pageSize", String(DOAJ_CANDIDATE_WINDOW));
    requestUrls.push(url.toString());
    const payload = await fetchJSON(url.toString(), "DOAJ");
    const rawCandidates = asArray(payload?.results).slice(0, DOAJ_CANDIDATE_WINDOW);
    const candidates = rawCandidates.map((record, index) => ({
      ...record,
      __researchmate_source_rank: index + 1
    }));
    const yearFilterOutcomes = countDoajYearFilterOutcomes(candidates, MIN_YEAR, CURRENT_YEAR);
    const yearValidCandidates = filterDoajCandidatesByYear(candidates, MIN_YEAR, CURRENT_YEAR);
    const yearFiltered = filterAndSortDoajCandidates(candidates, MIN_YEAR, CURRENT_YEAR);
    const deduped = deduplicateSourceRecords(yearFiltered, "doaj");
    const sortedUnique = filterAndSortDoajCandidates(deduped.records, MIN_YEAR, CURRENT_YEAR);
    const records = sortedUnique.slice(0, PAGE_SIZE);
    return {
      records,
      combined_records: sortedUnique,
      first_page_records: yearValidCandidates,
      first_page_year_candidate_count: deduplicateSourceRecords(
        yearValidCandidates.filter(record => frontendVisibleYear(record, "doaj") > 0),
        "doaj"
      ).records.length,
      first_page_has_more: false,
      candidate_count_received: candidates.length,
      candidate_count_after_year_filter: yearFilterOutcomes.in_range_records,
      unique_candidate_count: deduped.records.length,
      duplicate_records_filtered: deduped.duplicate_count,
      below_min_year_records_filtered: yearFilterOutcomes.below_min_year_records_filtered,
      future_year_records_filtered: yearFilterOutcomes.future_year_records_filtered,
      missing_or_unparseable_year_records_filtered: yearFilterOutcomes.missing_or_unparseable_year_records_filtered,
      pages_fetched: 1,
      provider_total: Number(payload?.total ?? payload?.totalResults ?? payload?.count ?? 0),
      has_more: Number(payload?.total ?? payload?.totalResults ?? payload?.count ?? 0) > candidates.length,
      request_urls: requestUrls,
      request_url: url.toString()
    };
  }

  // Relevance mode keeps DOAJ ranking; request additional pages only when year filtering
  // or deduplication leaves fewer than 20 visible records.
  const records = [];
  let rawCount = 0;
  let afterYearCount = 0;
  let belowMinYearFiltered = 0;
  let futureYearFiltered = 0;
  let missingOrUnparseableYearFiltered = 0;
  let duplicateCount = 0;
  let providerTotal = null;
  let hasMore = false;
  let firstPageRecords = [];
  let firstPageYearCandidateCount = 0;
  let firstPageHasMore = false;
  let paginationError = "";
  let page = 1;
  const maxPages = 50;
  while (records.length < PAGE_SIZE && page <= maxPages) {
    const url = new URL(
      "https://doaj.org/api/search/articles/" + encodeURIComponent(query)
    );
    url.searchParams.set("page", String(page));
    url.searchParams.set("pageSize", String(PAGE_SIZE));
    requestUrls.push(url.toString());
    let payload;
    try {
      payload = await fetchJSON(url.toString(), "DOAJ");
    } catch (error) {
      if (page === 1) throw error;
      paginationError = String(error?.message || error);
      break;
    }
    const rows = asArray(payload?.results);
    const sourceOffset = rawCount;
    rawCount += rows.length;
    const totalValue = payload?.total ?? payload?.totalResults ?? payload?.count;
    const parsedTotal = Number(totalValue);
    providerTotal = Number.isFinite(parsedTotal) ? parsedTotal : null;
    const rankedRows = rows.map((record, index) => ({
      ...record,
      __researchmate_source_rank: sourceOffset + index + 1
    }));
    const yearFilterOutcomes = countDoajYearFilterOutcomes(rankedRows, MIN_YEAR, CURRENT_YEAR);
    const yearFiltered = filterDoajCandidatesByYear(rankedRows, MIN_YEAR, CURRENT_YEAR);
    if (page === 1) {
      firstPageRecords = yearFiltered;
      firstPageYearCandidateCount = deduplicateSourceRecords(
        yearFiltered.filter(record => frontendVisibleYear(record, "doaj") > 0),
        "doaj"
      ).records.length;
    }
    afterYearCount += yearFilterOutcomes.in_range_records;
    belowMinYearFiltered += yearFilterOutcomes.below_min_year_records_filtered;
    futureYearFiltered += yearFilterOutcomes.future_year_records_filtered;
    missingOrUnparseableYearFiltered += yearFilterOutcomes.missing_or_unparseable_year_records_filtered;
    const combined = [...records, ...yearFiltered];
    const deduped = deduplicateSourceRecords(combined, "doaj");
    records.splice(0, records.length, ...deduped.records.slice(0, PAGE_SIZE));
    duplicateCount += deduped.duplicate_count;
    const accessibleTotal = providerTotal === null ? 1000 : Math.min(providerTotal, 1000);
    hasMore = page * PAGE_SIZE < accessibleTotal && rows.length >= PAGE_SIZE;
    if (page === 1) firstPageHasMore = hasMore;
    if (!hasMore || records.length >= PAGE_SIZE) break;
    page += 1;
  }
  return {
    records: records.slice(0, PAGE_SIZE),
    first_page_records: firstPageRecords,
    first_page_year_candidate_count: firstPageYearCandidateCount,
    first_page_has_more: firstPageHasMore,
    pagination_error: paginationError || null,
    candidate_count_received: rawCount,
    candidate_count_after_year_filter: afterYearCount,
    unique_candidate_count: records.length,
    duplicate_records_filtered: duplicateCount,
    below_min_year_records_filtered: belowMinYearFiltered,
    future_year_records_filtered: futureYearFiltered,
    missing_or_unparseable_year_records_filtered: missingOrUnparseableYearFiltered,
    pages_fetched: requestUrls.length,
    pagination_cap_reached: records.length < PAGE_SIZE && hasMore && requestUrls.length >= maxPages,
    provider_total: providerTotal,
    has_more: hasMore,
    request_urls: requestUrls,
    request_url: requestUrls[0] || ""
  };
}
async function fetchSource(source, rawQuery, sortMode = "year-desc") {
  if (source === "openalex" || source === "pubmed") {
    return fetchWorkerSource(source, rawQuery, sortMode);
  }
  if (source === "europepmc") return fetchEuropePmc(rawQuery, sortMode);
  if (source === "doaj") return fetchDoaj(rawQuery, sortMode);
  throw new Error(`Unsupported source: ${source}`);
}

function candidateTitle(record, source) {
  const article = recordArticleObject(record, source);
  return String(article?.title || article?.display_name || record?.display_name || "");
}

function candidateYear(record, source) {
  const article = recordArticleObject(record, source);
  const raw = article?.year ||
    article?.publication_year ||
    article?.pubYear ||
    article?.pubdate ||
    article?.publication_date ||
    "";
  const match = String(raw).match(/\b(?:18|19|20)\d{2}\b/);
  return match ? Number(match[0]) : null;
}

function candidateRecordUrl(record, source, identifiers) {
  if (source === "openalex") return String(record?.id || "");
  if (source === "pubmed" && identifiers.pmid) {
    return "https://pubmed.ncbi.nlm.nih.gov/" + encodeURIComponent(identifiers.pmid) + "/";
  }
  if (source === "europepmc") {
    const id = String(record?.id || identifiers.pmid || "").trim();
    const recordSource = String(record?.source || (identifiers.pmid ? "MED" : "")).toUpperCase();
    return id && recordSource ? "https://europepmc.org/article/" + recordSource + "/" + encodeURIComponent(id) : "";
  }
  if (source === "doaj" && record?.id) return "https://doaj.org/article/" + encodeURIComponent(record.id);
  return "";
}

function summarizeRankingInputs(ranking) {
  if (!ranking?.ranking_inputs) return null;
  const inputs = ranking.ranking_inputs;
  return {
    title: String(inputs.title || ""),
    title_variants: Array.isArray(inputs.title_variants)
      ? inputs.title_variants.map(value => String(value || ""))
      : [],
    abstract: String(inputs.abstract || ""),
    keywords: Array.isArray(inputs.keywords)
      ? inputs.keywords.map(value => String(value || ""))
      : []
  };
}

function summarizeRankingBreakdown(ranking) {
  if (!ranking) return null;
  return {
    algorithm: "query-aware-hybrid-v1",
    lexical_score: Number(ranking.lexical_score.toFixed(6)),
    raw_rrf_score: Number(ranking.raw_rrf_score.toFixed(8)),
    normalized_rrf_score: Number(ranking.normalized_rrf_score.toFixed(6)),
    lexical_weight: ranking.lexical_weight,
    normalized_rrf_weight: ranking.normalized_rrf_weight,
    hybrid_score: Number(ranking.hybrid_score.toFixed(6))
  };
}

function summarizeCandidate(record, source, ranking = null) {
  const identifiers = extractRecordIdentifiers(record, source);
  return {
    title: candidateTitle(record, source),
    year: candidateYear(record, source),
    authors: candidateAuthors(record, source),
    journal: candidateJournal(record, source),
    doi: identifiers.doi,
    pmid: identifiers.pmid,
    pmcid: identifiers.pmcid,
    openalex_id: identifiers.openAlexId,
    source_rank: Number.isSafeInteger(Number(record?.__researchmate_source_rank)) &&
      Number(record.__researchmate_source_rank) > 0
      ? Number(record.__researchmate_source_rank)
      : null,
    record_url: candidateRecordUrl(record, source, identifiers),
    ranking_inputs: summarizeRankingInputs(ranking),
    ranking: summarizeRankingBreakdown(ranking)
  };
}

function candidateIdentifierCoverage(records, source) {
  const summaries = records.map(record => extractRecordIdentifiers(record, source));
  return {
    records_with_doi: summaries.filter(item => item.doi).length,
    records_with_pmid: summaries.filter(item => item.pmid).length,
    records_with_pmcid: summaries.filter(item => item.pmcid).length,
    records_with_openalex_id: summaries.filter(item => item.openAlexId).length,
    records_with_any_strong_identifier: summaries.filter(item =>
      item.doi || item.pmid || item.pmcid || item.openAlexId
    ).length
  };
}
function accountForReferenceMatches(eligibleReferences, matchResult, incomplete = false) {
  const eligibleIds = eligibleReferences.map(item => item.reference_id);
  const matchedIds = new Set(matchResult.matched_reference_ids || []);
  const conflictedIds = new Set(
    (matchResult.identity_conflicts || []).map(item => item.reference_id)
  );
  // A clean exact hit from any record/provider resolves the reference even
  // when a separate candidate record also carries conflicting metadata.
  const unresolvedIds = [...conflictedIds].filter(id => !matchedIds.has(id));
  const unresolvedSet = new Set(unresolvedIds);
  const notRetrievedIds = eligibleIds.filter(id =>
    !matchedIds.has(id) && !unresolvedSet.has(id)
  );
  const assessableCount = eligibleIds.length - unresolvedIds.length;

  return {
    matchedIds: [...matchedIds],
    unresolvedIds,
    notRetrievedIds,
    assessableCount,
    retrievalRate: incomplete || assessableCount === 0
      ? null
      : Number((matchedIds.size / assessableCount).toFixed(4))
  };
}

function matchResults(references, records, source) {
  const matched = new Set();
  const conflicts = [];
  for (const record of records) {
    for (const reference of references) {
      const result = matchReferenceToRecord(reference, record, source);
      if (result.matched) {
        matched.add(reference.reference_id);
      } else if ([
        "strong_identifier_conflict",
        "intra_record_identifier_conflict"
      ].includes(result.reason)) {
        conflicts.push({
          reference_id: reference.reference_id,
          reason: result.reason,
          conflicting_fields: result.conflicting_fields || [],
          expected: result.expected,
          actual: result.actual
        });
      }
    }
  }
  return { matched_reference_ids: [...matched], identity_conflicts: conflicts };
}

export function summarizeMetadataCoverage(records, source) {
  const coverage = {
    candidate_count: records.length,
    records_with_abstract: 0,
    records_with_keywords: 0,
    records_with_abstract_or_keywords: 0,
    keyword_values: 0
  };
  for (const record of records) {
    const metadata = extractArticleSearchMetadata(recordArticleObject(record, source));
    const hasAbstract = Boolean(metadata.abstract.trim());
    const hasKeywords = metadata.keywords.length > 0;
    if (hasAbstract) coverage.records_with_abstract++;
    if (hasKeywords) coverage.records_with_keywords++;
    if (hasAbstract || hasKeywords) coverage.records_with_abstract_or_keywords++;
    coverage.keyword_values += metadata.keywords.length;
  }
  return coverage;
}

export function summarizeQueryResult(referenceSet, benchmarkCase, source, queryType, sortMode, query, fetchResult, error) {
  const caseReferences = referenceSet.articles.filter(item => item.case_id === benchmarkCase.id);
  const eligible = eligiblePositiveReferences(referenceSet, benchmarkCase.id, source);
  const boundary = caseReferences.filter(item => item.reference_role === "boundary_probe");
  if (error) {
    return {
      case_id: benchmarkCase.id,
      topic: benchmarkCase.topic,
      source,
      query_type: queryType,
      sort_mode: sortMode,
      query,
      status: "error",
      error,
      eligible_positive_reference_ids: eligible.map(item => item.reference_id),
      eligible_positive_reference_count: eligible.length,
      assessable_positive_reference_count: null,
      retrieved_positive_reference_ids: [],
      unresolved_positive_reference_ids: null,
      unresolved_positive_reference_count: null,
      not_retrieved_positive_reference_ids: null,
      retrieved_positive_reference_count: null,
      retrieval_rate_first_page: null,
      boundary_probe_ids: boundary.map(item => item.reference_id),
      boundary_probe_retrieved_ids: [],
      candidate_count_received: null,
      candidate_count_after_year_filter: null,
      unique_candidate_count: null,
      duplicate_records_filtered: null,
      below_min_year_records_filtered: null,
      future_year_records_filtered: null,
      missing_or_unparseable_year_records_filtered: null,
      pages_fetched: null,
      pagination_cap_reached: false,
      result_count_first_page: null,
      metadata_enrichment: null,
      first_page_metadata_coverage: null,
      provider_total: null
    };
  }

  const rawRecords = fetchResult.records;
  const rankedCandidates = sortMode === "relevance"
    ? rankProviderRecordsByRelevance(rawRecords, source, query)
    : null;
  const records = rankedCandidates
    ? rankedCandidates.map(item => item.record)
    : rawRecords;
  const rankingByRecord = new Map(
    (rankedCandidates || []).map(item => [item.record, item])
  );
  const paginationIncomplete = fetchResult.pagination_cap_reached === true || Boolean(fetchResult.pagination_error);
  const positiveMatches = matchResults(eligible, records, source);
  const boundaryMatches = matchResults(boundary, records, source);
  const accounting = accountForReferenceMatches(
    eligible,
    positiveMatches,
    paginationIncomplete
  );
  const matched = new Set(accounting.matchedIds);

  return {
    case_id: benchmarkCase.id,
    topic: benchmarkCase.topic,
    source,
    query_type: queryType,
    sort_mode: sortMode,
    query,
    status: paginationIncomplete ? "incomplete" : "completed",
    eligible_positive_reference_ids: eligible.map(item => item.reference_id),
    eligible_positive_reference_count: eligible.length,
    assessable_positive_reference_count: paginationIncomplete ? null : accounting.assessableCount,
    retrieved_positive_reference_ids: [...matched],
    unresolved_positive_reference_ids: accounting.unresolvedIds,
    unresolved_positive_reference_count: accounting.unresolvedIds.length,
    not_retrieved_positive_reference_ids: paginationIncomplete ? null : accounting.notRetrievedIds,
    retrieved_positive_reference_count: paginationIncomplete ? null : matched.size,
    retrieval_rate_first_page: accounting.retrievalRate,
    boundary_probe_ids: boundary.map(item => item.reference_id),
    boundary_probe_retrieved_ids: boundaryMatches.matched_reference_ids,
    identity_conflicts: positiveMatches.identity_conflicts,
    candidate_identifier_coverage: candidateIdentifierCoverage(records, source),
    metadata_enrichment: fetchResult.metadata_enrichment || null,
    first_page_metadata_coverage: summarizeMetadataCoverage(
      fetchResult.first_page_records || records,
      source
    ),
    unique_candidate_count: fetchResult.unique_candidate_count ?? records.length,
    duplicate_records_filtered: fetchResult.duplicate_records_filtered ?? null,
    below_min_year_records_filtered: fetchResult.below_min_year_records_filtered ?? null,
    future_year_records_filtered: fetchResult.future_year_records_filtered ?? 0,
    missing_or_unparseable_year_records_filtered: fetchResult.missing_or_unparseable_year_records_filtered ?? null,
    pages_fetched: fetchResult.pages_fetched ?? 1,
    pagination_cap_reached: fetchResult.pagination_cap_reached === true,
    pagination_error: fetchResult.pagination_error || null,
    request_urls: fetchResult.request_urls || [fetchResult.request_url],
    first_page_candidates: records.map(record =>
      summarizeCandidate(record, source, rankingByRecord.get(record) || null)
    ),
    candidate_count_received: fetchResult.candidate_count_received,
    candidate_count_after_year_filter: fetchResult.candidate_count_after_year_filter ?? null,
    result_count_first_page: records.length,
    provider_total: fetchResult.provider_total,
    has_more: fetchResult.has_more,
    request_url: fetchResult.request_url
  };
}

function eligiblePositiveReferencesAcrossSources(referenceSet, caseId) {
  return referenceSet.articles.filter(article =>
    article.case_id === caseId &&
    article.reference_role === "positive_reference" &&
    SOURCES.some(source => article.source_presence?.[source] === "present")
  );
}

function matchCombinedGroupsToReferences(references, groups) {
  const matched = new Set();
  const conflicts = [];

  for (const group of groups) {
    for (const reference of references) {
      for (const member of group.members) {
        const result = matchReferenceToRecord(reference, member.record, member.source);
        if (result.matched) {
          matched.add(reference.reference_id);
          break;
        }
        if ([
          "strong_identifier_conflict",
          "intra_record_identifier_conflict"
        ].includes(result.reason)) {
          conflicts.push({
            reference_id: reference.reference_id,
            source: member.source,
            reason: result.reason,
            conflicting_fields: result.conflicting_fields || [],
            expected: result.expected,
            actual: result.actual
          });
        }
      }
    }
  }

  return { matched_reference_ids: [...matched], identity_conflicts: conflicts };
}

export function getCombinedCandidateRecords(source, fetchResult, sortMode) {
  if (
    source === "doaj" &&
    sortMode === "year-desc" &&
    Array.isArray(fetchResult?.combined_records)
  ) {
    // The application intentionally uses one bounded 100-record DOAJ window
    // for chronological sorting, then deduplicates and sorts it locally.
    return fetchResult.combined_records;
  }

  // For OpenAlex, PubMed and Europe PMC, fetchResult.records mirrors the
  // first visible provider page after following cursors when necessary to
  // collect 20 unique, year-valid records. DOAJ relevance uses the same
  // 20-record page-filling behavior.
  if (Array.isArray(fetchResult?.records)) return fetchResult.records;
  return Array.isArray(fetchResult?.first_page_records)
    ? fetchResult.first_page_records
    : [];
}

export function assessCombinedFirstPageCompleteness(providerRows, sortMode, uniqueCandidateCount) {
  const providerErrors = providerRows
    .filter(row => row.error || !Array.isArray(row.fetchResult?.first_page_records))
    .map(row => ({
      source: row.source,
      error: row.error || "first_page_response_unavailable"
    }));

  if (providerErrors.length) {
    return {
      status: "error",
      reason: "one_or_more_initial_provider_requests_failed",
      provider_errors: providerErrors,
      incomplete_sources: []
    };
  }

  const paginationIncompleteSources = providerRows
    .filter(row =>
      row.fetchResult?.pagination_error ||
      row.fetchResult?.pagination_cap_reached === true
    )
    .map(row => row.source);

  if (paginationIncompleteSources.length) {
    return {
      status: "incomplete",
      reason: "one_or_more_provider_pagination_windows_incomplete",
      provider_errors: [],
      incomplete_sources: [...new Set(paginationIncompleteSources)]
    };
  }

  const incompleteYearSources = sortMode === "year-desc"
    ? providerRows
        .filter(row => {
          // DOAJ's year-desc UI intentionally uses a fixed 100-record
          // candidate window and does not paginate beyond that window.
          if (row.source === "doaj") return false;
          const candidateCount = getCombinedCandidateRecords(
            row.source,
            row.fetchResult,
            sortMode
          ).length;
          return candidateCount < PAGE_SIZE && row.fetchResult.has_more === true;
        })
        .map(row => row.source)
    : [];

  if (incompleteYearSources.length) {
    return {
      status: "incomplete",
      reason: "year_desc_provider_has_fewer_than_20_visible_candidates_and_reports_more",
      provider_errors: [],
      incomplete_sources: incompleteYearSources
    };
  }

  const moreSources = providerRows
    .filter(row =>
      row.fetchResult.has_more === true &&
      !(row.source === "doaj" && sortMode === "year-desc")
    )
    .map(row => row.source);

  if (uniqueCandidateCount < PAGE_SIZE && moreSources.length) {
    return {
      status: "incomplete",
      reason: "visible_cross_provider_candidate_pool_has_fewer_than_20_while_a_provider_reports_more",
      provider_errors: [],
      incomplete_sources: moreSources
    };
  }

  return {
    status: "completed",
    reason: null,
    provider_errors: [],
    incomplete_sources: []
  };
}

export function summarizeCombinedQueryResult(referenceSet, benchmarkCase, queryType, sortMode, query, providerRows) {
  const caseReferences = referenceSet.articles.filter(item => item.case_id === benchmarkCase.id);
  const eligible = eligiblePositiveReferencesAcrossSources(referenceSet, benchmarkCase.id);
  const boundary = caseReferences.filter(item =>
    item.reference_role === "boundary_probe" &&
    SOURCES.some(source => item.source_presence?.[source] === "present")
  );
  const entries = providerRows.flatMap(row => {
    const candidates = getCombinedCandidateRecords(row.source, row.fetchResult, sortMode);
    return candidates.map(record => ({ source: row.source, record }));
  });
  const merged = deduplicateAcrossProviders(entries);
  const rankedGroups = sortMode === "relevance"
    ? rankCombinedGroupsByRelevance(merged.groups, query)
    : null;
  const orderedGroups = rankedGroups
    ? rankedGroups.map(item => item.group)
    : sortCombinedGroups(merged.groups, sortMode, query);
  const rankingByGroup = new Map(
    (rankedGroups || []).map(item => [item.group, item])
  );
  const firstPageGroups = orderedGroups.slice(0, PAGE_SIZE);
  const completeness = assessCombinedFirstPageCompleteness(providerRows, sortMode, merged.groups.length);
  const providerErrors = completeness.provider_errors;
  const providerIncomplete = completeness.incomplete_sources;
  const providerFollowupPaginationErrors = providerRows
    .filter(row => row.fetchResult?.pagination_error)
    .map(row => ({ source: row.source, error: row.fetchResult.pagination_error }));
  const combinedHasMore = providerRows.some(row =>
    row.fetchResult?.has_more === true &&
    !(row.source === "doaj" && sortMode === "year-desc")
  );
  const status = completeness.status;
  const notScoredReason = completeness.reason;

  const positiveMatches = matchCombinedGroupsToReferences(eligible, firstPageGroups);
  const boundaryMatches = matchCombinedGroupsToReferences(boundary, firstPageGroups);
  const accounting = accountForReferenceMatches(
    eligible,
    positiveMatches,
    status !== "completed"
  );
  const matched = new Set(accounting.matchedIds);

  return {
    case_id: benchmarkCase.id,
    topic: benchmarkCase.topic,
    source: "all",
    query_type: queryType,
    sort_mode: sortMode,
    query,
    status,
    not_scored_reason: notScoredReason || null,
    eligible_positive_reference_ids: eligible.map(item => item.reference_id),
    eligible_positive_reference_count: eligible.length,
    assessable_positive_reference_count: status === "completed" ? accounting.assessableCount : null,
    retrieved_positive_reference_ids: [...matched],
    unresolved_positive_reference_ids: accounting.unresolvedIds,
    unresolved_positive_reference_count: accounting.unresolvedIds.length,
    not_retrieved_positive_reference_ids: status === "completed" ? accounting.notRetrievedIds : null,
    retrieved_positive_reference_count: status === "completed" ? matched.size : null,
    retrieval_rate_first_page: accounting.retrievalRate,
    boundary_probe_ids: boundary.map(item => item.reference_id),
    boundary_probe_retrieved_ids: boundaryMatches.matched_reference_ids,
    identity_conflicts: positiveMatches.identity_conflicts,
    provider_errors: providerErrors,
    provider_incomplete_sources: providerIncomplete,
    provider_candidate_counts: Object.fromEntries(providerRows.map(row => [
      row.source,
      getCombinedCandidateRecords(row.source, row.fetchResult, sortMode).length
    ])),
    provider_initial_response_candidate_counts: Object.fromEntries(providerRows.map(row => [
      row.source,
      row.fetchResult?.first_page_records?.length ?? null
    ])),
    provider_first_page_year_candidate_counts: Object.fromEntries(providerRows.map(row => [
      row.source,
      row.fetchResult?.first_page_year_candidate_count ?? null
    ])),
    provider_first_page_has_more: Object.fromEntries(providerRows.map(row => [
      row.source,
      row.fetchResult?.first_page_has_more ?? null
    ])),
    provider_followup_pagination_errors: providerFollowupPaginationErrors,
    candidate_count_before_cross_provider_deduplication: entries.length,
    unique_candidate_count_after_cross_provider_deduplication: merged.groups.length,
    cross_provider_duplicates_filtered: merged.cross_provider_duplicate_count,
    within_provider_duplicates_filtered: merged.within_provider_duplicate_count,
    all_duplicate_merges: merged.duplicate_count,
    result_count_first_page: firstPageGroups.length,
    first_page_candidates: firstPageGroups.map(group => {
      const primary = group.members[0];
      return {
        title: group.title,
        year: group.year,
        doi: group.identity.doi,
        pmid: group.identity.pmid,
        pmcid: group.identity.pmcid,
        openalex_id: group.identity.openalex_id,
        sources: group.sources,
        source_ranks: group.source_ranks,
        reciprocal_rank_fusion_score: Number(group.reciprocal_rank_fusion_score.toFixed(8)),
        contributing_records: group.members.map(member => ({
          source: member.source,
          ...summarizeCandidate(member.record, member.source)
        })),
        primary_record_source: primary.source,
        ranking_inputs: summarizeRankingInputs(rankingByGroup.get(group) || null),
        ranking: summarizeRankingBreakdown(rankingByGroup.get(group) || null)
      };
    }),
    combined_has_more: combinedHasMore,
    combined_first_page_complete: status === "completed",
    candidate_window_policy: sortMode === "year-desc"
      ? "Mirrors the frontend first visible page: OpenAlex, PubMed and Europe PMC follow cursors until 20 unique year-valid candidates are collected or the source is exhausted; DOAJ contributes its bounded initial 100-candidate window sorted locally. Rows are unscored when provider pagination errors or reaches its cap, or when a non-DOAJ provider still reports more but has fewer than 20 visible candidates."
      : "Mirrors the frontend first visible page using each provider's unique 20-record candidate window, following cursors only when needed to fill the provider page. Rows are unscored when pagination errors/caps occur or fewer than 20 unique cross-provider records remain while a provider reports more."
  };
}

function aggregateCombinedSummary(results) {
  const summary = {};
  for (const sortMode of SORT_MODES) {
    summary[sortMode] = {};
    for (const queryType of QUERY_TYPES) {
      const rows = results.filter(item => item.sort_mode === sortMode && item.query_type === queryType);
      const eligibleIds = new Set(rows.flatMap(item => item.eligible_positive_reference_ids || []));
      const retrievedIds = new Set(rows.flatMap(item => item.retrieved_positive_reference_ids || []));
      const conflictedIds = new Set(rows.flatMap(item => item.unresolved_positive_reference_ids || []));
      const unresolvedIds = [...conflictedIds].filter(id => !retrievedIds.has(id));
      const unresolvedSet = new Set(unresolvedIds);
      const assessableIds = [...eligibleIds].filter(id => !unresolvedSet.has(id));
      const notRetrievedIds = assessableIds.filter(id => !retrievedIds.has(id));
      const failedRows = rows.filter(item => item.status === "error");
      const incompleteRows = rows.filter(item => item.status === "incomplete");
      const eligibleCount = eligibleIds.size;
      summary[sortMode][queryType] = {
        cases_tested: rows.length,
        cases_with_errors: failedRows.map(item => item.case_id),
        cases_incomplete: incompleteRows.map(item => item.case_id),
        eligible_positive_reference_count: eligibleCount,
        assessable_positive_reference_count: failedRows.length || incompleteRows.length ? null : assessableIds.length,
        retrieved_positive_reference_count: failedRows.length || incompleteRows.length ? null : retrievedIds.size,
        unresolved_positive_reference_ids: unresolvedIds,
        unresolved_positive_reference_count: unresolvedIds.length,
        not_retrieved_positive_reference_ids: failedRows.length || incompleteRows.length ? null : notRetrievedIds,
        retrieval_rate_first_page: failedRows.length || incompleteRows.length || !assessableIds.length
          ? null
          : Number((retrievedIds.size / assessableIds.length).toFixed(4))
      };
    }
  }
  return summary;
}

function aggregateSummary(results) {
  const summary = {};
  for (const source of SOURCES) {
    summary[source] = {};
    for (const sortMode of SORT_MODES) {
      summary[source][sortMode] = {};
      for (const queryType of QUERY_TYPES) {
        const rows = results.filter(item => item.source === source && item.sort_mode === sortMode && item.query_type === queryType);
        const eligibleIds = new Set(rows.flatMap(item => item.eligible_positive_reference_ids || []));
        const retrievedIds = new Set(rows.flatMap(item => item.retrieved_positive_reference_ids || []));
        const conflictedIds = new Set(rows.flatMap(item => item.unresolved_positive_reference_ids || []));
        const unresolvedIds = [...conflictedIds].filter(id => !retrievedIds.has(id));
        const unresolvedSet = new Set(unresolvedIds);
        const assessableIds = [...eligibleIds].filter(id => !unresolvedSet.has(id));
        const notRetrievedIds = assessableIds.filter(id => !retrievedIds.has(id));
        const failedRows = rows.filter(item => item.status === "error");
        const incompleteRows = rows.filter(item => item.status === "incomplete");
        const eligibleCount = eligibleIds.size;
        const retrievedCount = retrievedIds.size;
        summary[source][sortMode][queryType] = {
          cases_tested: rows.length,
          cases_with_errors: failedRows.map(item => item.case_id),
          cases_incomplete: incompleteRows.map(item => item.case_id),
          eligible_positive_reference_count: eligibleCount,
          assessable_positive_reference_count: failedRows.length || incompleteRows.length ? null : assessableIds.length,
          retrieved_positive_reference_count: failedRows.length || incompleteRows.length ? null : retrievedCount,
          unresolved_positive_reference_ids: unresolvedIds,
          unresolved_positive_reference_count: unresolvedIds.length,
          not_retrieved_positive_reference_ids: failedRows.length || incompleteRows.length ? null : notRetrievedIds,
          retrieval_rate_first_page: failedRows.length || incompleteRows.length || !assessableIds.length
            ? null
            : Number((retrievedCount / assessableIds.length).toFixed(4))
        };
      }
    }
  }
  return summary;
}
export function summarizeBenchmarkRunStatus(report) {
  const count = (rows, status) => (Array.isArray(rows) ? rows : [])
    .filter(row => row?.status === status).length;
  const providerRows = Array.isArray(report?.results) ? report.results : [];
  const combinedRows = Array.isArray(report?.combined_results) ? report.combined_results : [];
  const providerErrors = count(providerRows, "error");
  const providerIncomplete = count(providerRows, "incomplete");
  const combinedErrors = count(combinedRows, "error");
  const combinedIncomplete = count(combinedRows, "incomplete");
  const totalNonCompleted = providerErrors + providerIncomplete + combinedErrors + combinedIncomplete;

  return {
    status: totalNonCompleted === 0 ? "complete" : "partial",
    provider_completed: count(providerRows, "completed"),
    provider_errors: providerErrors,
    provider_incomplete: providerIncomplete,
    provider_total: providerRows.length,
    combined_completed: count(combinedRows, "completed"),
    combined_errors: combinedErrors,
    combined_incomplete: combinedIncomplete,
    combined_total: combinedRows.length,
    total_non_completed_rows: totalNonCompleted
  };
}

function toMarkdown(report) {
  const execution = summarizeBenchmarkRunStatus(report);
  const lines = [
    "# ResearchMate known-item retrieval pilot",
    "",
    "Run date: " + report.generated_at,
    "",
    "## Execution outcome",
    "",
    "- Overall report status: **" + execution.status.toUpperCase() + "**",
    "- Provider queries: " + execution.provider_completed + "/" + execution.provider_total + " completed; " + execution.provider_errors + " errors; " + execution.provider_incomplete + " incomplete.",
    "- Combined All-source rows: " + (SOURCES.length > 1
      ? execution.combined_completed + "/" + execution.combined_total + " completed; " + execution.combined_errors + " errors; " + execution.combined_incomplete + " incomplete."
      : "not run (selected-provider diagnostic mode)."),
    "- A successful GitHub Actions job means the benchmark runner completed and saved its artifact. It does not mean every provider query completed or every reference was retrieved.",
    "",
    "Reference set: " + report.reference_set_id,
    "Benchmark: " + report.benchmark_id,
    "Worker endpoint: " + report.worker_endpoint,
    "",
    "This tests provider-specific candidate pages and the combined All-source first visible page using the same frontend-visible provider candidate windows. Cursor follow-ups are included only when needed to fill a provider page. It is not an exhaustive search and does not evaluate reviewer relevance, risk of bias, or clinical evidence quality.",
    "",
    "| Provider | Sort mode | Query | Eligible | Assessable | Retrieved | Unresolved | First-page retrieval | Query errors | Incomplete |",
    "|---|---|---|---:|---:|---:|---:|---:|---|---|"
  ];
  for (const source of SOURCES) {
    for (const sortMode of SORT_MODES) {
      for (const queryType of QUERY_TYPES) {
        const row = report.summary[source][sortMode][queryType];
        lines.push("| " + source + " | " + sortMode + " | " + queryType + " | " + row.eligible_positive_reference_count + " | " + (row.assessable_positive_reference_count ?? "not scored") + " | " + (row.retrieved_positive_reference_count ?? "not scored") + " | " + (row.unresolved_positive_reference_count || 0) + " | " + (row.retrieval_rate_first_page === null ? "not scored" : (row.retrieval_rate_first_page * 100).toFixed(1) + "%") + " | " + (row.cases_with_errors.join(", ") || "none") + " | " + (row.cases_incomplete.join(", ") || "none") + " |");
      }
    }
  }
  lines.push("", "## Case-level results", "");
  lines.push("| Case | Provider | Sort | Query | Eligible | Assessable | Retrieved | Unresolved | Not retrieved | Pages | Pre-2010 filtered | Future filtered | Missing year filtered | Boundary probe | Status |");
  lines.push("|---|---|---|---|---:|---:|---:|---:|---|---:|---:|---:|---:|---|---|");
  for (const row of report.results) {
    lines.push("| " + row.case_id + " | " + row.source + " | " + row.sort_mode + " | " + row.query_type + " | " + row.eligible_positive_reference_count + " | " + (row.assessable_positive_reference_count ?? "—") + " | " + (row.retrieved_positive_reference_count ?? "—") + " | " + (row.unresolved_positive_reference_count ?? "—") + " | " + ((row.not_retrieved_positive_reference_ids || []).join(", ") || "—") + " | " + (row.pages_fetched ?? "—") + " | " + (row.below_min_year_records_filtered ?? "—") + " | " + (row.future_year_records_filtered ?? "—") + " | " + (row.missing_or_unparseable_year_records_filtered ?? "—") + " | " + ((row.boundary_probe_retrieved_ids || []).join(", ") || "—") + " | " + row.status + " |");
  }
  lines.push("", "For DOAJ, the selected year interval is applied upstream by the same shared query builder used in the frontend, then checked locally as a second guard. The year-filter counters describe residual returned candidates excluded by local validation; they are not a count of every record excluded by the upstream range. Non-DOAJ sources apply their year constraints upstream.", "");
  lines.push("A reference is counted as retrieved only when PMID or DOI matches without contradictory identifiers, including multiple conflicting values inside a single provider record. Identity conflicts are reported separately. Boundary probes are reported separately and never increase the positive retrieval score.", "");
  lines.push("", "## Combined All-source results", "");
  if (SOURCES.length < 2) {
    lines.push("Not run: this artifact uses selected-provider diagnostic mode (" + SOURCES.join(", ") + "). It must not be interpreted as an All-source result.", "");
  } else {
    lines.push("The combined score mirrors the frontend's first visible page. OpenAlex, PubMed and Europe PMC include cursor follow-ups only when needed to collect 20 unique, year-valid provider candidates or exhaust the source; DOAJ year-desc contributes the bounded 100-candidate window sorted locally. The combined pool is then deduplicated across providers and the first 20 global records are selected. Rows are marked incomplete when provider pagination errors/caps occur, or when an unexhausted non-DOAJ provider still has fewer than 20 visible candidates. Rows marked error or incomplete are not scored.", "");
    lines.push("| Case | Sort | Query | Eligible | Assessable | Retrieved | Unresolved | First-page retrieval | Cross-source duplicates | Unique candidates before sort | Status |", "");
    lines.push("|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|");
    for (const row of report.combined_results || []) {
      lines.push("| " + row.case_id + " | " + row.sort_mode + " | " + row.query_type + " | " + row.eligible_positive_reference_count + " | " + (row.assessable_positive_reference_count ?? "not scored") + " | " + (row.retrieved_positive_reference_count ?? "not scored") + " | " + (row.unresolved_positive_reference_count || 0) + " | " + (row.retrieval_rate_first_page === null ? "not scored" : (row.retrieval_rate_first_page * 100).toFixed(1) + "%") + " | " + row.cross_provider_duplicates_filtered + " | " + row.unique_candidate_count_after_cross_provider_deduplication + " | " + row.status + " |");
    }
  }
  return lines.join("\n");
}
export async function runRetrievalBenchmark(referenceSet, benchmark) {
  const selectedCases = benchmark.cases.filter(testCase =>
    referenceSet.articles.some(item => item.case_id === testCase.id)
  );
  const results = [];
  const providerFetchResults = [];
  const delayMs = { openalex: 300, pubmed: 650, europepmc: 500, doaj: 650 };

  // Keep one request at a time per provider to respect source-specific pacing,
  // while allowing the four independent providers to progress concurrently.
  // Gather per-provider arrays first so report ordering remains deterministic.
  const providerLanes = await Promise.all(SOURCES.map(async source => {
    const laneResults = [];
    const laneFetchResults = [];

    for (const sortMode of SORT_MODES) {
      for (const benchmarkCase of selectedCases) {
        for (const queryType of QUERY_TYPES) {
          const query = benchmarkCase[queryType + "_query"];
          if (!query) continue;
          let fetchResult = null;
          let error = "";
          try {
            fetchResult = await fetchSource(source, query, sortMode);
          } catch (caught) {
            error = String(caught?.message || caught);
          }
          laneFetchResults.push({
            case_id: benchmarkCase.id,
            source,
            query_type: queryType,
            sort_mode: sortMode,
            query,
            fetchResult,
            error
          });
          laneResults.push(
            summarizeQueryResult(
              referenceSet,
              benchmarkCase,
              source,
              queryType,
              sortMode,
              query,
              fetchResult,
              error
            )
          );
          await sleep(delayMs[source]);
        }
      }
    }

    return { laneResults, laneFetchResults };
  }));

  for (const lane of providerLanes) {
    results.push(...lane.laneResults);
    providerFetchResults.push(...lane.laneFetchResults);
  }

  const combinedResults = [];
  if (SOURCES.length > 1) {
    for (const sortMode of SORT_MODES) {
      for (const benchmarkCase of selectedCases) {
        for (const queryType of QUERY_TYPES) {
          const query = benchmarkCase[queryType + "_query"];
          if (!query) continue;
          const providerRows = SOURCES.map(source =>
            providerFetchResults.find(row =>
              row.case_id === benchmarkCase.id &&
              row.source === source &&
              row.query_type === queryType &&
              row.sort_mode === sortMode
            )
          ).filter(Boolean);
          combinedResults.push(
            summarizeCombinedQueryResult(
              referenceSet,
              benchmarkCase,
              queryType,
              sortMode,
              query,
              providerRows
            )
          );
        }
      }
    }
  }

  const report = {
    schema_version: "1.9.0",
    audit_type: "known_item_first_page_retrieval_sort_comparison",
    generated_at: new Date().toISOString(),
    reference_set_id: referenceSet.reference_set_id,
    benchmark_id: benchmark.benchmark_id,
    benchmark_version: benchmark.version,
    worker_endpoint: WORKER_URL,
    worker_validation_scope: IS_PRODUCTION_WORKER
      ? "This run calls the exact production Cloudflare Worker host. It records live retrieval behavior but does not execute a worker.js change from the current pull-request branch."
      : "This run calls a non-production or Preview Worker host supplied through RESEARCHMATE_WORKER_URL. Confirm that the endpoint maps to the exact Worker revision under test.",
    openalex_metadata_validation_scope: !SOURCES.includes("openalex")
      ? "Not assessed: this is a selected-provider diagnostic run without OpenAlex."
      : IS_PRODUCTION_WORKER
        ? "The exact production Worker host is used for OpenAlex retrieval. Branch-only abstract_inverted_index and keywords selection is not active until that Worker change is deployed to a Preview or production environment."
        : "A non-production or Preview Worker host is used. Confirm that its deployed revision includes abstract_inverted_index and keywords in the OpenAlex select list before interpreting abstract-based ranking.",
    query_types: QUERY_TYPES,
    sort_modes: SORT_MODES,
    provider_execution: {
      provider_lanes: SOURCES.length,
      max_concurrent_requests_per_provider: 1,
      pacing_ms_between_requests: { openalex: 300, pubmed: 650, europepmc: 500, doaj: 650 },
      policy: "The four provider lanes run concurrently, but requests within each provider lane remain sequential and retain source-specific pacing."
    },
    sources: SOURCES,
    combined_source: SOURCES.length > 1 ? "all" : null,
    frontend_request_model: {
      year_from: MIN_YEAR,
      year_to: CURRENT_YEAR,
      sort_modes: {
        "year-desc": "Mirror the frontend first visible page: fill up to 20 unique year-valid records per OpenAlex, PubMed and Europe PMC source by following cursors when needed; use up to 100 DOAJ candidates and sort them locally by year; deduplicate globally and select the newest 20.",
        relevance: "Mirror the frontend first visible page using each provider's unique 20-record candidate window, following cursors only when needed to fill provider results; deduplicate globally, apply the same query-aware 70% lexical + 30% normalized RRF ranking as the browser, and select the first 20. The lexical score uses title, keywords, and abstract when available, with shared controlled-concept synonyms. OpenAlex abstract_inverted_index is reconstructed and Europe PMC core metadata is requested for abstract/MeSH fields; it ranks candidates but does not filter them or classify clinical relevance."
      },
      exact_phrase: false,
      doaj_year_filter_applied_upstream: true,
      doaj_query_builder: "Shared retrieval-query.mjs buildDOAJArticleQuery() used by index.html and this benchmark runner.",
      open_access_only: false,
      publication_type_filter: null,
      display_page_size: PAGE_SIZE,
      source_selection_mode: SOURCES.length > 1
        ? "Provider-specific results are tested separately and the All-source mode uses the same frontend-visible provider candidate windows, including cursor follow-ups when needed to fill a page."
        : "Selected-provider diagnostic mode only; no All-source result is calculated.",
      combined_all_mode_tested: SOURCES.length > 1,
      combined_all_mode_policy: SOURCES.length > 1
        ? "Combined rows use each provider's frontend-visible candidate window. OpenAlex, PubMed and Europe PMC follow cursors when needed to fill 20 unique candidates or exhaust the source; DOAJ year-desc keeps the application's bounded 100-candidate window. Pagination errors/caps are incomplete. For year-desc, an unexhausted non-DOAJ provider with fewer than 20 visible candidates is incomplete; for relevance, fewer than 20 unique combined candidates while a provider reports more is incomplete."
        : "Not applicable: this report is a single-provider diagnostic run and does not represent All-source retrieval.",
      deduplication_policy: "Mirror frontend article identity across providers: DOI, PMID, PMCID, and OpenAlex Work ID; then normalized title+year+first-author or title+year+journal fallback. Shared strong-identifier conflicts and ambiguous identity keys prevent automatic merging.",
      relevance_ranking_policy: "Hybrid score = 0.70 × lexical_query_match + 0.30 × normalized_RRF. Lexical matching uses the shared expanded query concepts and the available title (weight 1.00), keywords (0.90), and abstract (0.72); phrase matches receive a small field-specific bonus. RRF = sum(1 / (60 + provider_rank)) over contributing sources, normalized by the maximum RRF in the candidate pool. The identical scorer, metadata extractor, and weights are used by browser and benchmark. OpenAlex abstract_inverted_index and Europe PMC core abstract/MeSH metadata are included when indexed. This is ranking only: no candidate is removed and the score is not a clinical relevance, study-quality, or risk-of-bias classification.",
      relevance_ranking: {
        algorithm: "query-aware-hybrid-v1",
        lexical_weight: 0.7,
        normalized_rrf_weight: 0.3,
        score_breakdown_persisted: true,
        score_inputs_persisted: true,
        score_input_fields: [
          "title",
          "title_variants",
          "abstract",
          "keywords"
        ],
        score_breakdown_fields: [
          "lexical_score",
          "raw_rrf_score",
          "normalized_rrf_score",
          "lexical_weight",
          "normalized_rrf_weight",
          "hybrid_score"
        ],
        text_field_weights: { title: 1, keywords: 0.9, abstract: 0.72 },
        concept_synonyms: "Shared controlled concepts from research-query-engine.mjs",
        candidate_filtering_by_score: false,
        clinical_relevance_classifier: false
      },
      year_tie_policy: "Year-descending ties preserve deterministic source enumeration order (OpenAlex, PubMed, Europe PMC, DOAJ) in this runner. Browser source responses are concurrent, so equal-year tie order can differ in a live session.",
      combined_first_page_only: false,
      combined_uses_frontend_visible_provider_windows: true,
      source_page_sizes: {
        openalex: PAGE_SIZE,
        pubmed: PAGE_SIZE,
        europepmc: PAGE_SIZE,
        doaj: { "year-desc": DOAJ_CANDIDATE_WINDOW, relevance: PAGE_SIZE }
      }
    },
    reference_eligibility: {
      positive_references: referenceSet.articles.filter(item => item.reference_role === "positive_reference").length,
      boundary_probes: referenceSet.articles.filter(item => item.reference_role === "boundary_probe").length,
      eligible_by_source: Object.fromEntries(SOURCES.map(source => [
        source,
        referenceSet.articles.filter(item =>
          item.reference_role === "positive_reference" &&
          item.source_presence?.[source] === "present"
        ).length
      ])),
      eligible_for_all: referenceSet.articles.filter(item =>
        item.reference_role === "positive_reference" &&
        SOURCES.some(source => item.source_presence?.[source] === "present")
      ).length
    },
    summary: aggregateSummary(results),
    combined_summary: SOURCES.length > 1 ? aggregateCombinedSummary(combinedResults) : null,
    results,
    combined_results: combinedResults
  };

  return report;
}
async function main() {
  const [referenceSet, benchmark] = await Promise.all([
    readFile(REFERENCE_PATH, "utf8").then(JSON.parse),
    readFile(BENCHMARK_PATH, "utf8").then(JSON.parse)
  ]);
  const report = await runRetrievalBenchmark(referenceSet, benchmark);
  await writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, toMarkdown(report), "utf8");
  }
  console.log(toMarkdown(report));
  const execution = summarizeBenchmarkRunStatus(report);
  if (execution.total_non_completed_rows > 0) {
    console.warn(
      "::warning::Known-item retrieval report is PARTIAL: " +
      execution.provider_errors + " provider errors, " +
      execution.provider_incomplete + " provider-incomplete rows, " +
      execution.combined_errors + " combined errors, and " +
      execution.combined_incomplete + " combined-incomplete rows. " +
      "Inspect the uploaded artifact; do not interpret these rows as retrieval misses."
    );
  }
  console.log(
    "\nRetrieval pilot saved. Report status: " + execution.status +
    ". Provider rows: " + execution.provider_completed + "/" + execution.provider_total +
    " completed (" + execution.provider_errors + " errors, " + execution.provider_incomplete + " incomplete)." +
    " Combined rows: " + execution.combined_completed + "/" + execution.combined_total +
    " completed (" + execution.combined_errors + " errors, " + execution.combined_incomplete + " incomplete)." +
    " Results mirror the frontend-visible first page and should be interpreted descriptively."
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
