import test from "node:test";
import assert from "node:assert/strict";

const WORKER_URL = String(process.env.RESEARCHMATE_WORKER_URL || "").trim();
const TIMEOUT_MS = 45_000;

test("PR #61 Worker Preview enriches live PubMed records through EFetch", async () => {
  assert.ok(
    WORKER_URL,
    "RESEARCHMATE_WORKER_URL must point to the isolated PR #61 Cloudflare Worker Preview"
  );

  const url = new URL(WORKER_URL);
  url.searchParams.set("search", "gestational diabetes mellitus");
  url.searchParams.set("source", "pubmed");
  url.searchParams.set("from-year", "2020");
  url.searchParams.set("to-year", "2025");
  url.searchParams.set("sort", "relevance");

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const body = await response.text();

  assert.equal(
    response.status,
    200,
    "Worker Preview must return HTTP 200. Response: " + body.slice(0, 1200)
  );

  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    assert.fail("Worker Preview returned non-JSON output: " + body.slice(0, 1200));
  }

  assert.ok(
    Array.isArray(payload.results),
    "PubMed response must include a results array"
  );
  assert.ok(
    payload.results.length > 0,
    "Live PubMed query should return at least one article"
  );

  const enrichment = payload.meta?.metadata_enrichment;
  assert.ok(
    enrichment && typeof enrichment === "object",
    "PubMed metadata_enrichment diagnostics must be present"
  );

  console.log("PubMed EFetch enrichment:", JSON.stringify(enrichment));
  console.log("PubMed first result metadata:", JSON.stringify({
    pmid: payload.results[0].pmid || payload.results[0].uid || null,
    title: payload.results[0].title || null,
    hasAbstract: Boolean(payload.results[0].abstractText),
    meshCount: Array.isArray(payload.results[0].meshHeadings)
      ? payload.results[0].meshHeadings.length
      : 0,
    keywordCount: Array.isArray(payload.results[0].keywords)
      ? payload.results[0].keywords.length
      : 0
  }));

  assert.ok(
    ["complete", "partial"].includes(enrichment.status),
    "EFetch enrichment must complete or be explicitly partial; got " +
      JSON.stringify(enrichment)
  );
  assert.ok(
    Number(enrichment.matched_records) > 0,
    "EFetch must match at least one ESummary article by PMID"
  );
  assert.ok(
    Number(enrichment.records_with_abstract) > 0,
    "EFetch must return at least one abstract"
  );
  assert.ok(
    payload.results.some(article => typeof article.abstractText === "string" && article.abstractText.trim()),
    "At least one PubMed result must contain an abstractText field"
  );
});
