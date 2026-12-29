import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ALLOWED_FILES = new Set([
  "index.html",
  "research-query-engine.mjs",
  "search-coverage.mjs",
  "retrieval-sort.mjs",
  "retrieval-query.mjs",
  "article-relevance.mjs",
  "article-metadata.mjs"
]);
const WORKER_PATTERN = "https://researchmate-api.baliemmm.workers.dev/**";
const EUROPE_PMC_PATTERN = "https://www.ebi.ac.uk/europepmc/**";
const DOAJ_PATTERN = "https://doaj.org/api/**";
const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "Content-Type",
  "cache-control": "no-store"
};

let server;
let browser;
let baseUrl;

function sendStaticFile(request, response) {
  const pathname = new URL(request.url || "/", "http://127.0.0.1").pathname;
  const filename = pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1));

  if (!ALLOWED_FILES.has(filename)) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  readFile(join(ROOT, filename))
    .then(content => {
      const contentType = filename.endsWith(".html")
        ? "text/html; charset=utf-8"
        : "text/javascript; charset=utf-8";
      response.writeHead(200, {
        "content-type": contentType,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff"
      });
      response.end(content);
    })
    .catch(() => {
      response.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      response.end("Could not read test fixture");
    });
}

function jsonResponse(data, status = 200) {
  return {
    status,
    headers: {
      ...CORS_HEADERS,
      "content-type": "application/json; charset=utf-8"
    },
    body: JSON.stringify(data)
  };
}

function openAlexRecord(index, overrides = {}) {
  const title = overrides.title || `OpenAlex hypertension article ${index}`;
  const doi = overrides.doi || `10.5555/openalex.article.${index}`;
  const pmid = overrides.pmid || String(60000000 + index);

  return {
    id: `https://openalex.org/W${900000000 + index}`,
    doi: `https://doi.org/${doi}`,
    display_name: title,
    publication_year: overrides.year || 2024,
    authorships: [{
      author: { display_name: overrides.author || `Researcher ${index}` }
    }],
    ids: { pmid: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` },
    primary_location: {
      source: { display_name: overrides.journal || "Journal of Browser Testing" },
      landing_page_url: `https://publisher.example.test/openalex/${index}`,
      is_oa: false
    },
    open_access: { is_oa: false },
    type: "article"
  };
}

function openAlexPage(records, { cursor = "", hasMore = false, count = records.length } = {}) {
  return {
    results: records,
    meta: {
      count,
      page_size: 20,
      next_cursor: cursor,
      has_more: hasMore,
      timed_out: false
    }
  };
}

async function createPage(t, viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.setDefaultNavigationTimeout(7000);
  const pageErrors = [];

  page.on("pageerror", error => pageErrors.push(error.message));

  t.after(async () => {
    await context.close();
    assert.deepEqual(pageErrors, [], "the page should not throw uncaught JavaScript errors");
  });

  await page.goto(baseUrl, { waitUntil: "load" });
  return page;
}

async function submitSearch(page, { query = "hypertension", source = "openalex", sort = "relevance" } = {}) {
  await page.locator("#sourceSelect").selectOption(source);

  // Sorting controls live inside the collapsed "Filter pencarian" details panel.
  // The default is year-desc, so open the panel only when the test needs another mode.
  if (sort !== "year-desc") {
    const filterSummary = page.locator("#searchForm details summary");
    if (!(await page.locator("#sortSelect").isVisible())) {
      await filterSummary.click();
    }
    await page.locator("#sortSelect").selectOption(sort);
  }

  await page.locator("#query").fill(query);
  await page.getByRole("button", { name: "Cari artikel" }).click();
}

async function waitForResults(page, expectedCount, timeout = 8000) {
  await page.waitForFunction(
    count => {
      const button = document.querySelector("#searchButton");
      const cards = document.querySelectorAll("#results article.result");
      return button && !button.disabled && cards.length === count;
    },
    expectedCount,
    { timeout }
  );
}

before(async () => {
  server = http.createServer(sendStaticFile);
  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", resolveListen);
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Could not determine the local test-server port.");
  }
  baseUrl = `http://127.0.0.1:${address.port}/`;

  browser = await chromium.launch({ headless: true });
});

after(async () => {
  await browser?.close();
  if (server?.listening) {
    await new Promise((resolveClose, rejectClose) => {
      server.close(error => error ? rejectClose(error) : resolveClose());
    });
  }
});

test("OpenAlex search renders 20 results and a live query interpretation", async t => {
  const page = await createPage(t);
  const requests = [];

  await page.route(WORKER_PATTERN, async route => {
    const url = new URL(route.request().url());
    requests.push(url);
    await route.fulfill(jsonResponse(openAlexPage(
      Array.from({ length: 20 }, (_, index) => openAlexRecord(index + 1))
    )));
  });

  await page.locator("#sourceSelect").selectOption("openalex");
  await page.locator("#query").fill("hypertension");
  assert.equal(await page.locator("#queryInterpretation").isVisible(), true);

  await page.getByRole("button", { name: "Cari artikel" }).click();
  await waitForResults(page, 20);

  assert.equal(await page.locator("#results article.result").count(), 20);
  assert.equal(await page.getByRole("heading", { name: "OpenAlex hypertension article 1" , exact: true }).count(), 1);
  assert.equal(await page.locator("#results .source-badge").first().textContent(), "OpenAlex");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].searchParams.get("source"), "openalex");
  assert.equal(requests[0].searchParams.get("search"), "hypertension");
});

test("pagination requests the next cursor and changes the visible page without duplicates", async t => {
  const page = await createPage(t);
  const requests = [];

  await page.route(WORKER_PATTERN, async route => {
    const url = new URL(route.request().url());
    requests.push(url);

    if (url.searchParams.get("cursor") === "cursor-page-2") {
      await route.fulfill(jsonResponse(openAlexPage(
        Array.from({ length: 20 }, (_, index) => openAlexRecord(index + 21))
      )));
      return;
    }

    await route.fulfill(jsonResponse(openAlexPage(
      Array.from({ length: 20 }, (_, index) => openAlexRecord(index + 1)),
      { cursor: "cursor-page-2", hasMore: true, count: 40 }
    )));
  });

  await submitSearch(page);
  await waitForResults(page, 20);

  assert.equal(await page.getByRole("heading", { name: "OpenAlex hypertension article 1" , exact: true }).count(), 1);
  assert.equal(await page.locator("#moreButton").isVisible(), true);

  await page.locator("#moreButton").click();

  // Wait for the page transition itself, not merely the still-visible 20 cards
  // from page one (the search button is already enabled during page navigation).
  await page.getByRole("heading", {
    name: "OpenAlex hypertension article 21",
    exact: true
  }).waitFor({ state: "visible" });
  await page.locator("#pageNumbers button[aria-current='page']")
    .filter({ hasText: "2" })
    .waitFor({ state: "visible" });

  assert.equal(await page.getByRole("heading", { name: "OpenAlex hypertension article 21", exact: true }).count(), 1);
  assert.equal(await page.getByRole("heading", { name: "OpenAlex hypertension article 1", exact: true }).count(), 0);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].searchParams.get("cursor"), "cursor-page-2");
  assert.equal(requests[1].searchParams.get("page"), "1");
  assert.equal(await page.locator("#moreButton").isVisible(), false);

  await page.getByRole("button", { name: "Buka halaman 1" }).click();
  assert.equal(await page.getByRole("heading", { name: "OpenAlex hypertension article 1" , exact: true }).count(), 1);
});

test("a failed provider is shown as an error and its retry action recovers", async t => {
  const page = await createPage(t);
  let requests = 0;

  await page.route(WORKER_PATTERN, async route => {
    requests += 1;
    if (requests === 1) {
      await route.fulfill(jsonResponse({
        error: "Upstream service unavailable",
        message: "Temporary test outage"
      }, 502));
      return;
    }

    await route.fulfill(jsonResponse(openAlexPage(
      Array.from({ length: 20 }, (_, index) => openAlexRecord(index + 1))
    )));
  });

  await submitSearch(page);
  await page.getByRole("button", { name: "Coba lagi OpenAlex" }).waitFor({ state: "visible" });
  assert.match(await page.locator("#results").innerText(), /Temporary test outage/);

  await page.getByRole("button", { name: "Coba lagi OpenAlex" }).click();
  await waitForResults(page, 20);

  assert.equal(requests, 2);
  assert.equal(await page.getByRole("heading", { name: "OpenAlex hypertension article 1" , exact: true }).count(), 1);
  assert.doesNotMatch(await page.locator("#results").innerText(), /Coba lagi OpenAlex/);
});

test("All-source mode merges a shared DOI into one record and preserves all provider badges", async t => {
  const page = await createPage(t);
  const sharedDoi = "10.5555/shared.cross-provider";
  const sharedPmid = "55555555";
  const sharedTitle = "Shared multi-provider hypertension article";

  await page.route(WORKER_PATTERN, async route => {
    const url = new URL(route.request().url());
    const source = url.searchParams.get("source");

    if (source === "openalex") {
      const records = [
        openAlexRecord(1, {
          title: sharedTitle,
          doi: sharedDoi,
          pmid: sharedPmid,
          author: "Shared Author",
          journal: "Journal of Browser Testing"
        }),
        ...Array.from({ length: 19 }, (_, index) => openAlexRecord(index + 2))
      ];
      await route.fulfill(jsonResponse(openAlexPage(records)));
      return;
    }

    if (source === "pubmed") {
      await route.fulfill(jsonResponse({
        results: [{
          uid: sharedPmid,
          pmid: sharedPmid,
          doi: sharedDoi,
          title: sharedTitle,
          pubdate: "2024 Jan",
          author: [{ name: "Shared Author" }],
          fulljournalname: "Journal of Browser Testing",
          articleids: [
            { idtype: "doi", value: sharedDoi }
          ]
        }],
        meta: { count: 1, has_more: false, next_cursor: "" }
      }));
      return;
    }

    throw new Error(`Unexpected Worker source in All-source test: ${source}`);
  });

  await page.route(EUROPE_PMC_PATTERN, async route => {
    await route.fulfill(jsonResponse({
      hitCount: 1,
      nextCursorMark: "",
      resultList: {
        result: [{
          id: sharedPmid,
          source: "MED",
          pmid: sharedPmid,
          doi: sharedDoi,
          title: sharedTitle,
          pubYear: "2024",
          authorString: "Shared Author",
          journalTitle: "Journal of Browser Testing"
        }]
      }
    }));
  });

  await page.route(DOAJ_PATTERN, async route => {
    await route.fulfill(jsonResponse({
      total: 1,
      results: [{
        id: "doaj-shared-record",
        bibjson: {
          title: sharedTitle,
          year: "2024",
          author: [{ name: "Shared Author" }],
          journal: { title: "Journal of Browser Testing" },
          identifier: [{ type: "doi", id: sharedDoi }]
        }
      }]
    }));
  });

  await submitSearch(page, { source: "all", sort: "year-desc" });
  await waitForResults(page, 20);

  const matchingCards = page.locator("#results article.result").filter({
    hasText: sharedTitle
  });
  assert.equal(await matchingCards.count(), 1);

  const badges = await matchingCards.first().locator(".source-badge").allTextContents();
  const providerBadges = badges
    .filter(label => ["OpenAlex", "PubMed", "Europe PMC", "DOAJ"].includes(label))
    .sort();
  assert.deepEqual(providerBadges, ["DOAJ", "Europe PMC", "OpenAlex", "PubMed"]);
  assert.equal(await page.locator("#results article.result").count(), 20);
  assert.match(await page.locator("#results").innerText(), /20 artikel pada halaman ini/);
});

test("journal discovery merges Crossref and DOAJ records when either ISSN overlaps", async t => {
  const page = await createPage(t);

  await page.route(/^https:\/\/api\.crossref\.org\/journals\?/, async route => {
    const url = new URL(route.request().url());
    assert.equal(url.searchParams.get("rows"), "10");
    await route.fulfill(jsonResponse({
      status: "ok",
      message: {
        items: [{
          title: "Clinical Nutrition",
          ISSN: ["0261-5614", "1532-1983"],
          publisher: "Elsevier",
          "works-count": 123
        }]
      }
    }));
  });

  await page.route(/^https:\/\/doaj\.org\/api\/search\/journals\//, async route => {
    const url = new URL(route.request().url());
    assert.equal(url.searchParams.get("page"), "1");
    assert.equal(url.searchParams.get("pageSize"), "10");
    await route.fulfill(jsonResponse({
      results: [{
        bibjson: {
          title: "Clinical Nutrition",
          eissn: "1532-1983",
          publisher: { name: "Elsevier" }
        }
      }]
    }));
  });

  await page.locator("#searchMode").selectOption("journals");
  await page.locator("#query").fill("Clinical Nutrition");
  await page.getByRole("button", { name: "Cari jurnal" }).click();
  await page.waitForFunction(() => {
    const button = document.querySelector("#searchButton");
    return button && !button.disabled &&
      document.querySelectorAll("#results article.journal-result").length > 0;
  }, undefined, { timeout: 8000 });

  const cards = page.locator("#results article.journal-result");
  assert.equal(await cards.count(), 1, "overlapping print/electronic ISSNs should identify one journal");
  const badges = (await cards.first().locator(".source-badge").allTextContents()).sort();
  assert.deepEqual(badges, ["Crossref", "DOAJ"]);
  assert.match(await cards.first().innerText(), /0261-5614/);
  assert.match(await cards.first().innerText(), /1532-1983/);
});

test("conflicted article identifiers disable automatic DOI and full-text actions but retain the source record", async t => {
  const page = await createPage(t);
  const workerRequests = [];
  const europePmcRequests = [];

  await page.route(WORKER_PATTERN, async route => {
    const url = new URL(route.request().url());
    workerRequests.push(url);

    await route.fulfill(jsonResponse({
      results: [{
        uid: "77777777",
        pmid: "77777777",
        title: "Conflicted identity test article",
        pubdate: "2024 Jan",
        author: [{ name: "Example Researcher" }],
        fulljournalname: "Journal of Identity Testing",
        articleids: [
          { idtype: "doi", value: "10.5555/identity.first" },
          { idtype: "doi", value: "10.5555/identity.second" }
        ]
      }],
      meta: { count: 1, has_more: false, next_cursor: "" }
    }));
  });

  await page.route(EUROPE_PMC_PATTERN, async route => {
    europePmcRequests.push(route.request().url());
    await route.fulfill(jsonResponse({
      hitCount: 0,
      nextCursorMark: "",
      resultList: { result: [] }
    }));
  });

  await submitSearch(page, { query: "identity test", source: "pubmed" });
  await waitForResults(page, 1);

  const card = page.locator("#results article.result").filter({
    hasText: "Conflicted identity test article"
  });
  assert.equal(await card.count(), 1);
  assert.match(await card.innerText(), /Peringatan konsistensi identitas artikel/);
  assert.match(await card.innerText(), /DOI/);

  // A conflicted record must not offer an aggregate DOI verification action
  // or a clickable primary title, but its provider-specific record remains usable.
  assert.equal(await card.locator("h3 a").count(), 0);
  assert.equal(await card.getByRole("button", { name: "Verifikasi DOI" }).count(), 0);
  assert.equal(await card.getByRole("link", { name: "Buka rekaman PubMed" }).count(), 1);

  const fullTextButton = card.getByRole("button", {
    name: "Pencarian full text dinonaktifkan karena konflik identitas"
  });
  assert.equal(await fullTextButton.isDisabled(), true);

  // No automatic Crossref or Europe PMC request should be made for this record.
  assert.equal(workerRequests.filter(url => url.searchParams.has("verify-doi")).length, 0);
  assert.equal(europePmcRequests.length, 0);
});

test("DOAJ applies the selected publication-year range upstream and validates returned records locally", async t => {
  const page = await createPage(t);
  let requestedQuery = "";

  await page.route(DOAJ_PATTERN, async route => {
    const requestUrl = new URL(route.request().url());
    const encodedQuery = requestUrl.pathname.split("/api/search/articles/")[1] || "";
    requestedQuery = decodeURIComponent(encodedQuery);

    await route.fulfill(jsonResponse({
      total: 2,
      results: [
        {
          id: "doaj-in-range-2021",
          bibjson: {
            title: "Hypertension nutrition intervention in 2021",
            year: "2021",
            author: [{ name: "Example Researcher" }],
            journal: { title: "Journal of Year Filter Testing" },
            link: [{ type: "fulltext", url: "https://publisher.example.test/article-2021" }]
          }
        },
        {
          id: "doaj-out-of-range-2019",
          bibjson: {
            title: "Hypertension nutrition intervention in 2019",
            year: "2019",
            author: [{ name: "Example Researcher" }],
            journal: { title: "Journal of Year Filter Testing" }
          }
        }
      ]
    }));
  });

  await page.locator("#sourceSelect").selectOption("doaj");
  await page.locator("#searchForm details summary").click();
  await page.locator("#yearFrom").fill("2020");
  await page.locator("#yearTo").fill("2022");
  await page.locator("#query").fill("hypertension");
  await page.getByRole("button", { name: "Cari artikel" }).click();
  await waitForResults(page, 1);

  assert.match(requestedQuery, /bibjson\.year:\[2020 TO 2022\]/);
  assert.equal(await page.getByRole("heading", {
    name: "Hypertension nutrition intervention in 2021",
    exact: true
  }).count(), 1);
  assert.equal(await page.getByRole("heading", {
    name: "Hypertension nutrition intervention in 2019",
    exact: true
  }).count(), 0);
});

test("the search page remains usable at a narrow mobile viewport", async t => {
  const page = await createPage(t, { width: 390, height: 844 });

  await page.route(WORKER_PATTERN, async route => {
    await route.fulfill(jsonResponse(openAlexPage([
      openAlexRecord(1)
    ])));
  });

  await submitSearch(page, { source: "openalex", sort: "relevance" });
  await waitForResults(page, 1);

  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth
  }));
  assert.ok(
    dimensions.document <= dimensions.viewport,
    `mobile page should not overflow horizontally: ${JSON.stringify(dimensions)}`
  );
  assert.equal(await page.getByRole("heading", { name: "OpenAlex hypertension article 1" , exact: true }).isVisible(), true);
});
