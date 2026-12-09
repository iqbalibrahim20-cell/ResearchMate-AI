import test from "node:test";
import assert from "node:assert/strict";

import { buildSearchQuery } from "../research-query-engine.mjs";

const SEARCH = "hypertension NOT diabetes AND (pregnancy OR preeclampsia)";
const TIMEOUT_MS = 20_000;

async function fetchJSON(url, label) {
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const text = await response.text();

  assert.ok(
    response.ok,
    label + " rejected the generated query (HTTP " + response.status + "): " +
      text.slice(0, 500)
  );

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    assert.fail(label + " returned a non-JSON response: " + text.slice(0, 500));
  }
  return data;
}

test("PubMed accepts the generated Boolean and MeSH query", async () => {
  const query = buildSearchQuery(SEARCH, "pubmed");
  const url = new URL("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi");
  url.searchParams.set("db", "pubmed");
  url.searchParams.set("term", query);
  url.searchParams.set("retmode", "json");
  url.searchParams.set("retmax", "1");

  const data = await fetchJSON(url, "PubMed");
  assert.ok(data?.esearchresult, "PubMed response must contain esearchresult");
  assert.match(String(data.esearchresult.count ?? ""), /^\d+$/);
  assert.ok(Array.isArray(data.esearchresult.idlist));
});

test("OpenAlex accepts the generated scoped Boolean query", async () => {
  const query = buildSearchQuery(SEARCH, "openalex");
  const url = new URL("https://api.openalex.org/works");
  url.searchParams.set("search.title_abstract_keywords", query);
  url.searchParams.set("per-page", "1");
  url.searchParams.set("select", "id,title,publication_year");

  const data = await fetchJSON(url, "OpenAlex");
  assert.ok(data?.meta && typeof data.meta === "object");
  assert.ok(Array.isArray(data.results));
});

test("Europe PMC accepts the generated TITLE/ABSTRACT Boolean query", async () => {
  const query = buildSearchQuery(SEARCH, "europepmc");
  const url = new URL("https://www.ebi.ac.uk/europepmc/webservices/rest/search");
  url.searchParams.set("query", query);
  url.searchParams.set("format", "json");
  url.searchParams.set("resultType", "lite");
  url.searchParams.set("pageSize", "1");
  url.searchParams.set("sort", "FIRST_PDATE_D desc");

  const data = await fetchJSON(url, "Europe PMC with first-publication-date sort");
  assert.ok(data?.resultList && typeof data.resultList === "object");
  assert.match(String(data.hitCount ?? ""), /^\d+$/);
});

test("DOAJ accepts the generated title/keyword Boolean query", async () => {
  const query = buildSearchQuery(SEARCH, "doaj");
  const url = new URL("https://doaj.org/api/search/articles/" + encodeURIComponent(query));
  url.searchParams.set("page", "1");
  url.searchParams.set("pageSize", "1");

  const data = await fetchJSON(url, "DOAJ");
  assert.ok(Array.isArray(data?.results), "DOAJ response must contain a results array");
  const count = data.total ?? data.totalResults ?? data.count;
  if (count !== undefined && count !== null) {
    assert.ok(Number.isFinite(Number(count)), "DOAJ total count must be numeric");
  }
});
