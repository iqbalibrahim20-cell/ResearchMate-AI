import test from "node:test";
import assert from "node:assert/strict";

import { buildSearchQuery } from "../research-query-engine.mjs";
import { buildDOAJArticleQuery } from "../retrieval-query.mjs";

const SEARCH = "anemia NOT malaria AND (nutrition OR metabolic)";
const TIMEOUT_MS = 30_000;
const MAX_ATTEMPTS = 3;

class UpstreamUnavailableError extends Error {
  constructor(provider, detail, reason = "upstream service is unavailable") {
    super(provider + " smoke test skipped: " + reason + ". " + detail);
    this.name = "UpstreamUnavailableError";
  }
}

async function fetchJSON(url, label) {
  let lastError;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let response;
    console.log(label + ": request attempt " + attempt + "/" + MAX_ATTEMPTS);

    try {
      response = await fetch(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
    } catch (error) {
      lastError = error;
      if (attempt < MAX_ATTEMPTS) {
        console.warn(label + ": transient network failure (" +
          String(error?.name || "Error") + ": " +
          String(error?.message || "no message") + "); retrying once.");
        await new Promise(resolve => setTimeout(resolve, 1_000));
        continue;
      }
      throw new Error(label + " network request failed after " + attempt +
        " attempts (" + String(error?.name || "Error") + "): " +
        String(error?.message || "no message"));
    }

    const text = await response.text();

    if (!response.ok) {
      const message = label + " rejected the generated query (HTTP " +
        response.status + "): " + text.slice(0, 500);

      // Provider quota exhaustion and upstream 5xx responses are availability
      // failures, not evidence that the generated query is invalid. Preserve
      // the distinction by marking those checks skipped/indeterminate.
      if (
        response.status === 429 &&
        /daily budget|budget.*used up|used up.*budget/i.test(text)
      ) {
        throw new UpstreamUnavailableError(
          label,
          message,
          "provider daily request budget is exhausted"
        );
      }

      if (
        attempt < MAX_ATTEMPTS &&
        (response.status === 429 || response.status >= 500)
      ) {
        lastError = new Error(message);
        let bodyRetryAfter = 0;
        try {
          bodyRetryAfter = Number(JSON.parse(text)?.retryAfter) || 0;
        } catch {
          // Some upstream services return HTML error bodies.
        }
        const headerRetryAfter = Number(response.headers.get("retry-after")) || 0;
        const retryDelayMs = response.status === 429
          ? Math.min(Math.max(headerRetryAfter * 1_000, bodyRetryAfter * 1_000, 1_000), 60_000)
          : 1_000;
        console.warn(label + ": transient HTTP " + response.status +
          "; retrying after " + retryDelayMs + " ms (attempt " +
          (attempt + 1) + "/" + MAX_ATTEMPTS + ").");
        await new Promise(resolve => setTimeout(resolve, retryDelayMs));
        continue;
      }

      if (response.status === 429 || response.status >= 500) {
        throw new UpstreamUnavailableError(
          label,
          message,
          response.status === 429
            ? "provider rate limit or quota prevented validation"
            : "provider returned a server-side error and could not validate the query"
        );
      }

      assert.fail(message);
    }

    try {
      const data = JSON.parse(text);
      console.log(label + ": success on attempt " + attempt);
      return data;
    } catch {
      assert.fail(label + " returned a non-JSON response: " + text.slice(0, 500));
    }
  }

  throw lastError || new Error(label + " request failed.");
}

test("PubMed accepts the generated Boolean and MeSH query", async t => {
  const query = buildSearchQuery("hypertension AND (" + SEARCH + ")", "pubmed");
  const url = new URL("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi");
  url.searchParams.set("db", "pubmed");
  url.searchParams.set("term", query);
  url.searchParams.set("retmode", "json");
  url.searchParams.set("retmax", "1");

  let data;
  try {
    data = await fetchJSON(url, "PubMed");
  } catch (error) {
    if (error instanceof UpstreamUnavailableError) {
      t.skip(error.message);
      return;
    }
    throw error;
  }
  assert.ok(data?.esearchresult, "PubMed response must contain esearchresult");
  assert.match(String(data.esearchresult.count ?? ""), /^\d+$/);
  assert.ok(Array.isArray(data.esearchresult.idlist));
});

test("OpenAlex accepts the generated scoped Boolean query", async t => {
  const query = buildSearchQuery(SEARCH, "openalex");
  const url = new URL("https://api.openalex.org/works");
  url.searchParams.set("search.title_abstract_keywords", query);
  url.searchParams.set("per-page", "1");
  url.searchParams.set("select", "id,title,publication_year,abstract_inverted_index,keywords");

  let data;
  try {
    data = await fetchJSON(url, "OpenAlex");
  } catch (error) {
    if (error instanceof UpstreamUnavailableError) {
      t.skip(error.message);
      return;
    }
    throw error;
  }
  assert.ok(data?.meta && typeof data.meta === "object");
  assert.ok(Array.isArray(data.results));
  const first = data.results[0];
  if (first) {
    assert.ok(
      first.abstract_inverted_index === null ||
      first.abstract_inverted_index === undefined ||
      typeof first.abstract_inverted_index === "object",
      "OpenAlex abstract inverted index must be a JSON object when present"
    );
    assert.ok(
      first.keywords === undefined || first.keywords === null || Array.isArray(first.keywords),
      "OpenAlex keywords must be an array when present"
    );
  }
});

test("Europe PMC accepts the generated TITLE/ABSTRACT Boolean query", async t => {
  const query = buildSearchQuery(SEARCH, "europepmc");
  const url = new URL("https://www.ebi.ac.uk/europepmc/webservices/rest/search");
  url.searchParams.set("query", query);
  url.searchParams.set("format", "json");
  url.searchParams.set("resultType", "core");
  url.searchParams.set("pageSize", "1");
  url.searchParams.set("sort", "FIRST_PDATE_D desc");

  let data;
  try {
    data = await fetchJSON(url, "Europe PMC with first-publication-date sort");
  } catch (error) {
    if (error instanceof UpstreamUnavailableError) {
      t.skip(error.message);
      return;
    }
    throw error;
  }
  assert.ok(data?.resultList && typeof data.resultList === "object");
  assert.match(String(data.hitCount ?? ""), /^\d+$/);
  const first = Array.isArray(data.resultList.result) ? data.resultList.result[0] : null;
  assert.ok(!first || (typeof first === "object" && !Array.isArray(first)),
    "Europe PMC core results must contain article objects");
});

test("DOAJ accepts the generated title/keyword Boolean query with publication-year range", async t => {
  const query = buildDOAJArticleQuery(SEARCH, {
    yearFrom: 2020,
    yearTo: 2022,
    minYear: 2010,
    currentYear: new Date().getUTCFullYear(),
    exact: false
  });
  const url = new URL("https://doaj.org/api/search/articles/" + encodeURIComponent(query));
  url.searchParams.set("page", "1");
  url.searchParams.set("pageSize", "1");

  let data;
  try {
    data = await fetchJSON(url, "DOAJ");
  } catch (error) {
    if (error instanceof UpstreamUnavailableError) {
      t.skip(error.message);
      return;
    }
    throw error;
  }
  assert.ok(Array.isArray(data?.results), "DOAJ response must contain a results array");
  const count = data.total ?? data.totalResults ?? data.count;
  if (count !== undefined && count !== null) {
    assert.ok(Number.isFinite(Number(count)), "DOAJ total count must be numeric");
  }
});
