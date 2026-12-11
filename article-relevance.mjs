import { parseExpandedResearchQuery } from "./research-query-engine.mjs";

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "not", "dan", "atau", "bukan",
  "in", "on", "of", "for", "to", "by", "from", "with", "via",
  "dengan", "di", "ke", "dari", "pada", "terhadap", "untuk",
  "dalam", "oleh", "antara", "serta", "during", "among", "between",
  "versus", "vs", "at", "as", "into", "through"
]);

function normalizeText(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‐‑‒–—]/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    // Normalize a frequent clinical spelling variant consistently on both
    // query and record text (pre-eclampsia / preeclampsia).
    .replace(/\bpre\s+eclampsia\b/g, "preeclampsia")
    .replace(/\s+/g, " ")
    .trim();
}

function tokensFor(value) {
  return [...new Set(
    normalizeText(value)
      .split(/\s+/)
      .filter(token => token && !STOP_WORDS.has(token) && token.length > 1)
  )];
}

function flattenText(value, output = []) {
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value).trim();
    if (text) output.push(text);
    return output;
  }
  if (Array.isArray(value)) {
    for (const item of value) flattenText(item, output);
    return output;
  }
  if (value && typeof value === "object") {
    for (const key of ["keyword", "name", "value", "term", "descriptor", "text"]) {
      if (value[key] !== undefined) flattenText(value[key], output);
    }
  }
  return output;
}

function collectFieldText(article) {
  const title = normalizeText([
    article?.title,
    article?.display_name,
    ...(Array.isArray(article?.titleVariants) ? article.titleVariants : []),
    ...(Array.isArray(article?.title_variants) ? article.title_variants : [])
  ].filter(Boolean).join(" | "));
  const abstract = normalizeText(
    typeof article?.abstract === "string"
      ? article.abstract
      : typeof article?.abstractText === "string"
        ? article.abstractText
        : article?.abstract?.text || ""
  );
  const keywords = normalizeText(
    flattenText([
      article?.keywords,
      article?.keywordList,
      article?.meshHeadingList,
      article?.meshHeadings
    ]).join(" ")
  );
  return { title, abstract, keywords };
}

function tokenWeight(token, fields) {
  const padded = " " + token + " ";
  if ((" " + fields.title + " ").includes(padded)) return 1;
  if ((" " + fields.keywords + " ").includes(padded)) return 0.9;
  if ((" " + fields.abstract + " ").includes(padded)) return 0.72;
  return 0;
}

function scoreTerm(node, fields) {
  const normalized = normalizeText(node?.value || "");
  if (!normalized) return 0;
  const tokens = tokensFor(normalized);
  if (!tokens.length) return 0;

  const coverage = tokens.reduce((total, token) =>
    total + tokenWeight(token, fields), 0) / tokens.length;

  let phraseBonus = 0;
  if (normalized.includes(" ")) {
    const title = " " + fields.title + " ";
    const keywords = " " + fields.keywords + " ";
    const abstract = " " + fields.abstract + " ";
    const phrase = " " + normalized + " ";
    if (title.includes(phrase)) phraseBonus = 0.14;
    else if (keywords.includes(phrase)) phraseBonus = 0.1;
    else if (abstract.includes(phrase)) phraseBonus = 0.07;
  }

  return Math.min(1, coverage + phraseBonus);
}

function scoreNode(node, fields) {
  if (!node) return 0;
  if (node.type === "term") return scoreTerm(node, fields);
  if (node.type === "concept") {
    const variants = [...new Set([
      ...(Array.isArray(node.aliases) ? node.aliases : []),
      ...(Array.isArray(node.terms) ? node.terms : [])
    ])];
    return Math.max(0, ...variants.map(value =>
      scoreTerm({ value }, fields)
    ));
  }

  if (node.type === "not") {
    const included = scoreNode(node.left, fields);
    const excluded = scoreNode(node.right, fields);
    return excluded >= 0.5 ? included * 0.15 : included;
  }

  const left = scoreNode(node.left, fields);
  const right = scoreNode(node.right, fields);

  if (node.type === "and") {
    // Keep both sides of an explicit AND important without turning a ranking
    // score into a hard relevance filter that could hide useful records.
    return (left + right) / 2;
  }

  if (node.type === "or") {
    const high = Math.max(left, right);
    const low = Math.min(left, right);
    return Math.min(1, high + low * 0.12);
  }

  return 0;
}

/**
 * Create a deterministic lexical relevance scorer for a search query.
 *
 * This is a ranking aid, not a clinical relevance classifier. It uses title,
 * keyword and abstract text when supplied by a provider. It never removes a
 * record and does not infer study design, population, outcomes or risk of bias.
 */
export function createArticleRelevanceScorer(rawQuery, { exact = false } = {}) {
  let ast;
  try {
    ast = parseExpandedResearchQuery(rawQuery, { exact });
  } catch {
    ast = null;
  }

  return article => {
    if (!ast) return 0;
    const fields = collectFieldText(article);
    if (!fields.title && !fields.abstract && !fields.keywords) return 0;
    return Number(scoreNode(ast, fields).toFixed(6));
  };
}

export function scoreArticleRelevance(article, rawQuery, options = {}) {
  return createArticleRelevanceScorer(rawQuery, options)(article);
}
