import { readFile, writeFile, appendFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { buildSearchQuery } from "../research-query-engine.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REFERENCE_PATH = path.join(ROOT, "validation", "known-item-reference-set-v1.json");
const BENCHMARK_PATH = path.join(ROOT, "validation", "clinical-query-benchmark-v1.json");
const REPORT_PATH = path.join(ROOT, "validation", "known-item-retrieval-results-latest.json");

const SOURCES = ["openalex", "pubmed", "europepmc", "doaj"];
const QUERY_TYPES = ["broad", "focused"];
const SORT_MODES = ["year-desc", "relevance"];
const PAGE_SIZE = 20;
const DOAJ_CANDIDATE_WINDOW = 100;
const MIN_YEAR = 2010;
const CURRENT_YEAR = new Date().getUTCFullYear();
const DEFAULT_WORKER_URL = "https://researchmate-api.baliemmm.workers.dev/";
const WORKER_URL = process.env.RESEARCHMATE_WORKER_URL || DEFAULT_WORKER_URL;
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
  const actual = extractRecordIdentifiers(record, source);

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
  const maxPages = 20;
  while (records.length < PAGE_SIZE && page < maxPages) {
    const url = workerSearchUrl(source, rawQuery, page, cursor, sortMode);
    requestUrls.push(url);
    const payload = await fetchJSON(url, source === "openalex" ? "ResearchMate Worker / OpenAlex" : "ResearchMate Worker / PubMed");
    if (!Array.isArray(payload.results)) throw new Error("ResearchMate Worker returned no results array for " + source + ".");
    const raw = payload.results;
    rawCount += raw.length;
    if (payload.meta?.count !== undefined) providerTotal = payload.meta.count;
    const visible = filterFutureYearRecords(raw, source, CURRENT_YEAR);
    futureYearFiltered += raw.length - visible.length;
    const combined = [...records, ...visible];
    const deduped = deduplicateSourceRecords(combined, source);
    records.splice(0, records.length, ...deduped.records.slice(0, PAGE_SIZE));
    duplicateCount += deduped.duplicate_count;
    const nextCursor = String(payload.meta?.next_cursor || "");
    hasMore = payload.meta?.has_more === true && Boolean(nextCursor) && nextCursor !== cursor && raw.length > 0;
    if (!hasMore || records.length >= PAGE_SIZE) break;
    cursor = nextCursor;
    page += 1;
  }
  return {
    records: records.slice(0, PAGE_SIZE),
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
  const maxPages = 20;
  while (allRecords.length < PAGE_SIZE && requestUrls.length < maxPages) {
    const url = new URL("https://www.ebi.ac.uk/europepmc/webservices/rest/search");
    url.searchParams.set("query", query);
    url.searchParams.set("format", "json");
    url.searchParams.set("resultType", "lite");
    url.searchParams.set("pageSize", String(PAGE_SIZE));
    url.searchParams.set("cursorMark", cursorMark);
    if (sortMode === "year-desc") url.searchParams.set("sort", "FIRST_PDATE_D desc");
    requestUrls.push(url.toString());
    const payload = await fetchJSON(url.toString(), "Europe PMC");
    const rows = asArray(payload?.resultList?.result);
    rawCount += rows.length;
    providerTotal = Number(payload?.hitCount ?? 0);
    const visible = filterFutureYearRecords(rows, "europepmc", CURRENT_YEAR);
    futureYearFiltered += rows.length - visible.length;
    const combined = [...allRecords, ...visible];
    const deduped = deduplicateSourceRecords(combined, "europepmc");
    allRecords.splice(0, allRecords.length, ...deduped.records.slice(0, PAGE_SIZE));
    duplicateCount += deduped.duplicate_count;
    const nextCursor = String(payload?.nextCursorMark || "");
    hasMore = Boolean(nextCursor && nextCursor !== cursorMark && rows.length);
    if (!hasMore || allRecords.length >= PAGE_SIZE) break;
    cursorMark = nextCursor;
  }
  return {
    records: allRecords.slice(0, PAGE_SIZE),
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
  const query = buildSearchQuery(rawQuery, "doaj");
  const requestUrls = [];

  if (sortMode === "year-desc") {
    const url = new URL(
      "https://doaj.org/api/search/articles/" + encodeURIComponent(query)
    );
    url.searchParams.set("page", "1");
    url.searchParams.set("pageSize", String(DOAJ_CANDIDATE_WINDOW));
    requestUrls.push(url.toString());
    const payload = await fetchJSON(url.toString(), "DOAJ");
    const candidates = asArray(payload?.results).slice(0, DOAJ_CANDIDATE_WINDOW);
    const yearFilterOutcomes = countDoajYearFilterOutcomes(candidates, MIN_YEAR, CURRENT_YEAR);
    const yearFiltered = filterAndSortDoajCandidates(candidates, MIN_YEAR, CURRENT_YEAR);
    const deduped = deduplicateSourceRecords(yearFiltered, "doaj");
    const sortedUnique = filterAndSortDoajCandidates(deduped.records, MIN_YEAR, CURRENT_YEAR);
    const records = sortedUnique.slice(0, PAGE_SIZE);
    return {
      records,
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
  let providerTotal = 0;
  let hasMore = false;
  let page = 1;
  const maxPages = 50;
  while (records.length < PAGE_SIZE && page <= maxPages) {
    const url = new URL(
      "https://doaj.org/api/search/articles/" + encodeURIComponent(query)
    );
    url.searchParams.set("page", String(page));
    url.searchParams.set("pageSize", String(PAGE_SIZE));
    requestUrls.push(url.toString());
    const payload = await fetchJSON(url.toString(), "DOAJ");
    const rows = asArray(payload?.results);
    rawCount += rows.length;
    providerTotal = Number(payload?.total ?? payload?.totalResults ?? payload?.count ?? 0);
    const yearFilterOutcomes = countDoajYearFilterOutcomes(rows, MIN_YEAR, CURRENT_YEAR);
    const yearFiltered = filterDoajCandidatesByYear(rows, MIN_YEAR, CURRENT_YEAR);
    afterYearCount += yearFilterOutcomes.in_range_records;
    belowMinYearFiltered += yearFilterOutcomes.below_min_year_records_filtered;
    futureYearFiltered += yearFilterOutcomes.future_year_records_filtered;
    missingOrUnparseableYearFiltered += yearFilterOutcomes.missing_or_unparseable_year_records_filtered;
    const combined = [...records, ...yearFiltered];
    const deduped = deduplicateSourceRecords(combined, "doaj");
    records.splice(0, records.length, ...deduped.records.slice(0, PAGE_SIZE));
    duplicateCount += deduped.duplicate_count;
    hasMore = providerTotal > page * PAGE_SIZE && rows.length > 0;
    if (!hasMore || records.length >= PAGE_SIZE) break;
    page += 1;
  }
  return {
    records: records.slice(0, PAGE_SIZE),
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

function summarizeCandidate(record, source) {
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
    record_url: candidateRecordUrl(record, source, identifiers)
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
function matchResults(references, records, source) {
  const matched = new Set();
  const conflicts = [];
  for (const record of records) {
    for (const reference of references) {
      const result = matchReferenceToRecord(reference, record, source);
      if (result.matched) {
        matched.add(reference.reference_id);
      } else if (result.reason === "strong_identifier_conflict") {
        conflicts.push({
          reference_id: reference.reference_id,
          expected: result.expected,
          actual: result.actual
        });
      }
    }
  }
  return { matched_reference_ids: [...matched], identity_conflicts: conflicts };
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
      retrieved_positive_reference_ids: [],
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
      provider_total: null
    };
  }

  const records = fetchResult.records;
  const positiveMatches = matchResults(eligible, records, source);
  const boundaryMatches = matchResults(boundary, records, source);
  const matched = new Set(positiveMatches.matched_reference_ids);
  const missing = eligible
    .filter(item => !matched.has(item.reference_id))
    .map(item => item.reference_id);

  return {
    case_id: benchmarkCase.id,
    topic: benchmarkCase.topic,
    source,
    query_type: queryType,
    sort_mode: sortMode,
    query,
    status: fetchResult.pagination_cap_reached ? "incomplete" : "completed",
    eligible_positive_reference_ids: eligible.map(item => item.reference_id),
    eligible_positive_reference_count: eligible.length,
    retrieved_positive_reference_ids: [...matched],
    not_retrieved_positive_reference_ids: fetchResult.pagination_cap_reached ? null : missing,
    retrieved_positive_reference_count: fetchResult.pagination_cap_reached ? null : matched.size,
    retrieval_rate_first_page: fetchResult.pagination_cap_reached || !eligible.length ? null : Number((matched.size / eligible.length).toFixed(4)),
    boundary_probe_ids: boundary.map(item => item.reference_id),
    boundary_probe_retrieved_ids: boundaryMatches.matched_reference_ids,
    identity_conflicts: positiveMatches.identity_conflicts,
    candidate_identifier_coverage: candidateIdentifierCoverage(records, source),
    unique_candidate_count: fetchResult.unique_candidate_count ?? records.length,
    duplicate_records_filtered: fetchResult.duplicate_records_filtered ?? null,
    below_min_year_records_filtered: fetchResult.below_min_year_records_filtered ?? null,
    future_year_records_filtered: fetchResult.future_year_records_filtered ?? 0,
    missing_or_unparseable_year_records_filtered: fetchResult.missing_or_unparseable_year_records_filtered ?? null,
    pages_fetched: fetchResult.pages_fetched ?? 1,
    pagination_cap_reached: fetchResult.pagination_cap_reached === true,
    request_urls: fetchResult.request_urls || [fetchResult.request_url],
    first_page_candidates: records.map(record => summarizeCandidate(record, source)),
    candidate_count_received: fetchResult.candidate_count_received,
    candidate_count_after_year_filter: fetchResult.candidate_count_after_year_filter ?? null,
    result_count_first_page: records.length,
    provider_total: fetchResult.provider_total,
    has_more: fetchResult.has_more,
    request_url: fetchResult.request_url
  };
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
        const failedRows = rows.filter(item => item.status === "error");
        const incompleteRows = rows.filter(item => item.status === "incomplete");
        const eligibleCount = eligibleIds.size;
        const retrievedCount = retrievedIds.size;
        summary[source][sortMode][queryType] = {
          cases_tested: rows.length,
          cases_with_errors: failedRows.map(item => item.case_id),
          cases_incomplete: incompleteRows.map(item => item.case_id),
          eligible_positive_reference_count: eligibleCount,
          retrieved_positive_reference_count: failedRows.length || incompleteRows.length ? null : retrievedCount,
          not_retrieved_positive_reference_ids: failedRows.length || incompleteRows.length ? null : [...eligibleIds].filter(id => !retrievedIds.has(id)),
          retrieval_rate_first_page: failedRows.length || incompleteRows.length || !eligibleCount ? null : Number((retrievedCount / eligibleCount).toFixed(4))
        };
      }
    }
  }
  return summary;
}
function toMarkdown(report) {
  const lines = [
    "# ResearchMate known-item retrieval pilot",
    "",
    "Run date: " + report.generated_at,
    "Reference set: " + report.reference_set_id,
    "Benchmark: " + report.benchmark_id,
    "Worker endpoint: " + report.worker_endpoint,
    "",
    "This tests the first 20 unique results for each provider when that provider is selected alone in the frontend. It does not simulate the combined All-provider page, is not an exhaustive search, and does not evaluate relevance, risk of bias, or clinical evidence quality.",
    "",
    "| Provider | Sort mode | Query | Eligible positive refs | Retrieved | First-page retrieval | Query errors | Incomplete |",
    "|---|---|---|---:|---:|---:|---|---|"
  ];
  for (const source of SOURCES) {
    for (const sortMode of SORT_MODES) {
      for (const queryType of QUERY_TYPES) {
        const row = report.summary[source][sortMode][queryType];
        lines.push("| " + source + " | " + sortMode + " | " + queryType + " | " + row.eligible_positive_reference_count + " | " + (row.retrieved_positive_reference_count ?? "not scored") + " | " + (row.retrieval_rate_first_page === null ? "not scored" : (row.retrieval_rate_first_page * 100).toFixed(1) + "%") + " | " + (row.cases_with_errors.join(", ") || "none") + " | " + (row.cases_incomplete.join(", ") || "none") + " |");
      }
    }
  }
  lines.push("", "## Case-level results", "");
  lines.push("| Case | Provider | Sort | Query | Eligible | Retrieved | Not retrieved | Pages | Pre-2010 filtered | Future filtered | Missing year filtered | Boundary probe | Status |");
  lines.push("|---|---|---|---|---:|---:|---|---:|---:|---:|---:|---|---|");
  for (const row of report.results) {
    lines.push("| " + row.case_id + " | " + row.source + " | " + row.sort_mode + " | " + row.query_type + " | " + row.eligible_positive_reference_count + " | " + (row.retrieved_positive_reference_count ?? "—") + " | " + ((row.not_retrieved_positive_reference_ids || []).join(", ") || "—") + " | " + (row.pages_fetched ?? "—") + " | " + (row.below_min_year_records_filtered ?? "—") + " | " + (row.future_year_records_filtered ?? "—") + " | " + (row.missing_or_unparseable_year_records_filtered ?? "—") + " | " + ((row.boundary_probe_retrieved_ids || []).join(", ") || "—") + " | " + row.status + " |");
  }
  lines.push("", "For DOAJ, year-filter counts partition all received candidates into in-range, below-minimum-year, future-year, and missing/unparseable-year records. These counts describe client-side year filtering before deduplication. Non-DOAJ sources do not populate the below-minimum or missing-year counters because their year constraints are applied upstream.", "");
  lines.push("A reference is counted as retrieved only when PMID or DOI matches without a conflicting strong identifier. Boundary probes are reported separately and never increase the positive retrieval score.", "");
  return lines.join("\n");
}
export async function runRetrievalBenchmark(referenceSet, benchmark) {
  const selectedCases = benchmark.cases.filter(testCase => referenceSet.articles.some(item => item.case_id === testCase.id));
  const results = [];
  const delayMs = { openalex: 300, pubmed: 650, europepmc: 500, doaj: 650 };
  for (const source of SOURCES) {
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
          results.push(summarizeQueryResult(referenceSet, benchmarkCase, source, queryType, sortMode, query, fetchResult, error));
          await sleep(delayMs[source]);
        }
      }
    }
  }
  const report = {
    schema_version: "1.2.0",
    audit_type: "known_item_first_page_retrieval_sort_comparison",
    generated_at: new Date().toISOString(),
    reference_set_id: referenceSet.reference_set_id,
    benchmark_id: benchmark.benchmark_id,
    benchmark_version: benchmark.version,
    worker_endpoint: WORKER_URL,
    query_types: QUERY_TYPES,
    sort_modes: SORT_MODES,
    sources: SOURCES,
    frontend_request_model: {
      year_from: MIN_YEAR,
      year_to: CURRENT_YEAR,
      sort_modes: {
        "year-desc": "Newest-first ordering; DOAJ fetches up to 100 relevance-ranked candidates, filters by year, deduplicates, sorts locally by year descending, then selects up to 20.",
        relevance: "Provider relevance ordering; OpenAlex, PubMed, Europe PMC and DOAJ preserve provider ranking and fetch additional pages only when year filtering or deduplication leaves fewer than 20 unique visible records."
      },
      exact_phrase: false,
      open_access_only: false,
      publication_type_filter: null,
      display_page_size: PAGE_SIZE,
      source_selection_mode: "Each provider is tested independently as the only selected source. The result window corresponds to the provider-specific first page, not the 20-record combined All-provider page.",
      combined_all_mode_tested: false,
      future_year_policy: "Discard records whose mapped publication year exceeds current UTC year, matching index.html addUniqueArticles(). Continue provider cursors until 20 unique year-valid records are collected or pagination ends.",
      deduplication_policy: "Mirror frontend article identity: DOI, PMID, PMCID, and OpenAlex Work ID; then normalized title+year+first-author or title+year+journal fallback. Never merge when shared strong identifiers conflict or identity keys are ambiguous.",
      source_page_sizes: { openalex: PAGE_SIZE, pubmed: PAGE_SIZE, europepmc: PAGE_SIZE, doaj: { "year-desc": DOAJ_CANDIDATE_WINDOW, relevance: PAGE_SIZE } }
    },
    reference_eligibility: {
      positive_references: referenceSet.articles.filter(item => item.reference_role === "positive_reference").length,
      boundary_probes: referenceSet.articles.filter(item => item.reference_role === "boundary_probe").length,
      eligible_by_source: Object.fromEntries(SOURCES.map(source => [source, referenceSet.articles.filter(item => item.reference_role === "positive_reference" && item.source_presence?.[source] === "present").length]))
    },
    summary: {},
    results
  };
  report.summary = aggregateSummary(results);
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
  const failed = report.results.filter(item => item.status !== "completed").length;
  console.log(`\nRetrieval pilot saved. Query errors: ${failed}/${report.results.length}. Results are first-page-only and should be interpreted descriptively.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
