import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  extractArticleSearchMetadata,
  reconstructOpenAlexAbstract
} from "../article-metadata.mjs";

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
