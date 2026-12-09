import test from "node:test";
import assert from "node:assert/strict";

import { buildSearchCoverageStatus } from "../search-coverage.mjs";

test("a provider failure marks merged results as incomplete", () => {
  const status = buildSearchCoverageStatus({
    sources: ["openalex", "europepmc"],
    articleCount: 20,
    sourceStates: {
      openalex: { loaded: true, hasMore: false },
      europepmc: {
        loaded: true,
        hasMore: true,
        error: "Europe PMC melewati batas waktu permintaan."
      }
    }
  });

  assert.match(status, /Europe PMC \(timeout\)/);
  assert.match(status, /hasil dan urutan gabungan belum lengkap/i);
  assert.match(status, /tidak boleh dianggap exhaustif/i);
  assert.doesNotMatch(status, /Semua halaman .* telah ditelusuri/i);
});

test("a source-reported timeout warns even when the request returned records", () => {
  const status = buildSearchCoverageStatus({
    sources: ["openalex", "europepmc"],
    articleCount: 12,
    sourceStates: {
      openalex: { loaded: true, hasMore: false },
      europepmc: {
        loaded: true,
        hasMore: false,
        timedOut: true
      }
    }
  });

  assert.match(status, /Europe PMC melaporkan timeout/i);
  assert.match(status, /urutan gabungan dapat bersifat parsial/i);
  assert.match(status, /jangan anggap hasil ini exhaustif/i);
});

test("a bounded candidate window is disclosed after requests finish", () => {
  const status = buildSearchCoverageStatus({
    sources: ["openalex", "doaj"],
    articleCount: 20,
    sourceStates: {
      openalex: { loaded: true, hasMore: false },
      doaj: {
        loaded: true,
        hasMore: false,
        limitReached: true,
        limitNote: "DOAJ: pengurutan tahun memakai 100 kandidat awal."
      }
    }
  });

  assert.match(status, /pembatasan kandidat atau pagination/i);
  assert.match(status, /DOAJ/);
  assert.match(status, /tidak dapat dianggap exhaustif/i);
});

test("pending sources keep the result status provisional", () => {
  const status = buildSearchCoverageStatus({
    sources: ["openalex", "pubmed", "europepmc"],
    articleCount: 10,
    sourceStates: {
      openalex: { loaded: true, hasMore: true },
      pubmed: { loaded: true, hasMore: true },
      europepmc: { loaded: false, loading: true, hasMore: true }
    }
  });

  assert.match(status, /artikel sementara/i);
  assert.match(status, /masih menunggu: Europe PMC/i);
});

test("normal pagination completion does not claim exhaustive literature coverage", () => {
  const status = buildSearchCoverageStatus({
    sources: ["openalex", "pubmed"],
    articleCount: 40,
    displayPage: 2,
    sourceStates: {
      openalex: { loaded: true, hasMore: false },
      pubmed: { loaded: true, hasMore: false }
    }
  });

  assert.match(status, /Semua halaman yang dilaporkan tersedia/i);
  assert.match(status, /tidak menjamin seluruh literatur yang relevan telah terindeks/i);
  assert.doesNotMatch(status, /pencarian lengkap|seluruh literatur ditemukan/i);
});
