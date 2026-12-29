import { buildSearchQuery, extractPubMedIdentifier } from "./research-query-engine.mjs";

const ALLOWED_ORIGIN =
  "https://iqbalibrahim20-cell.github.io";
const ALLOWED_API_HOST = "researchmate-api.baliemmm.workers.dev";

// Match the frontend's 20-record first-page candidate batch.
const PAGE_SIZE = 20;
const PUBMED_ESEARCH_LIMIT = 10000;
const PUBMED_UID_MIN = 1;
const PUBMED_UID_MAX = 9999999999;
const MIN_YEAR = 2010;
const MAX_SEARCH_LENGTH = 200;
const UPSTREAM_TIMEOUT_MS = 12000;

const SEARCH_CACHE_TTL = 300;
const DOI_CACHE_TTL = 86400;
const LINK_CHECK_TIMEOUT_MS = 5000;
const LINK_CHECK_TOTAL_TIMEOUT_MS = 15000;
const DNS_LOOKUP_TIMEOUT_MS = 2500;
const MAX_LINK_REDIRECTS = 5;
const MAX_LINK_LENGTH = 2048;

/* =========================
   CORS AND RESPONSE
========================= */

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Expose-Headers": "Retry-After",
    ...extra
  };
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    })
  });
}

/* =========================
   INPUT VALIDATION
========================= */

function getPage(value) {
  if (value === null || value === "") return 0;

  const page = Number(value);

  if (
    !Number.isSafeInteger(page) ||
    page < 0 ||
    page > Math.floor(Number.MAX_SAFE_INTEGER / PAGE_SIZE)
  ) {
    return null;
  }

  return page;
}

function validateYearRange(params) {
  const currentYear = new Date().getUTCFullYear();

  function parseYear(value, fallback) {
    if (value === null || value === "") {
      return fallback;
    }

    const year = Number(value);

    if (
      !Number.isInteger(year) ||
      year < MIN_YEAR ||
      year > currentYear
    ) {
      return null;
    }

    return year;
  }

  const fromYear = parseYear(
    params.get("from-year"),
    MIN_YEAR
  );

  const toYear = parseYear(
    params.get("to-year"),
    currentYear
  );

  if (fromYear === null || toYear === null) {
    return {
      error: "Invalid publication year",
      message:
        `Years must be between ${MIN_YEAR} and ${currentYear}`
    };
  }

  if (fromYear > toYear) {
    return {
      error: "Invalid publication year range",
      message: "from-year cannot exceed to-year"
    };
  }

  return { fromYear, toYear };
}

function cleanDOI(value) {
  return String(value || "")
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .replace(/[.,;]+$/, "");
}

function isValidDOI(value) {
  return (
    value.length <= 500 &&
    /^10\.\d{4,9}\/\S+$/i.test(value) &&
    !/[\u0000-\u001F\u007F]/.test(value)
  );
}

function normalizeQuery(search, exact = false) {
  const query = String(search || "").trim();

  if (!exact) return query;

  return `"${query.replace(/"/g, "")}"`;
}

function buildOpenAlexType(type) {
  const types = {
    "journal-article": "article",
    "review": "review",
    "book-chapter": "book-chapter",
    "preprint": "preprint"
  };

  return types[type] || "";
}


/* =========================
   UPSTREAM TIMEOUT
========================= */

async function fetchWithTimeout(url, options = {}, timeoutMs = UPSTREAM_TIMEOUT_MS) {
  const controller = new AbortController();

  const timer = setTimeout(
    () => controller.abort(),
    timeoutMs
  );

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });

  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error(
        "Upstream request timed out after " +
        timeoutMs +
        " ms"
      );
    }

    throw error;

  } finally {
    clearTimeout(timer);
  }
}

async function readUpstreamJSON(response, serviceName) {
  const text = await response.text();
  let data = null;

  try {
    data = JSON.parse(text);
  } catch {
    // Preserve raw upstream text for non-JSON errors.
  }

  const applicationError =
    data?.error ||
    data?.ERROR ||
    data?.esearchresult?.error ||
    data?.esearchresult?.ERROR;

  const possibleMessages = [
    data?.error,
    data?.ERROR,
    data?.message,
    data?.detail,
    data?.esearchresult?.error,
    data?.esearchresult?.ERROR,
    text
  ];

  const rateLimited =
    response.status === 429 ||
    possibleMessages.some(value =>
      typeof value === "string" &&
      /api rate limit exceeded|rate.?limit exceeded|too many requests/i.test(value)
    );

  // Include rateLimited in this condition so HTTP 200 JSON errors are not
  // accidentally returned as successful NCBI results.
  if (!response.ok || applicationError || rateLimited) {
    const detailValue =
      applicationError ||
      data?.message ||
      data?.detail ||
      data?.esearchresult?.error ||
      data?.esearchresult?.ERROR ||
      text ||
      "";

    const detail = (
      typeof detailValue === "object"
        ? JSON.stringify(detailValue)
        : String(detailValue)
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 350);

    const status = response.ok
      ? (rateLimited ? 429 : 502)
      : response.status;

    const rateLimitHint = rateLimited
      ? " NCBI sedang membatasi laju penggunaan key atau IP. Worker akan memperlambat permintaan dan mencoba ulang; jika berulang, tunggu sejenak karena batas key dipakai bersama oleh semua pengguna aplikasi."
      : "";

    const error = new Error(
      serviceName +
      " HTTP " +
      status +
      (detail ? ": " + detail : "") +
      rateLimitHint
    );

    error.status = status;
    error.retryAfter = response.headers.get("Retry-After") || "";
    throw error;
  }

  if (!data || typeof data !== "object") {
    throw new Error(serviceName + " returned an invalid JSON response.");
  }

  if (
    serviceName === "PubMed ESearch" &&
    !data.esearchresult
  ) {
    throw new Error(
      "PubMed ESearch tidak mengembalikan objek esearchresult yang valid."
    );
  }

  return data;
}

/* =========================
   SAFE EXTERNAL LINK CHECK
========================= */

function isPublicIPv4(address) {
  const parts = String(address || "").split(".");
  if (parts.length !== 4 || parts.some(part => !/^\d{1,3}$/.test(part))) return false;
  const p = parts.map(Number);
  if (p.some(n => n < 0 || n > 255)) return false;
  const [a,b,c] = p;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 0 && c === 0) return false;
  if (a === 192 && b === 0 && c === 2) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 192 && b === 168) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

function parseIPv6(address) {
  let value = String(address || "").toLowerCase().split("%")[0];
  if (value.includes(".")) {
    const at = value.lastIndexOf(":");
    if (at < 0) return null;
    const v4 = value.slice(at + 1).split(".").map(Number);
    if (v4.length !== 4 || v4.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    value = value.slice(0, at + 1) + hi + ":" + lo;
  }
  if ((value.match(/::/g) || []).length > 1) return null;
  const halves = value.split("::");
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length > 1 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - left.length - right.length;
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return null;
  const words = [...left, ...Array(Math.max(0, missing)).fill("0"), ...right]
    .map(x => /^[0-9a-f]{1,4}$/.test(x) ? parseInt(x,16) : NaN);
  return words.length === 8 && words.every(Number.isFinite) ? words : null;
}

function isPublicIPv6(address) {
  const words = parseIPv6(address);
  if (!words) return false;
  const first = words[0], second = words[1];
  if (first < 0x2000 || first > 0x3fff) return false;
  if (first === 0x2001 && (second <= 0x01ff || second === 0x0db8)) return false; // IETF special-purpose and documentation ranges
  if (first === 0x2002) return false;
  if (first === 0x3fff && second < 0x1000) return false;
  return true;
}

async function assertPublicDNS(host, deadline) {
  async function lookup(type) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("Link-check time budget exceeded during DNS lookup.");
    const query = new URL("https://cloudflare-dns.com/dns-query");
    query.searchParams.set("name", host);
    query.searchParams.set("type", type);
    const response = await fetchWithTimeout(query.toString(), {
      headers: { "Accept": "application/dns-json" }
    }, Math.min(DNS_LOOKUP_TIMEOUT_MS, remaining));
    if (!response.ok) throw new Error("Public DNS lookup failed with HTTP " + response.status + ".");
    const data = await response.json();
    if (!data || (data.Status !== 0 && data.Status !== 3)) throw new Error("Public DNS lookup returned an invalid response.");
    return (Array.isArray(data.Answer) ? data.Answer : [])
      .filter(x => x.type === 1 || x.type === 28)
      .map(x => ({ type:x.type, address:String(x.data || "").replace(/^\[|\]$/g, "") }));
  }
  const answers = (await Promise.all([lookup("A"), lookup("AAAA")])).flat();
  if (!answers.length) throw new Error("Hostname does not resolve to a public IP address.");
  for (const answer of answers) {
    const isPublic = answer.type === 1 ? isPublicIPv4(answer.address) : isPublicIPv6(answer.address);
    if (!isPublic) throw new Error("Hostname resolves to a private, reserved, or non-public IP address.");
  }
}

async function validatePublicHttpsURL(value, deadline) {
  const raw = String(value || "").trim();
  if (!raw || raw.length > MAX_LINK_LENGTH) throw new Error("Invalid or oversized URL.");
  let url;
  try { url = new URL(raw); } catch { throw new Error("URL format is invalid."); }
  if (url.protocol !== "https:") throw new Error("Only HTTPS links can be checked.");
  if (url.username || url.password) throw new Error("URLs containing embedded credentials are not allowed.");
  if (url.port && url.port !== "443") throw new Error("Only the standard HTTPS port is allowed.");
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const isIPv4Literal = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
  const isIPv6Literal = host.includes(":");
  const blockedSuffixes = [".localhost", ".local", ".internal", ".home", ".lan", ".test", ".invalid", ".example"];
  if (isIPv4Literal || isIPv6Literal || !host.includes(".") || host === "localhost" ||
      blockedSuffixes.some(suffix => host.endsWith(suffix)) || host === ALLOWED_API_HOST) {
    throw new Error("Private, local, or unsupported hostnames are not allowed.");
  }
  if (deadline - Date.now() <= 0) throw new Error("Link-check time budget exceeded.");
  await assertPublicDNS(host, deadline);
  url.hash = "";
  return url;
}

function classifyLinkStatus(status) {
  if (status >= 200 && status < 300) return "REACHABLE";
  if (status === 401) return "AUTH_REQUIRED";
  if (status === 403) return "ACCESS_BLOCKED";
  if (status === 404 || status === 410) return "NOT_FOUND";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 500) return "SERVER_ERROR";
  if (status >= 300 && status < 400) return "REDIRECT_UNRESOLVED";
  return "HTTP_ERROR";
}

async function discardLinkResponse(response) {
  try {
    if (response && response.body) await response.body.cancel();
  } catch {
    // Response body is intentionally not consumed.
  }
}

async function fetchLinkWithSafeRedirects(initialURL, method, deadline) {
  let currentURL = initialURL;
  let redirectsFollowed = 0;

  for (let hop = 0; hop <= MAX_LINK_REDIRECTS; hop++) {
    const headers = {
      "Accept": "text/html,application/pdf,application/xhtml+xml,*/*;q=0.8",
      "User-Agent": "ResearchMateAI-LinkChecker/1.0"
    };
    if (method === "GET") headers.Range = "bytes=0-0";

    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("Link-check time budget exceeded.");
    const response = await fetchWithTimeout(
      currentURL.toString(),
      { method, headers, redirect: "manual" },
      Math.min(LINK_CHECK_TIMEOUT_MS, remaining)
    );

    if (![301, 302, 303, 307, 308].includes(response.status)) {
      return { response, finalURL: currentURL, redirectsFollowed };
    }

    const location = response.headers.get("Location");
    if (!location) return { response, finalURL: currentURL, redirectsFollowed };

    if (redirectsFollowed >= MAX_LINK_REDIRECTS) {
      await discardLinkResponse(response);
      throw new Error("Redirect limit exceeded.");
    }

    let nextURL;
    try { nextURL = new URL(location, currentURL); }
    catch {
      await discardLinkResponse(response);
      throw new Error("Redirect target is invalid.");
    }

    await discardLinkResponse(response);
    nextURL = await validatePublicHttpsURL(nextURL.toString(), deadline);
    currentURL = nextURL;
    redirectsFollowed++;
  }

  throw new Error("Redirect limit exceeded.");
}

async function handleLinkCheck(rawURL) {
  const deadline = Date.now() + LINK_CHECK_TOTAL_TIMEOUT_MS;
  let checkedURL;
  try { checkedURL = await validatePublicHttpsURL(rawURL, deadline); }
  catch (error) {
    return jsonResponse({
      status: "INVALID_URL",
      reachable: false,
      message: String(error?.message || error)
    }, 400);
  }

  let method = "HEAD";
  try {
    let checked = await fetchLinkWithSafeRedirects(checkedURL, "HEAD", deadline);

    // Some hosts reject HEAD even when the document is publicly readable.
    if ([403, 405, 501].includes(checked.response.status)) {
      await discardLinkResponse(checked.response);
      method = "GET_RANGE";
      checked = await fetchLinkWithSafeRedirects(checkedURL, "GET", deadline);
    }

    const response = checked.response;
    const httpStatus = response.status;
    const contentType = String(response.headers.get("Content-Type") || "")
      .split(";")[0].trim().toLowerCase();
    const contentLength = response.headers.get("Content-Length");
    const finalPath = checked.finalURL.pathname.toLowerCase();
    const looksLikePDF = contentType === "application/pdf" || finalPath.endsWith(".pdf");
    const status = classifyLinkStatus(httpStatus);
    const messages = {
      REACHABLE: looksLikePDF
        ? "Server merespons dan header menunjukkan dokumen PDF. Isi PDF belum diunduh atau dibaca."
        : "Server merespons. Halaman atau dokumen dapat dijangkau, tetapi isi artikel belum diperiksa.",
      AUTH_REQUIRED: "Server meminta autentikasi. Artikel mungkin memerlukan akun atau langganan.",
      ACCESS_BLOCKED: "Server menolak pemeriksaan otomatis. Link masih mungkin dapat dibuka melalui browser pengguna.",
      NOT_FOUND: "Server menyatakan halaman atau dokumen tidak ditemukan.",
      RATE_LIMITED: "Server membatasi permintaan otomatis. Coba lagi nanti atau buka link langsung.",
      SERVER_ERROR: "Server tujuan mengalami kesalahan. Ini belum membuktikan link permanen mati.",
      REDIRECT_UNRESOLVED: "Server mengembalikan pengalihan yang tidak dapat diselesaikan.",
      HTTP_ERROR: "Server merespons dengan status HTTP yang tidak umum untuk akses artikel."
    };
    await discardLinkResponse(response);

    return jsonResponse({
      status,
      reachable: status === "REACHABLE",
      http_status: httpStatus,
      content_type: contentType || null,
      looks_like_pdf: looksLikePDF,
      content_length: contentLength && /^\d+$/.test(contentLength) ? Number(contentLength) : null,
      checked_via: method,
      redirects_followed: checked.redirectsFollowed,
      checked_at: new Date().toISOString(),
      message: messages[status] || "Status link telah diperiksa."
    });
  } catch (error) {
    const message = String(error?.message || error);
    const timeout = /timed out|timeout/i.test(message);
    return jsonResponse({
      status: timeout ? "TIMEOUT" : "CONNECTION_ERROR",
      reachable: false,
      http_status: null,
      checked_via: method,
      checked_at: new Date().toISOString(),
      message: timeout
        ? "Server tidak memberikan respons dalam batas waktu pemeriksaan."
        : "Pemeriksaan koneksi gagal: " + message
    });
  }
}

/* =========================
   CACHE
========================= */

async function cachedResponse(request, ttl, handler) {
  const cache = caches.default;
  const cacheKey = new Request(request.url, {
    method: "GET"
  });

  try {
    const cached = await cache.match(cacheKey);

    if (cached) {
      return cached;
    }
  } catch {
    // Cache failure must not block a valid upstream request.
  }

  const response = await handler();

  if (!response.ok) {
    return response;
  }

  const headers = new Headers(response.headers);

  headers.set(
    "Cache-Control",
    `public, max-age=${ttl}`
  );

  const cacheableResponse = new Response(
    response.body,
    {
      status: response.status,
      statusText: response.statusText,
      headers
    }
  );

  try {
    await cache.put(
      cacheKey,
      cacheableResponse.clone()
    );
  } catch {
    // Cache failure must not block the response.
  }

  return cacheableResponse;
}

/* =========================
   OPTIONAL RATE LIMITING
========================= */

async function checkRateLimit(request, env) {
  // Rate limiting is active only when the
  // RATE_LIMITER binding is configured in Cloudflare.

  if (!env.RATE_LIMITER) {
    return null;
  }

  const ip =
    request.headers.get("CF-Connecting-IP") ||
    "unknown";

  try {
    const result = await env.RATE_LIMITER.limit({
      key: ip
    });

    if (!result.success) {
      return jsonResponse({
        error: "Too many requests",
        message:
          "Please wait before making another request."
      }, 429, {
        "Retry-After": "60"
      });
    }

    return null;

  } catch {
    // Fail closed when rate limiting is configured
    // but its service cannot be reached.
    return jsonResponse({
      error: "Rate limiting unavailable",
      message:
        "The request could not be processed safely."
    }, 503);
  }
}

/* =========================
   CROSSREF DOI VERIFICATION
========================= */

async function handleCrossref(doi) {
  const normalized = cleanDOI(doi);

  if (!isValidDOI(normalized)) {
    return jsonResponse({
      error: "Invalid DOI format",
      status: "INVALID_FORMAT"
    }, 400);
  }

  const encodedDOI = normalized
    .split("/")
    .map(segment => encodeURIComponent(segment))
    .join("/");

  const url =
    "https://api.crossref.org/works/" + encodedDOI;

  const response = await fetchWithTimeout(url, {
    headers: {
      "Accept": "application/json",
      "User-Agent":
        "ResearchMateAI/1.0 (literature metadata verification)"
    }
  });

  const text = await response.text();
  const contentType = response.headers.get("content-type") || "unknown";

  let data;

  try {
    data = JSON.parse(text);
  } catch {
    const preview = String(text || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 240);

    return jsonResponse({
      error: "Crossref returned invalid JSON",
      message: response.ok
        ? "Crossref responded, but the response was not valid JSON."
        : "Crossref returned a non-JSON error response.",
      upstream_status: response.status,
      upstream_status_text: response.statusText,
      content_type: contentType,
      response_format: /html/i.test(contentType) ? "html" : "non-json",
      body_preview: preview || "(empty response)"
    }, response.ok ? 502 : (response.status >= 400 && response.status < 500 ? response.status : 502));
  }

  if (!response.ok) {
    const upstreamMessage =
      data?.message ||
      data?.status ||
      "Crossref could not retrieve this DOI";

    return jsonResponse({
      error: "Crossref request failed",
      message: String(upstreamMessage),
      upstream_status: response.status
    }, response.status >= 400 && response.status < 500
      ? response.status
      : 502);
  }

  // Preserve the original Crossref success structure.
  return jsonResponse(data);
}

/* =========================
   OPENALEX SEARCH
========================= */

async function searchOpenAlex(params, env) {
  if (!env.OPENALEX_API_KEY) {
    return jsonResponse({ error: "OpenAlex API key is not configured" }, 500);
  }

  const search = params.get("search");
  const exact = params.get("exact") === "true";
  const normalizedDOI = cleanDOI(search);
  const doiQuery = isValidDOI(normalizedDOI);
  let translatedSearch = "";
  if (!doiQuery) {
    try {
      translatedSearch = buildSearchQuery(search, "openalex", exact);
    } catch (error) {
      return jsonResponse({
        error: "Invalid search query",
        message: String(error?.message || error)
      }, 400);
    }
  }
  const yearRange = doiQuery
    ? { fromYear: MIN_YEAR, toYear: MIN_YEAR }
    : validateYearRange(params);
  if (yearRange.error) return jsonResponse(yearRange, 400);

  const { fromYear, toYear } = yearRange;
  const page = getPage(params.get("page"));
  if (page === null) {
    return jsonResponse({ error: "Invalid page parameter", message: "Page must be a non-negative safe integer." }, 400);
  }

  const cursor = params.get("cursor") || "*";
  if (cursor.length > 2048) return jsonResponse({ error: "Invalid cursor parameter" }, 400);

  const filters = [];
  if (doiQuery) {
    // An exact DOI lookup must not be hidden by generic search filters.
    filters.push("doi:https://doi.org/" + normalizedDOI.toLowerCase());
  } else {
    filters.push(
      "from_publication_date:" + fromYear + "-01-01",
      "to_publication_date:" + toYear + "-12-31"
    );
    const openAlexType = buildOpenAlexType(params.get("type"));
    if (openAlexType) filters.push("type:" + openAlexType);
    if (params.get("open-access") === "true") filters.push("is_oa:true");
  }

  const sortValue = params.get("sort");
  // OpenAlex rejects relevance_score sorting when a DOI filter is used
  // without a text-search parameter. A DOI lookup is already an exact match,
  // so leave upstream ordering untouched for that path.
  let sort = doiQuery ? "" : "relevance_score:desc";
  if (sortValue === "year-desc") sort = doiQuery ? "" : "publication_year:desc,relevance_score:desc";
  else if (sortValue === "year-asc") sort = doiQuery ? "" : "publication_year:asc,relevance_score:desc";

  const apiUrl = new URL("https://api.openalex.org/works");
  if (!doiQuery) {
    // The broad search parameter also scans PDF full text. Use only title,
    // abstract and keywords so unrelated book chapters are not returned
    // merely because a phrase appears somewhere in the body of a PDF.
    apiUrl.searchParams.set("search.title_abstract_keywords", translatedSearch);
  }
  apiUrl.searchParams.set("per-page", String(PAGE_SIZE));
  apiUrl.searchParams.set("cursor", cursor);
  apiUrl.searchParams.set("filter", filters.join(","));
  if (sort) apiUrl.searchParams.set("sort", sort);
  apiUrl.searchParams.set("select", "id,doi,title,display_name,publication_year,authorships,primary_location,best_oa_location,open_access,locations,type,ids,relevance_score,abstract_inverted_index,keywords");
  apiUrl.searchParams.set("api_key", env.OPENALEX_API_KEY);

  const response = await fetchWithTimeout(apiUrl.toString(), {
    headers: { "Accept": "application/json" }
  });
  const data = await readUpstreamJSON(response, "OpenAlex");
  const results = Array.isArray(data.results) ? data.results : [];
  const upstreamCursor = typeof data.meta?.next_cursor === "string" ? data.meta.next_cursor : "";

  return jsonResponse({
    results,
    meta: {
      count: data.meta?.count ?? null,
      page,
      page_size: PAGE_SIZE,
      next_cursor: upstreamCursor,
      has_more: Boolean(upstreamCursor),
      timed_out: data.meta?.timed_out === true
    }
  });
}

/**
 * Parse PubMed EFetch MEDLINE text into PMID-keyed search metadata.
 * Repeated MH/OT fields and indented continuation lines are preserved.
 */
export function parsePubMedMedlineRecords(content) {
  const source = String(content || "");
  if (!source.trim()) return [];
  const records = [];
  let fields = {};
  let currentField = "";
  const multiValueFields = new Set(["MH", "OT"]);

  function appendValue(key, value) {
    if (multiValueFields.has(key)) {
      if (!Array.isArray(fields[key])) fields[key] = [];
      fields[key].push(value);
    } else {
      fields[key] = fields[key]
        ? String(fields[key]) + " " + value
        : value;
    }
  }

  function finishRecord() {
    const pmid = String(fields.PMID || "").trim();
    if (pmid) {
      const list = value => (Array.isArray(value) ? value : value ? [value] : [])
        .map(item => String(item || "").replace(/\s+/g, " ").trim())
        .filter(Boolean);
      records.push({
        pmid,
        abstractText: list(fields.AB).join(" ").trim(),
        meshHeadings: list(fields.MH),
        keywords: list(fields.OT)
      });
    }
    fields = {};
    currentField = "";
  }

  for (const rawLine of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.replace(/\s+$/, "");
    const match = line.match(/^([A-Z][A-Z0-9]{1,3})\s*-\s?(.*)$/);
    if (match) {
      const [, field, value] = match;
      if (field === "PMID" && fields.PMID) finishRecord();
      currentField = field;
      appendValue(field, value.trim());
      continue;
    }
    if (!line.trim()) {
      if (fields.PMID) finishRecord();
      continue;
    }
    if (currentField && /^\s{2,}\S/.test(line)) {
      const continuation = line.trim();
      if (multiValueFields.has(currentField)) {
        const values = fields[currentField];
        if (Array.isArray(values) && values.length) {
          values[values.length - 1] += " " + continuation;
        }
      } else {
        fields[currentField] = String(fields[currentField] || "") + " " + continuation;
      }
    }
  }
  if (fields.PMID) finishRecord();
  return records;
}

/* =========================
   PUBMED SEARCH
========================= */

function formatPubMedDate(timestamp) {
  const date = new Date(timestamp);
  return date.getUTCFullYear() + "/" + String(date.getUTCMonth() + 1).padStart(2, "0") + "/" + String(date.getUTCDate()).padStart(2, "0");
}

function parsePubMedDate(value) {
  if (typeof value !== "string" || !/^\d{4}\/\d{2}\/\d{2}$/.test(value)) return null;
  const parts = value.split("/").map(Number);
  const timestamp = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  return formatPubMedDate(timestamp) === value ? timestamp : null;
}

function getPubMedUIDBounds(segment) {
  const hasFrom = segment.uidFrom !== undefined;
  const hasTo = segment.uidTo !== undefined;
  if (hasFrom !== hasTo) throw new Error("PubMed cursor memiliki rentang UID yang tidak lengkap.");
  const uidFrom = hasFrom ? segment.uidFrom : PUBMED_UID_MIN;
  const uidTo = hasTo ? segment.uidTo : PUBMED_UID_MAX;
  if (!Number.isSafeInteger(uidFrom) || !Number.isSafeInteger(uidTo) ||
      uidFrom < PUBMED_UID_MIN || uidTo > PUBMED_UID_MAX || uidFrom > uidTo) {
    throw new Error("Rentang PMID/UID PubMed tidak valid.");
  }
  return { uidFrom, uidTo };
}

function splitPubMedDateRange(segment) {
  const start = parsePubMedDate(segment.from);
  const end = parsePubMedDate(segment.to);
  if (start === null || end === null || start >= end) return null;
  const dayMs = 86400000;
  const totalDays = Math.floor((end - start) / dayMs) + 1;
  if (totalDays < 2) return null;
  const olderDays = Math.floor(totalDays / 2);
  const olderEnd = start + (olderDays - 1) * dayMs;
  const newerStart = olderEnd + dayMs;
  const uidRange = segment.uidFrom === undefined ? {} : { uidFrom: segment.uidFrom, uidTo: segment.uidTo };
  return [
    { from: segment.from, to: formatPubMedDate(olderEnd), ...uidRange, offset: 0, count: null },
    { from: formatPubMedDate(newerStart), to: segment.to, ...uidRange, offset: 0, count: null }
  ];
}

function splitPubMedUIDRange(segment) {
  const { uidFrom, uidTo } = getPubMedUIDBounds(segment);
  if (uidFrom >= uidTo) return null;
  const midpoint = uidFrom + Math.floor((uidTo - uidFrom) / 2);
  if (midpoint < uidFrom || midpoint >= uidTo) return null;
  return [
    { from: segment.from, to: segment.to, uidFrom, uidTo: midpoint, offset: 0, count: null },
    { from: segment.from, to: segment.to, uidFrom: midpoint + 1, uidTo, offset: 0, count: null }
  ];
}
function encodePubMedCursor(state) {
  return btoa(JSON.stringify(state)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodePubMedCursor(token, minTimestamp, maxTimestamp, direction, signature) {
  if (!token) return null;
  if (token.length > 4096) throw new Error("PubMed pagination cursor terlalu panjang.");
  try {
    const base64 = token.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
    const value = JSON.parse(atob(padded));
    if (![1, 2].includes(value?.v) || value?.direction !== direction || value?.signature !== signature || !Array.isArray(value.stack) || value.stack.length > 128) throw new Error("Cursor PubMed tidak cocok dengan kata kunci atau filter pencarian ini.");
    const stack = value.stack.map(segment => {
      if (!segment || typeof segment !== "object") throw new Error("Cursor PubMed berisi segmen yang tidak valid.");
      const from = parsePubMedDate(segment.from);
      const to = parsePubMedDate(segment.to);
      const hasUIDFrom = segment.uidFrom !== undefined;
      const hasUIDTo = segment.uidTo !== undefined;
      const uidValid = hasUIDFrom === hasUIDTo && (!hasUIDFrom || (
        Number.isSafeInteger(segment.uidFrom) && Number.isSafeInteger(segment.uidTo) &&
        segment.uidFrom >= PUBMED_UID_MIN && segment.uidTo <= PUBMED_UID_MAX && segment.uidFrom <= segment.uidTo
      ));
      if (from === null || to === null || from > to || from < minTimestamp || to > maxTimestamp ||
          !Number.isSafeInteger(segment.offset) || segment.offset < 0 || segment.offset > PUBMED_ESEARCH_LIMIT ||
          !(segment.count === null || (Number.isSafeInteger(segment.count) && segment.count >= 0 && segment.count <= Number.MAX_SAFE_INTEGER)) || !uidValid) {
        throw new Error("Cursor PubMed berisi rentang tanggal, PMID/UID, atau offset yang tidak valid.");
      }
      return { ...segment };
    });
    if (!(value.totalCount === null || (Number.isSafeInteger(value.totalCount) && value.totalCount >= 0))) throw new Error("Jumlah total pada cursor PubMed tidak valid.");
    return {
      v: 2, direction, signature, stack, totalCount: value.totalCount,
      partitioned: value.partitioned === true,
      uidPartitioned: value.uidPartitioned === true
    };
  } catch (error) {
    if (String(error?.message || error).startsWith("Cursor PubMed")) {
      error.status = 400;
      throw error;
    }
    const invalidCursor = new Error("Cursor pagination PubMed tidak dapat dibaca.");
    invalidCursor.status = 400;
    throw invalidCursor;
  }
}
function getNcbiApiKey(env) {
  return String(env?.NCBI_API_KEY || "").trim();
}

function getNcbiRetryDelayMs(error, attempt) {
  const retryHeader = String(error?.retryAfter || "").trim();
  const retrySeconds = Number(retryHeader);
  if (retryHeader && Number.isFinite(retrySeconds) && retrySeconds > 0) {
    return Math.min(15000, retrySeconds * 1000);
  }
  if (retryHeader && !Number.isFinite(retrySeconds)) {
    const retryDate = Date.parse(retryHeader);
    if (Number.isFinite(retryDate)) return Math.max(1000, Math.min(15000, retryDate - Date.now()));
  }
  return Math.min(10000, 1500 * Math.pow(2, attempt));
}

async function requestNcbiResponse(url, serviceName, env, deadline) {
  let upstreamURL;
  try {
    upstreamURL = new URL(url);
  } catch {
    const error = new Error("NCBI upstream URL is invalid.");
    error.status = 400;
    throw error;
  }
  const allowedPaths = new Set([
    "/entrez/eutils/esearch.fcgi",
    "/entrez/eutils/esummary.fcgi",
    "/entrez/eutils/efetch.fcgi"
  ]);
  if (
    upstreamURL.protocol !== "https:" ||
    upstreamURL.hostname !== "eutils.ncbi.nlm.nih.gov" ||
    upstreamURL.port ||
    upstreamURL.username ||
    upstreamURL.password ||
    upstreamURL.hash ||
    !allowedPaths.has(upstreamURL.pathname) ||
    upstreamURL.searchParams.get("db") !== "pubmed"
  ) {
    const error = new Error("NCBI upstream URL is not allowed.");
    error.status = 400;
    throw error;
  }
  const remainingMs = deadline - Date.now();
  if (remainingMs <= 0) {
    const error = new Error("PubMed request time budget exhausted before entering the global NCBI queue.");
    error.status = 504;
    throw error;
  }
  if (!env.NCBI_RATE_LIMITER) {
    const error = new Error("Durable Object binding NCBI_RATE_LIMITER is not configured.");
    error.status = 503;
    throw error;
  }
  const id = env.NCBI_RATE_LIMITER.idFromName("researchmate-ncbi-global");
  const stub = env.NCBI_RATE_LIMITER.get(id);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), remainingMs);
  let response;
  try {
    response = await stub.fetch(
      "https://ncbi-rate-limiter.internal/request",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: upstreamURL.toString(),
          budget_ms: Math.min(35000, remainingMs)
        }),
        signal: controller.signal
      }
    );
  } catch (error) {
    const wrapped = new Error(
      error?.name === "AbortError"
        ? "Global NCBI queue exceeded the PubMed request time budget."
        : "Could not reach the global NCBI Durable Object: " + String(error?.message || error)
    );
    wrapped.status = error?.name === "AbortError" ? 504 : 502;
    throw wrapped;
  } finally {
    clearTimeout(timer);
  }
  return response;
}

async function requestNcbiJSON(url, serviceName, env, deadline) {
  const response = await requestNcbiResponse(url, serviceName, env, deadline);
  return readUpstreamJSON(response, serviceName);
}

async function requestNcbiText(url, serviceName, env, deadline) {
  const response = await requestNcbiResponse(url, serviceName, env, deadline);
  const body = await response.text();
  const rateLimited = isNcbiRateLimitBody(body);
  if (!response.ok || rateLimited) {
    const error = new Error(
      serviceName + " HTTP " + (rateLimited ? 429 : response.status) +
      (body ? ": " + body.replace(/\s+/g, " ").trim().slice(0, 250) : "")
    );
    error.status = rateLimited ? 429 : response.status;
    error.retryAfter = response.headers.get("Retry-After") || "";
    throw error;
  }
  if (body.length > 2000000) {
    const error = new Error(serviceName + " returned a response larger than 2 MB.");
    error.status = 502;
    throw error;
  }
  return body;
}

async function requestPubMedESearch(term, segment, retstart, retmax, sortValue, env, deadline) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error("PubMed search exceeded the request time budget.");
  const searchUrl = new URL("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi");
  searchUrl.searchParams.set("db", "pubmed");
  let searchTerm = term;
  if (segment.uidFrom !== undefined || segment.uidTo !== undefined) {
    const { uidFrom, uidTo } = getPubMedUIDBounds(segment);
    searchTerm = "(" + term + ") AND " + uidFrom + ":" + uidTo + "[UID]";
  }
  searchUrl.searchParams.set("term", searchTerm);
  searchUrl.searchParams.set("retmode", "json");
  searchUrl.searchParams.set("retmax", String(retmax));
  searchUrl.searchParams.set("retstart", String(retstart));
  searchUrl.searchParams.set("mindate", segment.from);
  searchUrl.searchParams.set("maxdate", segment.to);
  searchUrl.searchParams.set("datetype", "pdat");
  searchUrl.searchParams.set("tool", "ResearchMateAI");
  searchUrl.searchParams.set("sort", sortValue === "relevance" ? "relevance" : "pub_date");
  const ncbiApiKey = getNcbiApiKey(env);
  if (ncbiApiKey) searchUrl.searchParams.set("api_key", ncbiApiKey);
  if (env.NCBI_EMAIL) searchUrl.searchParams.set("email", env.NCBI_EMAIL);
  const data = await requestNcbiJSON(searchUrl.toString(), "PubMed ESearch", env, deadline);
  const result = data.esearchresult || {};
  const ids = Array.isArray(result.idlist) ? result.idlist : [];
  const count = Number(result.count || 0);
  if (!Number.isSafeInteger(count) || count < 0) throw new Error("PubMed ESearch mengembalikan jumlah rekaman yang tidak valid.");
  return { ids, count };
}

async function pubmedQuerySignature(params, sortValue, fromDate, toDate) {
  const source = [
    params.get("search") || "",
    params.get("exact") === "true" ? "exact" : "mapped",
    params.get("type") || "all-types",
    params.get("open-access") === "true" ? "free-full-text" : "all-access",
    sortValue, fromDate, toDate
  ].join(String.fromCharCode(10));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source)));
  return Array.from(digest).map(byte => byte.toString(16).padStart(2, "0")).join("");
}
async function searchPubMed(params, env) {
  const search = params.get("search");
  const exact = params.get("exact") === "true";
  const normalizedDOI = cleanDOI(search);
  const identifierLookup = isValidDOI(normalizedDOI) || Boolean(extractPubMedIdentifier(search));
  const yearRange = identifierLookup
    ? { fromYear: 1800, toYear: new Date().getUTCFullYear() }
    : validateYearRange(params);
  if (yearRange.error) return jsonResponse(yearRange, 400);
  const { fromYear, toYear } = yearRange;
  const page = getPage(params.get("page"));
  if (page === null) return jsonResponse({ error: "Invalid page parameter", message: "Page must be a non-negative safe integer." }, 400);
  const fromDate = fromYear + "/01/01";
  const toDate = toYear + "/12/31";
  const minTimestamp = parsePubMedDate(fromDate);
  const maxTimestamp = parsePubMedDate(toDate);
  const sortValue = params.get("sort") || "year-desc";
  const direction = sortValue === "year-asc" ? "asc" : "desc";
  const signature = await pubmedQuerySignature(params, sortValue, fromDate, toDate);
  const cursorToken = params.get("cursor") || "";
  const cursor = decodePubMedCursor(cursorToken, minTimestamp, maxTimestamp, direction, signature) || {
    v: 2, direction, signature, stack: [{ from: fromDate, to: toDate, offset: 0, count: null }], totalCount: null, partitioned: false, uidPartitioned: false
  };
  let pubmedSearchTerm = "";
  const pmidIdentifier = extractPubMedIdentifier(search);
  if (isValidDOI(normalizedDOI)) {
    pubmedSearchTerm = '"' + normalizedDOI + '"[AID]';
  } else if (pmidIdentifier) {
    pubmedSearchTerm = pmidIdentifier + "[PMID]";
  } else {
    try {
      pubmedSearchTerm = buildSearchQuery(search, "pubmed", exact);
    } catch (error) {
      return jsonResponse({
        error: "Invalid search query",
        message: String(error?.message || error)
      }, 400);
    }
  }
  const queryParts = [pubmedSearchTerm];
  const type = params.get("type");
  const publicationTypes = {
    "journal-article": '"Journal Article"[pt]',
    review: "Review[pt]",
    preprint: "Preprint[pt]",
    "clinical-trial": '"Clinical Trial"[pt]',
    "book-chapter": "pmcbookchapter"
  };
  if (!identifierLookup) {
    if (publicationTypes[type]) queryParts.push(publicationTypes[type]);
    if (params.get("open-access") === "true") queryParts.push("free full text[sb]");
  }
  const term = queryParts.join(" AND ");
  const deadline = Date.now() + 21000;
  let ids = [];
  let leafCount = 0;
  let steps = 0;
  while (cursor.stack.length && steps < 64) {
    if (Date.now() >= deadline) throw new Error("PubMed membutuhkan waktu terlalu lama saat membagi rentang tanggal/PMID. Persempit kata kunci atau tahun, lalu coba kembali.");
    steps++;
    const segment = cursor.stack.pop();
    let firstPage = null;
    if (segment.count === null) {
      firstPage = await requestPubMedESearch(term, segment, segment.offset, direction === "asc" ? 0 : PAGE_SIZE, sortValue, env, deadline);
      segment.count = firstPage.count;
      if (cursor.totalCount === null) cursor.totalCount = firstPage.count;
    }
    if (segment.count > PUBMED_ESEARCH_LIMIT) {
      const dateHalves = splitPubMedDateRange(segment);
      if (dateHalves) {
        cursor.partitioned = true;
        if (direction === "asc") cursor.stack.push(dateHalves[1], dateHalves[0]);
        else cursor.stack.push(dateHalves[0], dateHalves[1]);
        continue;
      }
      const uidHalves = splitPubMedUIDRange(segment);
      if (uidHalves) {
        cursor.partitioned = true;
        cursor.uidPartitioned = true;
        if (direction === "asc") cursor.stack.push(uidHalves[1], uidHalves[0]);
        else cursor.stack.push(uidHalves[0], uidHalves[1]);
        continue;
      }
      const error = new Error("PubMed masih melaporkan lebih dari 10.000 rekaman pada rentang satu hari dan satu rentang PMID/UID terkecil. Persempit kata kunci atau rentang tahun.");
      error.status = 422;
      throw error;
    }
    if (segment.offset >= segment.count) continue;
    leafCount = segment.count;
    const batchSize = Math.min(PAGE_SIZE, segment.count - segment.offset);
    if (direction === "asc") {
      const startAt = Math.max(0, segment.count - segment.offset - batchSize);
      const data = await requestPubMedESearch(term, segment, startAt, batchSize, sortValue, env, deadline);
      ids = data.ids.reverse();
    } else {
      const data = firstPage || await requestPubMedESearch(term, segment, segment.offset, batchSize, sortValue, env, deadline);
      ids = data.ids;
    }
    if (!ids.length) throw new Error("PubMed melaporkan masih ada hasil, tetapi tidak mengembalikan PMID untuk rentang tanggal ini.");
    segment.offset += ids.length;
    if (segment.offset < segment.count) cursor.stack.push(segment);
    break;
  }
  if (cursor.stack.length && !ids.length && steps >= 64) throw new Error("PubMed memerlukan lebih dari 64 pembagian tanggal/PMID untuk satu permintaan. Persempit rentang tahun atau kata kunci.");
  let results = [];
  let metadataEnrichment = {
    status: "not_requested",
    source: "PubMed EFetch MEDLINE",
    requested_records: 0,
    matched_records: 0,
    enriched_records: 0,
    records_with_abstract: 0,
    records_with_mesh: 0,
    records_with_keywords: 0
  };
  if (ids.length) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("PubMed ESummary exceeded the request time budget.");
    const summaryUrl = new URL("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi");
    summaryUrl.searchParams.set("db", "pubmed");
    summaryUrl.searchParams.set("id", ids.join(","));
    summaryUrl.searchParams.set("retmode", "json");
    summaryUrl.searchParams.set("tool", "ResearchMateAI");
    const ncbiApiKey = getNcbiApiKey(env);
    if (ncbiApiKey) summaryUrl.searchParams.set("api_key", ncbiApiKey);
    if (env.NCBI_EMAIL) summaryUrl.searchParams.set("email", env.NCBI_EMAIL);
    const summaryData = await requestNcbiJSON(summaryUrl.toString(), "PubMed ESummary", env, deadline);
    const summary = summaryData.result || {};
    results = ids.map(id => {
      const article = summary[id];
      if (!article) return null;
      return { ...article, pmid: id, articleids: article.articleids || [], source: "pubmed" };
    }).filter(Boolean);

    if (sortValue === "relevance") {
      metadataEnrichment = {
        ...metadataEnrichment,
        status: "unavailable",
        requested_records: ids.length,
        failure_code: "NOT_ATTEMPTED"
      };
      try {
        const efetchUrl = new URL("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi");
        efetchUrl.searchParams.set("db", "pubmed");
        efetchUrl.searchParams.set("id", ids.join(","));
        efetchUrl.searchParams.set("rettype", "medline");
        efetchUrl.searchParams.set("retmode", "text");
        efetchUrl.searchParams.set("tool", "ResearchMateAI");
        if (ncbiApiKey) efetchUrl.searchParams.set("api_key", ncbiApiKey);
        if (env.NCBI_EMAIL) efetchUrl.searchParams.set("email", env.NCBI_EMAIL);
  
        const medlineText = await requestNcbiText(
          efetchUrl.toString(),
          "PubMed EFetch",
          env,
          deadline
        );
        const medlineRecords = parsePubMedMedlineRecords(medlineText);
        const metadataByPmid = new Map(medlineRecords.map(record => [record.pmid, record]));
        let matchedRecords = 0;
        let recordsWithAbstract = 0;
        let recordsWithMesh = 0;
        let recordsWithKeywords = 0;
        let enrichedRecords = 0;
  
        results = results.map(article => {
          const metadata = metadataByPmid.get(String(article.pmid || article.uid || ""));
          if (!metadata) return article;
          matchedRecords++;
          const hasAbstract = Boolean(metadata.abstractText);
          const hasMesh = metadata.meshHeadings.length > 0;
          const hasKeywords = metadata.keywords.length > 0;
          if (hasAbstract) recordsWithAbstract++;
          if (hasMesh) recordsWithMesh++;
          if (hasKeywords) recordsWithKeywords++;
          if (hasAbstract || hasMesh || hasKeywords) enrichedRecords++;
          return {
            ...article,
            abstractText: metadata.abstractText,
            meshHeadings: metadata.meshHeadings,
            keywords: metadata.keywords
          };
        });
  
        metadataEnrichment = {
          status: enrichedRecords === ids.length ? "complete" : "partial",
          source: "PubMed EFetch MEDLINE",
          requested_records: ids.length,
          matched_records: matchedRecords,
          enriched_records: enrichedRecords,
          records_with_abstract: recordsWithAbstract,
          records_with_mesh: recordsWithMesh,
          records_with_keywords: recordsWithKeywords
        };
      } catch (error) {
        metadataEnrichment = {
          ...metadataEnrichment,
          status: "unavailable",
          failure_code: Number.isInteger(error?.status)
            ? "HTTP_" + error.status
            : "UPSTREAM_ERROR"
        };
      }
    } else {
      metadataEnrichment = {
        ...metadataEnrichment,
        status: "skipped",
        reason: "chronological_sort_does_not_use_relevance_metadata"
      };
    }
  }
  const nextCursor = cursor.stack.length ? encodePubMedCursor(cursor) : "";
  return jsonResponse({ results, meta: {
    count: cursor.totalCount ?? leafCount,
    page,
    page_size: PAGE_SIZE,
    next_cursor: nextCursor,
    has_more: Boolean(nextCursor),
    partitioned: cursor.partitioned,
    uid_partitioned: cursor.uidPartitioned,
    partition_strategy: cursor.uidPartitioned ? "publication-date and PMID/UID ranges" : (cursor.partitioned ? "publication-date ranges" : ""),
    metadata_enrichment: metadataEnrichment
  } });
}
const NCBI_DO_MAX_PENDING = 20;
const NCBI_DO_MAX_RETRIES = 2;
const NCBI_DO_KEYED_INTERVAL_MS = 250;
const NCBI_DO_UNKEYED_INTERVAL_MS = 500;
const NCBI_DO_MAX_UPSTREAM_WAIT_MS = 86400000;

function sleepForNcbiLimiter(ms, signal) {
  if (signal?.aborted) {
    return Promise.reject(new Error("NCBI request was cancelled while queued."));
  }
  if (ms <= 0) return Promise.resolve();

  return new Promise((resolve, reject) => {
    let timer;
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(new Error("NCBI request was cancelled while queued."));
    };
    timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
}

function ncbiLimiterJson(data, status, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    }
  });
}

function isNcbiRateLimitBody(bodyText) {
  let data = null;
  try {
    data = JSON.parse(bodyText);
  } catch {
    return /api rate limit exceeded|rate.?limit exceeded|too many requests/i.test(String(bodyText || "").slice(0, 3000));
  }

  const messages = [
    data?.error,
    data?.ERROR,
    data?.message,
    data?.esearchresult?.error,
    data?.esearchresult?.ERROR
  ].filter(value => typeof value === "string");

  return messages.some(message =>
    /api rate limit exceeded|rate.?limit exceeded|too many requests/i.test(message)
  );
}

function ncbiRetryDelayMs(response, attempt) {
  const value = String(response.headers.get("Retry-After") || "").trim();
  if (value) {
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.max(250, Math.min(NCBI_DO_MAX_UPSTREAM_WAIT_MS, seconds * 1000));
    }
    const date = Date.parse(value);
    if (Number.isFinite(date)) {
      return Math.max(250, Math.min(NCBI_DO_MAX_UPSTREAM_WAIT_MS, date - Date.now()));
    }
  }

  return Math.min(8000, 1000 * (2 ** attempt)) + Math.floor(Math.random() * 250);
}

export class NCBIRateLimiter {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.tail = Promise.resolve();
    this.pending = 0;
  }

  async fetch(request) {
    if (request.method !== "POST") {
      return ncbiLimiterJson({ error: "Method not allowed" }, 405);
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return ncbiLimiterJson({ error: "Invalid JSON request" }, 400);
    }

    let upstreamURL;
    try {
      upstreamURL = new URL(String(payload?.url || ""));
    } catch {
      return ncbiLimiterJson({ error: "Invalid upstream URL" }, 400);
    }

    const allowedPaths = new Set([
      "/entrez/eutils/esearch.fcgi",
      "/entrez/eutils/esummary.fcgi",
      "/entrez/eutils/efetch.fcgi"
    ]);
    if (
      upstreamURL.protocol !== "https:" ||
      upstreamURL.hostname !== "eutils.ncbi.nlm.nih.gov" ||
      upstreamURL.port ||
      upstreamURL.username ||
      upstreamURL.password ||
      upstreamURL.hash ||
      !allowedPaths.has(upstreamURL.pathname) ||
      upstreamURL.searchParams.get("db") !== "pubmed"
    ) {
      return ncbiLimiterJson({ error: "Upstream URL not allowed" }, 400);
    }

    const requestedBudget = Number(payload?.budget_ms);
    const budgetMs = Number.isFinite(requestedBudget)
      ? Math.max(1, Math.min(35000, requestedBudget))
      : 35000;

    if (this.pending >= NCBI_DO_MAX_PENDING) {
      return ncbiLimiterJson(
        {
          error: "NCBI rate-limit queue is busy",
          message: "Antrean PubMed sedang penuh. Tunggu beberapa detik, lalu coba kembali."
        },
        503,
        { "Retry-After": "3" }
      );
    }

    this.pending++;
    const task = this.tail.then(() =>
      this.dispatch(upstreamURL, Date.now() + budgetMs, request.signal)
    );
    this.tail = task.then(() => undefined, () => undefined);

    try {
      return await task;
    } catch (error) {
      const cancelled = request.signal?.aborted ||
        /cancelled while queued/i.test(String(error?.message || ""));
      const status = cancelled ? 408 :
        (error?.status === 504 ? 504 : 502);
      const diagnostic = String(error?.message || error)
        .replace(/([?&]api_key=)[^&\s]*/gi, "$1[redacted]")
        .replace(/([?&]email=)[^&\s]*/gi, "$1[redacted]")
        .slice(0, 350);
      console.error("NCBI_RATE_LIMITER_FAILURE", {
        name: String(error?.name || "Error"),
        message: diagnostic,
        causeName: String(error?.cause?.name || ""),
        causeCode: String(error?.cause?.code || error?.code || "")
      });
      return ncbiLimiterJson(
        {
          error: "NCBI upstream request failed",
          code: cancelled ? "NCBI_REQUEST_CANCELLED" :
            (error?.status === 504 ? "NCBI_UPSTREAM_TIMEOUT" : "NCBI_UPSTREAM_FAILURE"),
          message: cancelled
            ? "Permintaan dibatalkan sebelum dikirim ke NCBI."
            : diagnostic,
          diagnostic: {
            name: String(error?.name || "Error"),
            causeName: String(error?.cause?.name || ""),
            causeCode: String(error?.cause?.code || error?.code || "")
          }
        },
        status
      );
    } finally {
      this.pending = Math.max(0, this.pending - 1);
    }
  }

  async dispatch(upstreamURL, deadline, callerSignal) {
    const hasApiKey = Boolean(String(this.env?.NCBI_API_KEY || "").trim());
    const minimumIntervalMs = hasApiKey
      ? NCBI_DO_KEYED_INTERVAL_MS
      : NCBI_DO_UNKEYED_INTERVAL_MS;

    for (let attempt = 0; attempt <= NCBI_DO_MAX_RETRIES; attempt++) {
      if (callerSignal?.aborted) {
        const error = new Error("NCBI request was cancelled while queued.");
        error.status = 408;
        throw error;
      }

      const storedLastDispatch = Number(
        await this.state.storage.get("ncbiLastDispatchAt")
      ) || 0;
      const storedCooldown = Number(
        await this.state.storage.get("ncbiCooldownUntil")
      ) || 0;
      const now = Date.now();
      const waitUntil = Math.max(
        storedLastDispatch + minimumIntervalMs,
        storedCooldown
      );
      const waitMs = Math.max(0, waitUntil - now);

      if (now + waitMs >= deadline) {
        return ncbiLimiterJson(
          {
            error: "NCBI queue time budget exhausted",
            message: "Antrean global NCBI melewati batas waktu pencarian. Coba kembali beberapa saat lagi."
          },
          504
        );
      }

      await sleepForNcbiLimiter(waitMs, callerSignal);
      if (callerSignal?.aborted) {
        const error = new Error("NCBI request was cancelled while queued.");
        error.status = 408;
        throw error;
      }

      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        return ncbiLimiterJson(
          { error: "NCBI request time budget exhausted" },
          504
        );
      }

      const dispatchTime = Date.now();
      await this.state.storage.put("ncbiLastDispatchAt", dispatchTime);

      const controller = new AbortController();
      const abortFromCaller = () => controller.abort();
      callerSignal?.addEventListener("abort", abortFromCaller, { once: true });
      const timeoutMs = Math.max(1, Math.min(12000, remainingMs));
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      let response;
      let responseText = "";
      try {
        response = await fetch(upstreamURL.toString(), {
          method: "GET",
          redirect: "error",
          headers: { Accept: "application/json, text/plain;q=0.9, application/xml;q=0.8" },
          signal: controller.signal
        });
        // Inspect a clone so the original response body remains available to the Worker.
        responseText = await response.clone().text();
      } catch (error) {
        const timeout = controller.signal.aborted ||
          error?.name === "AbortError" ||
          error?.name === "TimeoutError";
        const wrapped = new Error(
          timeout
            ? "NCBI upstream request timed out."
            : "Could not connect to NCBI E-utilities: " + String(error?.message || error)
        );
        wrapped.status = timeout ? 504 : 502;
        wrapped.cause = error;
        throw wrapped;
      } finally {
        clearTimeout(timer);
        callerSignal?.removeEventListener("abort", abortFromCaller);
      }

      const rateLimited =
        response.status === 429 ||
        isNcbiRateLimitBody(responseText);

      if (!rateLimited) {
        return response;
      }

      // Persist cooldown for every rate-limit response, including the last retry.
      const delayMs = ncbiRetryDelayMs(response, attempt);
      const cooldownUntil = Date.now() + delayMs;

      await this.state.storage.put(
        "ncbiCooldownUntil",
        cooldownUntil
      );

      if (attempt >= NCBI_DO_MAX_RETRIES) {
        const retryAfterHeader =
          String(response.headers.get("Retry-After") || "").trim();

        const retryAfterSeconds = Number(retryAfterHeader);
        const retryAfter =
          retryAfterHeader ||
          String(Math.max(1, Math.ceil(delayMs / 1000)));

        try {
          await response.body?.cancel();
        } catch {
          // Ignore an error while discarding the final upstream body.
        }

        // Normalize HTTP 200 JSON rate-limit bodies to HTTP 429.
        return ncbiLimiterJson(
          {
            error: "NCBI rate limited the request",
            message:
              "NCBI meminta jeda sebelum request berikutnya. Coba kembali setelah jeda.",
            retry_after_seconds:
              Number.isFinite(retryAfterSeconds) &&
              retryAfterSeconds > 0
                ? retryAfterSeconds
                : Math.max(1, Math.ceil(delayMs / 1000))
          },
          429,
          { "Retry-After": retryAfter }
        );
      }

      try {
        await response.body?.cancel();
      } catch {
        // Discard the original body before retrying.
      }

      if (Date.now() + delayMs >= deadline) {
        return ncbiLimiterJson(
          {
            error: "NCBI rate limited the request",
            message:
              "NCBI meminta jeda lebih lama daripada sisa waktu pencarian. Coba kembali setelah jeda."
          },
          429,
          {
            "Retry-After": String(
              Math.max(1, Math.ceil(delayMs / 1000))
            )
          }
        );
      }

      await sleepForNcbiLimiter(delayMs, callerSignal);
    }

    return ncbiLimiterJson(
      { error: "NCBI rate limited the request" },
      429
    );
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");

    if (origin && origin !== ALLOWED_ORIGIN) {
      return jsonResponse({
        error: "Origin not allowed"
      }, 403);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders()
      });
    }

    if (request.method !== "GET") {
      return jsonResponse({
        error: "Method not allowed"
      }, 405);
    }

    const url = new URL(request.url);
    const params = url.searchParams;

    try {
      // Optional Cloudflare rate limiting.
      const rateLimitResponse =
        await checkRateLimit(request, env);

      if (rateLimitResponse) {
        return rateLimitResponse;
      }

      // DOI verification route.
      const doi = params.get("verify-doi");

      if (doi !== null) {
        const normalizedDOI = cleanDOI(doi);

        if (!isValidDOI(normalizedDOI)) {
          return jsonResponse({
            error: "Invalid DOI format",
            status: "INVALID_FORMAT"
          }, 400);
        }

        const cacheUrl = new URL(url);

        cacheUrl.search = "";
        cacheUrl.searchParams.set(
          "verify-doi",
          normalizedDOI
        );

        const cacheRequest = new Request(
          cacheUrl.toString(),
          { method: "GET" }
        );

        return await cachedResponse(
          cacheRequest,
          DOI_CACHE_TTL,
          () => handleCrossref(normalizedDOI)
        );
      }

      // External scholarly link check. Does not require a provider API key.
      const linkToCheck = params.get("check-link");
      if (linkToCheck !== null) return await handleLinkCheck(linkToCheck);

      // Centralized search validation.
      const rawSearch = params.get("search") || "";
      const search = rawSearch.trim();

      if (!search) {
        return jsonResponse({
          error: "Search query is required"
        }, 400);
      }

      if (search.length > MAX_SEARCH_LENGTH) {
        return jsonResponse({
          error: "Search query must be 200 characters or fewer"
        }, 400);
      }

      // Pass the validated search value to downstream functions.
      params.set("search", search);

      const source = params.get("source") || "openalex";

      if (
        source !== "openalex" &&
        source !== "pubmed"
      ) {
        return jsonResponse({
          error: "Unsupported source",
          supported_sources: [
            "openalex",
            "pubmed"
          ]
        }, 400);
      }

      // Validate page centrally.
      const page = getPage(params.get("page"));

      if (page === null) {
        return jsonResponse({
          error: "Invalid page parameter",
          message: "Page must be a non-negative safe integer."
        }, 400);
      }

      // Validate year range centrally.
      const yearRange = validateYearRange(params);

      if (yearRange.error) {
        return jsonResponse(yearRange, 400);
      }

      // Build a canonical cache key from the complete
      // search URL, including filters and pagination.
      const cacheUrl = new URL(url);

      cacheUrl.searchParams.set("search", search);

      const cacheRequest = new Request(
        cacheUrl.toString(),
        { method: "GET" }
      );

      return await cachedResponse(
        cacheRequest,
        SEARCH_CACHE_TTL,
        () => {
          if (source === "openalex") {
            return searchOpenAlex(params, env);
          }

          return searchPubMed(params, env);
        }
      );

    } catch (error) {
      const upstreamStatus =
        Number.isInteger(error?.status) &&
        error.status >= 400 &&
        error.status <= 599
          ? error.status
          : null;

      const status = upstreamStatus || 502;

      return jsonResponse({
        error: "Upstream service unavailable",
        message: String(error?.message || error),
        upstream_status: upstreamStatus
      }, status);
    }
  }
};
