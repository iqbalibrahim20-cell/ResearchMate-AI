import { parseExpandedResearchQuery } from "./research-query-engine.mjs";
import { extractArticleSearchMetadata } from "./article-metadata.mjs";

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "not", "dan", "atau", "bukan",
  "in", "on", "of", "for", "to", "by", "from", "with", "via",
  "dengan", "di", "ke", "dari", "pada", "terhadap", "untuk",
  "dalam", "oleh", "antara", "serta", "during", "among", "between",
  "versus", "vs", "at", "as", "into", "through"
]);

const SHORT_CLINICAL_MARKER_PATTERNS = [
  /\b(?:vitamin|type|hiv|il|cd|stage|grade|class)\s+[a-z0-9]\b/g,
  /\b[btnk]\s+(?:cell|cells|lymphocyte|lymphocytes)\b/g
];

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

function shortClinicalMarkerPhrases(normalizedTerm) {
  const markers = [];
  for (const pattern of SHORT_CLINICAL_MARKER_PATTERNS) {
    pattern.lastIndex = 0;
    markers.push(...[...normalizedTerm.matchAll(pattern)].map(match => match[0]));
  }
  return [...new Set(markers)];
}

function phraseWeight(phrase, fields) {
  const paddedPhrase = " " + phrase + " ";
  if ((" " + fields.title + " ").includes(paddedPhrase)) return 1;
  if ((" " + fields.keywords + " ").includes(paddedPhrase)) return 0.9;
  if ((" " + fields.abstract + " ").includes(paddedPhrase)) return 0.72;
  return 0;
}

function collectFieldText(article) {
  const title = normalizeText([
    article?.title,
    article?.display_name,
    ...(Array.isArray(article?.titleVariants) ? article.titleVariants : []),
    ...(Array.isArray(article?.title_variants) ? article.title_variants : [])
  ].filter(Boolean).join(" | "));
  const metadata = extractArticleSearchMetadata(article);
  const abstract = normalizeText(metadata.abstract);
  const keywords = normalizeText(metadata.keywords.join(" "));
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
  const markerPhrases = shortClinicalMarkerPhrases(normalized);
  if (!tokens.length && !markerPhrases.length) return 0;

  const tokenScore = tokens.reduce((total, token) =>
    total + tokenWeight(token, fields), 0);
  const markerScore = markerPhrases.reduce((total, phrase) =>
    total + phraseWeight(phrase, fields), 0);
  const denominator = tokens.length + markerPhrases.length;
  const coverage = denominator
    ? (tokenScore + markerScore) / denominator
    : 0;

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

function flattenBooleanNodes(node, operator, output = []) {
  if (node?.type === operator) {
    flattenBooleanNodes(node.left, operator, output);
    flattenBooleanNodes(node.right, operator, output);
  } else if (node) {
    output.push(node);
  }
  return output;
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

  if (node.type === "and") {
    // Flatten nested ANDs so a left- or right-associated query does not give
    // later terms extra weight. This is a ranking aid, not a hard filter.
    const scores = flattenBooleanNodes(node, "and")
      .map(child => scoreNode(child, fields));
    return scores.length
      ? scores.reduce((total, value) => total + value, 0) / scores.length
      : 0;
  }

  if (node.type === "or") {
    const scores = flattenBooleanNodes(node, "or")
      .map(child => scoreNode(child, fields));
    if (!scores.length) return 0;
    const high = Math.max(...scores);
    const otherAverage = scores.length > 1
      ? (scores.reduce((total, value) => total + value, 0) - high) / (scores.length - 1)
      : 0;
    return Math.min(1, high + otherAverage * 0.12);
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
