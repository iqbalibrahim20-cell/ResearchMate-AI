import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const worker = await readFile(new URL("../worker.js", import.meta.url), "utf8");

test("the application build metadata and visible footer version stay in sync", () => {
  const metaVersion = html.match(/<meta name="researchmate-build" content="([^"]+)">/)?.[1];
  const footerVersion = html.match(/Versi ([0-9]{4}\.[0-9]{2}\.[0-9]{2}-r[0-9]+)/)?.[1];

  assert.ok(metaVersion, "researchmate-build metadata must exist");
  assert.ok(footerVersion, "visible footer version must exist");
  assert.equal(metaVersion, footerVersion);
  assert.equal(metaVersion, "2026.12.11-r18");
});

test("relevance sorting uses query-aware lexical matching without claiming clinical classification", () => {
  assert.ok(html.includes("article-relevance.mjs"));
  assert.match(html, /kecocokan istilah pada judul, kata kunci, dan abstrak/i);
  assert.match(html, /bukan memutuskan relevansi klinis/i);
});

test("the relevance scorer uses shared OpenAlex and Europe PMC metadata fields", () => {
  assert.ok(html.includes("article-metadata.mjs"));
  assert.match(html, /resultType:"core"/);
  assert.match(worker, /abstract_inverted_index[^"]*keywords/);
});

test("the search form explains comma and semicolon Boolean semantics", () => {
  assert.match(html, /id="querySyntaxHelp"/);
  assert.match(html, /koma \(,\) dan titik koma \(;\) di luar tanda kutip berarti AND/i);
  assert.match(html, /Gunakan OR untuk mencari salah satu alternatif/i);
});

test("the live query preview repeats the punctuation rule", () => {
  assert.match(html, /Koma \(,\) dan titik koma \(;\) di luar tanda kutip juga berarti AND/i);
  assert.match(html, /Koma di dalam frasa bertanda kutip tetap literal/i);
});

test("source limitations remain visible beside the rendered results", () => {
  assert.match(html, /limitNotes\.forEach\(note => section\.appendChild/);
  assert.match(html, /hingga 100 kandidat awal per kata kunci/);
  assert.match(html, /buildSearchCoverageStatus\(\s*\{/);
});
