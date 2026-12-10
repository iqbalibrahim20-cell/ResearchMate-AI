import { readFile, writeFile, appendFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_REFERENCE_PATH = path.join(ROOT, "validation", "known-item-reference-set-v1.json");
const DEFAULT_REPORT_PATH = path.join(ROOT, "known-item-provider-presence-report.json");
const REFERENCE_PATH = process.env.RESEARCHMATE_REFERENCE_PATH
  ? path.resolve(ROOT, process.env.RESEARCHMATE_REFERENCE_PATH)
  : DEFAULT_REFERENCE_PATH;
const REPORT_PATH = process.env.RESEARCHMATE_PRESENCE_REPORT_PATH
  ? path.resolve(ROOT, process.env.RESEARCHMATE_PRESENCE_REPORT_PATH)
  : DEFAULT_REPORT_PATH;
const PROVIDERS = ["openalex", "pubmed", "europepmc", "doaj"];
const USER_AGENT = "ResearchMate-Known-Item-Validation/1.0 (https://github.com/iqbalibrahim20-cell/ResearchMate-AI)";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function normalizeTitle(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function titleAgreement(left, right) {
  const a = normalizeTitle(left);
  const b = normalizeTitle(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const tokensA = new Set(a.split(" ").filter(Boolean));
  const tokensB = new Set(b.split(" ").filter(Boolean));
  const intersection = [...tokensA].filter(token => tokensB.has(token)).length;
  const overlap = intersection / Math.max(tokensA.size, tokensB.size, 1);
  return overlap >= 0.90;
}

function digitsFromPmid(value) {
  const match = String(value || "").match(/(\d+)\/?$/);
  return match ? String(Number(match[1])) : "";
}

function normalizeDoi(value) {
  return String(value || "")
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:/i, "")
    .replace(/[\s.]+$/g, "")
    .toLowerCase();
}

function getDoajDoi(record) {
  const identifiers = record?.bibjson?.identifier || [];
  const hit = identifiers.find(item =>
    String(item?.type || "").toLowerCase() === "doi"
  );
  return normalizeDoi(hit?.id);
}

function response(status, note, evidence = {}) {
  return { status, note, evidence };
}

export function classifyOpenAlex(reference, httpStatus, record) {
  if (httpStatus === 404) {
    return response("absent", "OpenAlex returned HTTP 404 for the exact PMID lookup.", {
      matched_by: "PMID",
      http_status: httpStatus
    });
  }
  if (httpStatus !== 200 || !record) {
    return response("uncertain", "OpenAlex lookup did not return a usable HTTP 200 work record.", {
      http_status: httpStatus
    });
  }
  const returnedPmid = digitsFromPmid(record?.ids?.pmid);
  const samePmid = returnedPmid && returnedPmid === digitsFromPmid(reference.pmid);
  const sameDoi = reference.doi && normalizeDoi(record?.doi) === normalizeDoi(reference.doi);
  const matchingTitle = titleAgreement(reference.title, record?.display_name);
  const dualIdentifierMatch = Boolean(samePmid && sameDoi);
  if (dualIdentifierMatch || ((samePmid || sameDoi) && matchingTitle)) {
    return response(
      "present",
      dualIdentifierMatch && !matchingTitle
        ? "OpenAlex returned the exact PMID and DOI; its display title differs from the independently verified publisher title and is retained as a metadata variant."
        : "OpenAlex returned a work with a matching persistent identifier and a concordant title.",
      {
        matched_by: dualIdentifierMatch ? "PMID + DOI" : (samePmid ? "PMID" : "DOI"),
        openalex_id: record.id || "",
        returned_pmid: returnedPmid,
        returned_doi: record.doi || "",
        returned_title: record.display_name || "",
        title_match: matchingTitle,
        title_variant: dualIdentifierMatch && !matchingTitle
      }
    );
  }
  return response("uncertain", "A record was returned, but identifier and title agreement was insufficient to confirm the same article.", {
    returned_pmid: returnedPmid,
    returned_doi: record?.doi || "",
    returned_title: record?.display_name || "",
    id_match: Boolean(samePmid || sameDoi),
    title_match: matchingTitle
  });
}

export function classifyPubMed(reference, httpStatus, payload) {
  if (httpStatus !== 200 || !payload) {
    return response("uncertain", "PubMed exact PMID lookup did not return a usable HTTP 200 response.", {
      http_status: httpStatus
    });
  }

  const uid = digitsFromPmid(reference.pmid);
  const result = payload?.result;
  if (!result || typeof result !== "object" || !Array.isArray(result.uids)) {
    return response("uncertain", "PubMed ESummary payload did not contain the expected result/UID structure.", {
      http_status: httpStatus,
      payload_shape_valid: false
    });
  }
  const record = result[uid];
  const returnedUids = result.uids;
  const exactUidReturned = returnedUids.some(value => digitsFromPmid(value) === uid);

  if (!exactUidReturned) {
    return response("absent", "PubMed ESummary returned a valid result that does not contain the exact PMID.", {
      matched_by: "PMID",
      requested_pmid: uid,
      returned_uids: returnedUids
    });
  }
  if (!record) {
    return response("uncertain", "PubMed ESummary listed the requested PMID but omitted its detail record.", {
      requested_pmid: uid,
      returned_uids: returnedUids,
      detail_record_missing: true
    });
  }

  const articleIds = Array.isArray(record.articleids) ? record.articleids : [];
  const returnedDoi = normalizeDoi(
    articleIds.find(item => String(item?.idtype || "").toLowerCase() === "doi")?.value || ""
  );
  const expectedDoi = normalizeDoi(reference.doi);
  const returnedTitle = String(record.title || "");
  const matchingTitle = titleAgreement(reference.title, returnedTitle);
  const doiConflict = Boolean(expectedDoi && returnedDoi && expectedDoi !== returnedDoi);

  const exactDoiMatch = Boolean(expectedDoi && returnedDoi && expectedDoi === returnedDoi);
  if (!doiConflict && (matchingTitle || exactDoiMatch)) {
    return response(
      "present",
      exactDoiMatch && !matchingTitle
        ? "PubMed returned the exact PMID and DOI; its title field includes additional bibliographic notes and is retained as a title variant."
        : "PubMed returned the exact PMID with a concordant title and no contradictory DOI.",
      {
        matched_by: matchingTitle ? "PMID" : (exactDoiMatch ? "PMID + DOI" : "PMID"),
        returned_pmid: uid,
        returned_doi: returnedDoi,
        returned_title: returnedTitle,
        title_match: matchingTitle,
        title_variant: exactDoiMatch && !matchingTitle
      }
    );
  }

  return response("uncertain", "PubMed returned the requested PMID, but title or DOI metadata requires manual identity review.", {
    requested_pmid: uid,
    returned_pmid: digitsFromPmid(record.uid),
    returned_doi: returnedDoi,
    expected_doi: expectedDoi,
    returned_title: returnedTitle,
    title_match: matchingTitle,
    doi_conflict: doiConflict
  });
}

export function classifyEuropePmc(reference, httpStatus, payload) {
  if (httpStatus !== 200 || !payload) {
    return response("uncertain", "Europe PMC did not return a usable HTTP 200 response.", {
      http_status: httpStatus
    });
  }
  const results = payload?.resultList?.result;
  if (!Array.isArray(results)) {
    return response("uncertain", "Europe PMC returned an unexpected result-list structure; the lookup cannot establish presence or absence.", {
      payload_shape_valid: false,
      has_result_list: Boolean(payload?.resultList)
    });
  }
  if (!results.length) {
    const hitCount = Number(payload?.hitCount);
    if (!Number.isFinite(hitCount) || hitCount !== 0) {
      return response("uncertain", "Europe PMC returned no result rows without a valid zero hit count.", {
        hit_count: payload?.hitCount ?? null,
        payload_shape_valid: true
      });
    }
    return response("absent", "The exact PMID plus SRC:MED query returned zero Europe PMC records.", {
      matched_by: "PMID + SRC:MED",
      hit_count: hitCount
    });
  }
  const record = results.find(item =>
    String(item?.source || "").toUpperCase() === "MED" &&
    digitsFromPmid(item?.pmid || item?.id) === digitsFromPmid(reference.pmid)
  );
  if (!record) {
    return response("uncertain", "Europe PMC returned records, but none could be confirmed as the exact MED/PMID record.", {
      returned_count: results.length
    });
  }
  const doiMatch = reference.doi && normalizeDoi(record.doi) === normalizeDoi(reference.doi);
  const matchingTitle = titleAgreement(reference.title, record.title);
  const exactDoiMatch = Boolean(reference.doi && record.doi && doiMatch);
  if ((matchingTitle && (!reference.doi || !record.doi || doiMatch)) || exactDoiMatch) {
    return response(
      "present",
      exactDoiMatch && !matchingTitle
        ? "Europe PMC returned the exact MED PMID and DOI; its title field differs from the independently verified publisher title and is retained as a metadata variant."
        : "Europe PMC returned the exact MED/PMID record with a concordant title.",
      {
        matched_by: exactDoiMatch ? "PMID + DOI + SRC:MED" : "PMID + SRC:MED",
        returned_source: record.source,
        returned_pmid: record.pmid || record.id || "",
        returned_doi: record.doi || "",
        returned_title: record.title || "",
        title_match: matchingTitle,
        title_variant: exactDoiMatch && !matchingTitle,
        pmcid: record.pmcid || ""
      }
    );
  }
  return response("uncertain", "Europe PMC record identity needs manual review because title or DOI metadata does not fully agree.", {
    returned_source: record.source,
    returned_pmid: record.pmid || record.id || "",
    returned_doi: record.doi || "",
    returned_title: record.title || "",
    title_match: matchingTitle,
    doi_match: Boolean(doiMatch)
  });
}

export function classifyDoaj(reference, httpStatus, payload) {
  if (httpStatus !== 200 || !payload) {
    return response("uncertain", "DOAJ did not return a usable HTTP 200 response.", {
      http_status: httpStatus
    });
  }
  const records = payload?.results;
  const total = Number(payload?.total);
  if (!Array.isArray(records) || !Number.isFinite(total) || total < 0) {
    return response("uncertain", "DOAJ returned an unexpected article-search response structure; the lookup cannot establish presence or absence.", {
      payload_shape_valid: false,
      results_is_array: Array.isArray(records),
      total: payload?.total ?? null
    });
  }
  if (!reference.doi) {
    const matched = records.find(record =>
      titleAgreement(reference.title, record?.bibjson?.title) &&
      String(record?.bibjson?.year || "") === String(reference.publication_year || "")
    );
    return response(
      "uncertain",
      matched
        ? "DOAJ returned a matching title/year record, but no DOI is available in the reference; manual identity confirmation is required."
        : "No strong DOI is available for this reference. A title/year lookup cannot establish provider absence; manual review is required.",
      {
        matched_by: matched ? "title + year (provisional)" : "title + year query",
        returned_count: records.length,
        matched_title: matched?.bibjson?.title || ""
      }
    );
  }
  if (!records.length) {
    if (total !== 0) {
      return response("uncertain", "DOAJ returned no article rows but reported a non-zero total; the lookup is internally inconsistent.", {
        matched_by: "DOI",
        total
      });
    }
    return response("absent", "The exact DOI lookup returned zero DOAJ article records.", {
      matched_by: "DOI",
      total
    });
  }
  const expectedDoi = normalizeDoi(reference.doi);
  const exact = records.find(record => getDoajDoi(record) === expectedDoi);
  if (!exact) {
    return response("uncertain", "DOAJ returned search records, but no returned record carried the exact DOI.", {
      returned_count: records.length,
      returned_dois: records.map(getDoajDoi).filter(Boolean)
    });
  }
  const matchingTitle = titleAgreement(reference.title, exact?.bibjson?.title);
  if (matchingTitle) {
    return response("present", "DOAJ returned an article record with the exact DOI and a concordant title.", {
      matched_by: "DOI",
      doaj_record_id: exact.id || "",
      returned_doi: getDoajDoi(exact),
      returned_title: exact?.bibjson?.title || "",
      returned_year: exact?.bibjson?.year || ""
    });
  }
  return response("uncertain", "DOAJ returned the exact DOI but the title did not sufficiently agree; manual review is required.", {
    doaj_record_id: exact.id || "",
    returned_doi: getDoajDoi(exact),
    returned_title: exact?.bibjson?.title || "",
    title_match: false
  });
}

async function fetchJson(url, provider, retryCount = 3) {
  let lastError = "";
  for (let attempt = 1; attempt <= retryCount; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      let responseValue;
      try {
        responseValue = await fetch(url, {
          headers: {
            Accept: "application/json",
            "User-Agent": USER_AGENT
          },
          signal: controller.signal
        });
      } finally {
        clearTimeout(timer);
      }
      if (responseValue.status === 429 || responseValue.status >= 500) {
        const retryAfter = Number(responseValue.headers.get("retry-after") || 0);
        if (attempt < retryCount) {
          await sleep(Math.max(retryAfter * 1000, 500 * attempt));
          continue;
        }
        return { status: responseValue.status, payload: null, error: "Retry limit reached after transient upstream status." };
      }
      if (!responseValue.ok) {
        return { status: responseValue.status, payload: null, error: responseValue.status === 404 ? "" : (responseValue.statusText || "HTTP request failed.") };
      }
      const payload = await responseValue.json();
      return { status: responseValue.status, payload, error: "" };
    } catch (error) {
      lastError = error?.name === "AbortError" ? "Request timeout." : String(error?.message || error);
      if (attempt < retryCount) await sleep(500 * attempt);
    }
  }
  return { status: 0, payload: null, error: lastError || "Network request failed." };
}

async function runPool(items, concurrency, worker) {
  const output = new Array(items.length);
  let cursor = 0;
  async function runner() {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      output[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, runner));
  return output;
}

function requestUrlFor(provider, reference) {
  if (provider === "openalex") {
    return `https://api.openalex.org/works/pmid:${encodeURIComponent(reference.pmid)}?select=id,ids,doi,display_name,publication_year`;
  }
  if (provider === "pubmed") {
    const params = new URLSearchParams({
      db: "pubmed",
      id: reference.pmid,
      retmode: "json"
    });
    return `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?${params.toString()}`;
  }
  if (provider === "europepmc") {
    const params = new URLSearchParams({
      query: `EXT_ID:${reference.pmid} AND SRC:MED`,
      format: "json",
      resultType: "core",
      pageSize: "2"
    });
    return `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${params.toString()}`;
  }
  if (provider === "doaj") {
    const query = reference.doi
      ? `doi:${reference.doi}`
      : `bibjson.title.exact:"${reference.title.replace(/["\\]/g, " ")}"`;
    return `https://doaj.org/api/search/articles/${encodeURIComponent(query)}?page=1&pageSize=10`;
  }
  throw new Error(`Unsupported provider: ${provider}`);
}

async function checkOne(provider, reference, index) {
  const url = requestUrlFor(provider, reference);
  const { status, payload, error } = await fetchJson(url, provider);
  let classified;
  if (provider === "openalex" && status === 404 && !error) {
    classified = classifyOpenAlex(reference, status, null);
  } else if (error || !payload) {
    classified = response("uncertain", `${provider} lookup failed or was incomplete: ${error || "no JSON response"}`, {
      http_status: status,
      request_url: url
    });
  } else if (provider === "openalex") {
    classified = classifyOpenAlex(reference, status, payload);
  } else if (provider === "pubmed") {
    classified = classifyPubMed(reference, status, payload);
  } else if (provider === "europepmc") {
    classified = classifyEuropePmc(reference, status, payload);
  } else {
    classified = classifyDoaj(reference, status, payload);
  }
  return {
    reference_id: reference.reference_id,
    case_id: reference.case_id,
    title: reference.title,
    doi: reference.doi || "",
    pmid: reference.pmid || "",
    provider,
    ...classified,
    checked_at: new Date().toISOString(),
    request_url: url
  };
}

function summarize(report) {
  const summary = {};
  for (const provider of PROVIDERS) {
    const rows = report.results.filter(item => item.provider === provider);
    summary[provider] = Object.fromEntries(
      ["present", "absent", "not_assessed", "uncertain"].map(status => [
        status,
        rows.filter(item => item.status === status).length
      ])
    );
  }
  return summary;
}

function markdownSummary(report) {
  const lines = [
    "## Known-item reference provider-presence audit",
    "",
    `Checked: ${report.checked_at}`,
    `Reference-set version: ${report.reference_set_version}`,
    "",
    "| Provider | Present | Absent | Uncertain | Not assessed |",
    "|---|---:|---:|---:|---:|"
  ];
  for (const provider of PROVIDERS) {
    const row = report.summary[provider];
    lines.push(`| ${provider} | ${row.present} | ${row.absent} | ${row.uncertain} | ${row.not_assessed} |`);
  }
  lines.push("", "### Per-article details", "");
  lines.push("| Reference | Provider | Status | Note |");
  lines.push("|---|---|---|---|");
  for (const item of report.results) {
    lines.push(`| ${item.reference_id} | ${item.provider} | ${item.status} | ${String(item.note).replace(/\|/g, "\\|")} |`);
  }
  lines.push("", "This audit measures whether known reference records are indexed by each provider. It does not restrict live ResearchMate searches and does not measure relevance or recall of all literature.", "");
  return lines.join("\n");
}

export async function runAudit(referenceSet) {
  if (!referenceSet || !Array.isArray(referenceSet.articles) || !referenceSet.articles.length) {
    throw new Error("Known-item reference set is missing or empty.");
  }
  const articles = referenceSet.articles;
  const results = [];
  const settings = {
    openalex: { concurrency: 2, delay_ms: 300 },
    pubmed: { concurrency: 1, delay_ms: 450 },
    europepmc: { concurrency: 2, delay_ms: 300 },
    doaj: { concurrency: 1, delay_ms: 550 }
  };
  for (const provider of PROVIDERS) {
    const setting = settings[provider];
    const providerRows = await runPool(articles, setting.concurrency, async (reference, index) => {
      if (index > 0) await sleep(setting.delay_ms);
      return checkOne(provider, reference, index);
    });
    results.push(...providerRows);
  }
  const report = {
    schema_version: "1.0.0",
    audit_type: "known_item_reference_provider_presence",
    reference_set_id: referenceSet.reference_set_id,
    reference_set_version: referenceSet.version,
    reference_count: articles.length,
    providers: PROVIDERS,
    checked_at: new Date().toISOString(),
    summary: {},
    results
  };
  report.summary = summarize(report);
  return report;
}

async function main() {
  const referenceSet = JSON.parse(await readFile(REFERENCE_PATH, "utf8"));
  const report = await runAudit(referenceSet);
  await writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, markdownSummary(report), "utf8");
  }
  console.log(markdownSummary(report));
  console.log(`\nDetailed JSON report written to ${path.relative(ROOT, REPORT_PATH)}`);
  const totalUncertain = Object.values(report.summary).reduce((sum, counts) => sum + counts.uncertain + counts.not_assessed, 0);
  if (totalUncertain) {
    console.log(`\nProvider-presence audit completed with ${totalUncertain} unresolved status(es). Review before scoring; unresolved statuses are not retrieval misses.`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
