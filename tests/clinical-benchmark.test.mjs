import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { buildSearchQuery, parseResearchQuery } from "../research-query-engine.mjs";

const benchmark = JSON.parse(
  readFileSync(new URL("../validation/clinical-query-benchmark-v1.json", import.meta.url), "utf8")
);
const SOURCES = ["openalex", "pubmed", "europepmc", "doaj"];

test("clinical validation benchmark contains 20 unique, fully specified cases", () => {
  assert.equal(benchmark.cases.length, 20);
  const ids = benchmark.cases.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);

  for (const item of benchmark.cases) {
    assert.ok(item.id, "case ID is required");
    assert.ok(item.topic, `${item.id}: topic is required`);
    assert.ok(item.broad_query, `${item.id}: broad query is required`);
    assert.ok(item.focused_query, `${item.id}: focused query is required`);
    assert.ok(Array.isArray(item.expected_concepts), `${item.id}: expected concepts are required`);
    assert.ok(item.watch_for, `${item.id}: reviewer warning is required`);
  }
});

for (const item of benchmark.cases) {
  test(`${item.id}: broad and focused queries parse and build for all sources`, () => {
    for (const [variant, query] of [
      ["broad", item.broad_query],
      ["focused", item.focused_query]
    ]) {
      assert.doesNotThrow(
        () => parseResearchQuery(query),
        `${item.id} ${variant} query should parse`
      );
      for (const source of SOURCES) {
        const generated = buildSearchQuery(query, source);
        assert.equal(typeof generated, "string");
        assert.ok(generated.trim(), `${item.id} ${variant} query produced no ${source} query`);
      }
    }

    if (item.phrase_probe) {
      for (const source of SOURCES) {
        const generated = buildSearchQuery(item.phrase_probe, source, true);
        assert.equal(typeof generated, "string");
        assert.ok(generated.trim(), `${item.id} phrase probe produced no ${source} query`);
      }
    }
  });
}
