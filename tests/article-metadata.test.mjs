import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  extractArticleSearchMetadata,
  reconstructOpenAlexAbstract,
  selectPreferredPublicationDate
} from "../article-metadata.mjs";
import worker, { parsePubMedMedlineRecords } from "../worker.js";

test("OpenAlex inverted abstracts are reconstructed in position order", () => {
  const result = reconstructOpenAlexAbstract({
    "nutrition": [2],
    "Clinical": [0],
    "therapy": [1],
    "during": [3],
    "pregnancy": [4]
  });

  assert.equal(result, "Clinical therapy nutrition during pregnancy");
});

test("abstract extraction prefers provider plain text and falls back to OpenAlex index", () => {
  assert.equal(
    extractArticleSearchMetadata({
      abstractText: "Europe PMC abstract text",
      abstract_inverted_index: { ignored: [0] }
    }).abstract,
    "Europe PMC abstract text"
  );

  assert.equal(
    extractArticleSearchMetadata({
      abstract_inverted_index: {
        "Gestational": [0],
        "diabetes": [1],
        "nutrition": [2],
        "therapy": [3]
      }
    }).abstract,
    "Gestational diabetes nutrition therapy"
  );

  assert.equal(
    extractArticleSearchMetadata({ abstract: "DOAJ abstract text" }).abstract,
    "DOAJ abstract text"
  );
});

test("OpenAlex keyword display names and Europe PMC MeSH descriptors are extracted", () => {
  const result = extractArticleSearchMetadata({
    keywords: [
      { id: "https://openalex.org/keywords/gestational-diabetes", display_name: "Gestational diabetes" },
      { display_name: "Nutrition therapy" }
    ],
    meshHeadingList: {
      meshHeading: [
        { descriptorName: "Pregnancy", qualifierNameList: { qualifierName: ["Diet therapy"] } }
      ]
    }
  });

  assert.deepEqual(result.keywords, [
    "Gestational diabetes",
    "Nutrition therapy",
    "Pregnancy",
    "Diet therapy"
  ]);
});

test("keyword strings are normalized for deduplication without changing display text", () => {
  const result = extractArticleSearchMetadata({
    keywords: ["Iron deficiency", " iron   deficiency ", "Anaemia"],
    keywordList: ["ANAEMIA", "Oral iron"]
  });

  assert.deepEqual(result.keywords, [
    "Iron deficiency",
    "Anaemia",
    "Oral iron"
  ]);
});

test("unreasonable OpenAlex abstract positions are ignored and do not allocate giant arrays", () => {
  const result = reconstructOpenAlexAbstract({
    valid: [0],
    negative: [-1],
    notInteger: [1.5],
    tooFar: [999999999],
    noPositions: []
  });

  assert.equal(result, "valid");
  assert.equal(reconstructOpenAlexAbstract(null), "");
  assert.equal(reconstructOpenAlexAbstract([]), "");
});

test("OpenAlex Worker selects abstract and keyword fields required by relevance scoring", () => {
  const workerSource = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.match(
    workerSource,
    /select",\s*"[^"]*abstract_inverted_index[^"]*keywords/
  );
});


test("PubMed MEDLINE parser captures abstracts, MeSH headings, and keywords by PMID", () => {
  const records = parsePubMedMedlineRecords([
    "PMID- 12345",
    "TI  - Nutrition therapy in pregnancy",
    "AB  - First abstract line",
    "      and its wrapped continuation.",
    "MH  - Pregnancy",
    "MH  - Diabetes, Gestational/therapy",
    "OT  - Medical nutrition therapy",
    "",
    "PMID- 67890",
    "TI  - A second article",
    "AB  - Second abstract.",
    "MH  - Humans"
  ].join("\n"));
  assert.equal(records.length, 2);
  assert.deepEqual(records[0], {
    pmid: "12345",
    abstractText: "First abstract line and its wrapped continuation.",
    meshHeadings: ["Pregnancy", "Diabetes, Gestational/therapy"],
    keywords: ["Medical nutrition therapy"]
  });
  assert.equal(records[1].abstractText, "Second abstract.");
  assert.deepEqual(records[1].meshHeadings, ["Humans"]);
});

async function runMockedPubMedSearch(efetchResponse, sort = "relevance") {
  const originalCaches = Object.getOwnPropertyDescriptor(globalThis, "caches");
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    writable: true,
    value: { default: { match: async () => null, put: async () => undefined } }
  });
  const calls = [];
  const summary = {
    result: {
      "12345": { uid: "12345", title: "Nutrition therapy in pregnancy", pubdate: "2022 Jan", authors: [] },
      "67890": { uid: "67890", title: "A second article", pubdate: "2021 Feb", authors: [] }
    }
  };
  const env = {
    NCBI_API_KEY: "test-key-not-a-real-secret",
    NCBI_RATE_LIMITER: {
      idFromName: () => "test-ncbi-global",
      get: () => ({
        fetch: async (_internalUrl, init) => {
          const upstream = new URL(JSON.parse(init.body).url);
          calls.push(upstream);
          if (upstream.pathname.endsWith("/esearch.fcgi")) {
            return new Response(JSON.stringify({
              esearchresult: { count: "2", idlist: ["12345", "67890"] }
            }), { status: 200, headers: { "Content-Type": "application/json" } });
          }
          if (upstream.pathname.endsWith("/esummary.fcgi")) {
            return new Response(JSON.stringify(summary), {
              status: 200,
              headers: { "Content-Type": "application/json" }
            });
          }
          if (upstream.pathname.endsWith("/efetch.fcgi")) return efetchResponse();
          return new Response("unexpected endpoint", { status: 400 });
        }
      })
    }
  };
  try {
    const requestUrl = new URL(
      "https://researchmate-api.baliemmm.workers.dev/?search=gestational%20diabetes&source=pubmed&from-year=2020&to-year=2025"
    );
    requestUrl.searchParams.set("sort", sort);
    const request = new Request(requestUrl, {
      headers: { Origin: "https://iqbalibrahim20-cell.github.io" }
    });
    const response = await worker.fetch(request, env);
    return { response, calls };
  } finally {
    if (originalCaches) Object.defineProperty(globalThis, "caches", originalCaches);
    else delete globalThis.caches;
  }
}

test("PubMed Worker enriches ESummary results with EFetch abstract and MeSH metadata", async () => {
  const { response, calls } = await runMockedPubMedSearch(() => new Response([
    "PMID- 12345",
    "AB  - Gestational diabetes management requires medical nutrition therapy.",
    "MH  - Diabetes, Gestational",
    "MH  - Pregnancy",
    "OT  - Medical nutrition therapy",
    "",
    "PMID- 67890",
    "AB  - A separate abstract.",
    "MH  - Humans"
  ].join("\n"), { status: 200, headers: { "Content-Type": "text/plain" } }));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.results.length, 2);
  assert.equal(payload.results[0].abstractText, "Gestational diabetes management requires medical nutrition therapy.");
  assert.deepEqual(payload.results[0].meshHeadings, ["Diabetes, Gestational", "Pregnancy"]);
  assert.deepEqual(payload.results[0].keywords, ["Medical nutrition therapy"]);
  assert.deepEqual(payload.meta.metadata_enrichment, {
    status: "complete",
    source: "PubMed EFetch MEDLINE",
    requested_records: 2,
    matched_records: 2,
    enriched_records: 2,
    records_with_abstract: 2,
    records_with_mesh: 2,
    records_with_keywords: 1
  });
  const efetch = calls.find(url => url.pathname.endsWith("/efetch.fcgi"));
  assert.ok(efetch);
  assert.equal(efetch.searchParams.get("db"), "pubmed");
  assert.equal(efetch.searchParams.get("rettype"), "medline");
  assert.equal(efetch.searchParams.get("retmode"), "text");
  assert.equal(efetch.searchParams.get("id"), "12345,67890");
  assert.match(efetch.searchParams.get("api_key") || "", /^test-key/);
});

test("PubMed search remains usable when optional EFetch metadata enrichment is unavailable", async () => {
  const { response, calls } = await runMockedPubMedSearch(
    () => new Response("upstream temporarily unavailable", { status: 503 })
  );
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.results.length, 2);
  assert.equal(payload.results[0].title, "Nutrition therapy in pregnancy");
  assert.equal(payload.results[0].abstractText, undefined);
  assert.equal(payload.meta.metadata_enrichment.status, "unavailable");
  assert.equal(payload.meta.metadata_enrichment.failure_code, "HTTP_503");
  assert.ok(calls.some(url => url.pathname.endsWith("/efetch.fcgi")));
});

test("NCBI Durable Object allowlist includes EFetch in both request validation points", () => {
  const workerSource = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.equal(workerSource.split('"/entrez/eutils/efetch.fcgi"').length - 1, 2);
});


test("PubMed chronological sorting skips EFetch because relevance metadata is not used", async () => {
  for (const sort of ["year-desc", "year-asc"]) {
    const { response, calls } = await runMockedPubMedSearch(
      () => {
        throw new Error("EFetch must not run for chronological sort " + sort);
      },
      sort
    );

    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.results.length, 2);
    assert.equal(payload.meta.metadata_enrichment.status, "skipped");
    assert.equal(
      payload.meta.metadata_enrichment.reason,
      "chronological_sort_does_not_use_relevance_metadata"
    );
    assert.ok(calls.some(url => url.pathname.endsWith("/esummary.fcgi")));
    assert.equal(calls.some(url => url.pathname.endsWith("/efetch.fcgi")), false);
  }
});


test("PubMed uses the earlier year when electronic publication precedes the print issue", () => {
  assert.equal(
    selectPreferredPublicationDate({
      epubdate: "2025 Sep 10",
      pubdate: "2027 Jan"
    }, "pubmed"),
    "2025 Sep 10"
  );
});

test("PubMed uses the earlier print year when electronic publication is later", () => {
  assert.equal(
    selectPreferredPublicationDate({
      epubdate: "2027 Jan",
      pubdate: "2026 Dec"
    }, "pubmed"),
    "2026 Dec"
  );
});

test("PubMed uses pubdate before non-standard year fields when epubdate is unavailable", () => {
  assert.equal(
    selectPreferredPublicationDate({
      year: 2026,
      pubdate: "2025 Dec"
    }, "pubmed"),
    "2025 Dec"
  );
});

test("PubMed falls back to its conventional publication date when epubdate is absent", () => {
  assert.equal(
    selectPreferredPublicationDate({ pubdate: "2024 Dec" }, "pubmed"),
    "2024 Dec"
  );
  assert.equal(selectPreferredPublicationDate({}, "pubmed"), "");
});

test("non-PubMed publication-date precedence remains unchanged", () => {
  assert.equal(
    selectPreferredPublicationDate({
      epubdate: "2025 Sep 10",
      publication_year: 2024,
      pubdate: "2023 Dec"
    }, "openalex"),
    "2024"
  );
});

test("frontend maps article years using the shared publication-date selector", () => {
  const frontendSource = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(
    frontendSource,
    /import \{ extractArticleSearchMetadata, selectPreferredPublicationDate \} from "\.\/article-metadata\.mjs";/
  );
  assert.match(
    frontendSource,
    /const publicationDate = selectPreferredPublicationDate\(a, source\);/
  );
  assert.match(
    frontendSource,
    /year:publicationDate\|\|"Tahun tidak tersedia"/
  );
});
