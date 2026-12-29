import test from "node:test";
import assert from "node:assert/strict";

import {
  createArticleRelevanceScorer,
  scoreArticleRelevance
} from "../article-relevance.mjs";

test("title coverage ranks above abstract-only and keyword-only coverage", () => {
  const query = "gestational diabetes nutrition therapy";
  const title = scoreArticleRelevance({
    title: "Gestational diabetes nutrition therapy"
  }, query);
  const abstract = scoreArticleRelevance({
    title: "A clinical review",
    abstract: "Gestational diabetes and nutrition therapy are discussed."
  }, query);
  const keywords = scoreArticleRelevance({
    title: "A clinical review",
    keywords: ["gestational diabetes", "nutrition therapy"]
  }, query);

  assert.equal(title, 1);
  assert.ok(keywords > abstract);
  assert.ok(abstract > 0);
});

test("controlled clinical synonyms match the same concept across query and record wording", () => {
  const scorer = createArticleRelevanceScorer("GDM nutrition therapy");
  const synonymousRecord = scorer({
    title: "Medical nutritional therapy for gestational diabetes mellitus"
  });
  const unrelatedRecord = scorer({
    title: "Nutritional therapy for type 2 diabetes mellitus"
  });

  assert.ok(synonymousRecord > unrelatedRecord);
  assert.ok(synonymousRecord > 0);
});

test("multi-term coverage rewards records matching more of the query", () => {
  const scorer = createArticleRelevanceScorer("pregnancy iron deficiency anemia supplementation");
  const complete = scorer({
    title: "Iron deficiency anemia and iron supplementation during pregnancy"
  });
  const partial = scorer({
    title: "Iron supplementation during pregnancy"
  });
  const weak = scorer({
    title: "Pregnancy outcomes after delivery"
  });

  assert.ok(complete > partial);
  assert.ok(partial > weak);
  assert.ok(weak > 0);
});

test("AND scoring gives equal weight to every term regardless of query association", () => {
  const alphaBeta = scoreArticleRelevance(
    { title: "alpha beta" },
    "alpha AND beta AND gamma"
  );
  const betaGamma = scoreArticleRelevance(
    { title: "beta gamma" },
    "alpha AND beta AND gamma"
  );

  assert.equal(alphaBeta, betaGamma);
});

test("Boolean OR scores the better alternative and AND considers both branches", () => {
  const orScorer = createArticleRelevanceScorer(
    "pregnancy AND (calcium OR supplementation)"
  );
  const calcium = orScorer({ title: "Calcium intake during pregnancy" });
  const supplementation = orScorer({ title: "Supplementation strategies during pregnancy" });
  const unrelated = orScorer({ title: "Calcium intake among older adults" });

  assert.ok(calcium > 0);
  assert.ok(supplementation > 0);
  assert.ok(calcium > unrelated);
});

test("NOT exclusions reduce the relevance contribution of excluded records", () => {
  const scorer = createArticleRelevanceScorer(
    "malnutrition NOT pediatric"
  );
  const adult = scorer({ title: "Adult malnutrition in hospital inpatients" });
  const pediatric = scorer({ title: "Pediatric malnutrition in hospital inpatients" });

  assert.ok(adult > pediatric);
});

test("keyword objects and abstract text are accepted without throwing", () => {
  const score = scoreArticleRelevance({
    title: "Clinical nutrition review",
    keywords: [
      { keyword: "protein delivery" },
      { name: "critical illness" }
    ],
    abstract: "This review discusses protein delivery in critical illness."
  }, "critical illness protein delivery");

  assert.ok(score > 0);
});

test("OpenAlex inverted abstracts and keyword display names contribute to relevance", () => {
  const scorer = createArticleRelevanceScorer("GDM nutrition therapy");
  const score = scorer({
    title: "A study with a non-descriptive title",
    abstract_inverted_index: {
      "Gestational": [0],
      "diabetes": [1],
      "medical": [2],
      "nutrition": [3],
      "therapy": [4]
    },
    keywords: [
      { display_name: "Gestational diabetes" },
      { display_name: "Nutrition therapy" }
    ]
  });

  assert.ok(score > 0.7);
});

test("missing searchable metadata and invalid queries safely return zero", () => {
  assert.equal(scoreArticleRelevance({}, "hypertension pregnancy"), 0);
  assert.equal(scoreArticleRelevance({ title: "Hypertension in pregnancy" }, ""), 0);
  assert.equal(scoreArticleRelevance(
    { title: "Hypertension in pregnancy" },
    "hypertension AND (pregnancy"
  ), 0);
});

test("short clinical subtype markers distinguish vitamin A, type 1, and HIV-1 from neighboring forms", () => {
  const type1Query = "type 1 diabetes";
  const type1 = scoreArticleRelevance(
    { title: "Type 1 diabetes mellitus" },
    type1Query
  );
  const type2 = scoreArticleRelevance(
    { title: "Type 2 diabetes mellitus" },
    type1Query
  );

  const hiv1Query = "HIV-1 infection";
  const hiv1 = scoreArticleRelevance(
    { title: "HIV-1 infection and treatment" },
    hiv1Query
  );
  const hiv2 = scoreArticleRelevance(
    { title: "HIV-2 infection and treatment" },
    hiv1Query
  );

  const vitaminAQuery = "vitamin A deficiency";
  const vitaminA = scoreArticleRelevance(
    { title: "Vitamin A deficiency in adults" },
    vitaminAQuery
  );
  const vitaminD = scoreArticleRelevance(
    { title: "Vitamin D deficiency in adults" },
    vitaminAQuery
  );

  const tCellQuery = "T-cell lymphoma";
  const tCell = scoreArticleRelevance(
    { title: "T-cell lymphoma treatment outcomes" },
    tCellQuery
  );
  const bCell = scoreArticleRelevance(
    { title: "B-cell lymphoma treatment outcomes" },
    tCellQuery
  );

  const il6Query = "IL-6 signaling";
  const il6 = scoreArticleRelevance(
    { title: "IL-6 signaling pathways" },
    il6Query
  );
  const il10 = scoreArticleRelevance(
    { title: "IL-10 signaling pathways" },
    il6Query
  );

  assert.equal(type1, 1);
  assert.ok(type1 > type2);
  assert.equal(hiv1, 1);
  assert.ok(hiv1 > hiv2);
  assert.equal(vitaminA, 1);
  assert.ok(vitaminA > vitaminD);
  assert.equal(tCell, 1);
  assert.ok(tCell > bCell);
  assert.equal(il6, 1);
  assert.ok(il6 > il10);
});
