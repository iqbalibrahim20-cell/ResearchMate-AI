const MAX_ABSTRACT_POSITION = 20000;
const MAX_ABSTRACT_TOKENS = 15000;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Reconstruct OpenAlex's position-indexed abstract into readable text.
 * Invalid or unreasonable positions are ignored to bound CPU and memory use.
 */
export function reconstructOpenAlexAbstract(invertedIndex) {
  if (!isPlainObject(invertedIndex)) return "";

  const wordsByPosition = new Map();
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!word || !Array.isArray(positions)) continue;
    for (const position of positions) {
      if (
        !Number.isSafeInteger(position) ||
        position < 0 ||
        position > MAX_ABSTRACT_POSITION
      ) {
        continue;
      }
      if (wordsByPosition.size >= MAX_ABSTRACT_TOKENS) break;
      // A valid OpenAlex index has one token per position. Preserve the first
      // value if malformed metadata supplies more than one token at a position.
      if (!wordsByPosition.has(position)) {
        wordsByPosition.set(position, word);
      }
    }
    if (wordsByPosition.size >= MAX_ABSTRACT_TOKENS) break;
  }

  return [...wordsByPosition.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([, word]) => word)
    .join(" ");
}

function collectKeywordStrings(value, output) {
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value).trim();
    if (text) output.push(text);
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) collectKeywordStrings(item, output);
    return;
  }

  if (!isPlainObject(value)) return;

  // OpenAlex keyword objects use display_name; DOAJ, Europe PMC and PubMed
  // use several other shapes for keyword and MeSH descriptors.
  const textKeys = [
    "keyword",
    "name",
    "value",
    "term",
    "descriptor",
    "descriptorName",
    "qualifierName",
    "display_name",
    "text"
  ];
  const nestedKeys = [
    "meshHeading",
    "meshHeadingList",
    "qualifierNameList",
    "keywordList",
    "descriptorNameList"
  ];

  for (const key of textKeys) {
    if (value[key] !== undefined) collectKeywordStrings(value[key], output);
  }
  for (const key of nestedKeys) {
    if (value[key] !== undefined) collectKeywordStrings(value[key], output);
  }
}

export function extractArticleSearchMetadata(article) {
  const abstract =
    typeof article?.abstractText === "string"
      ? article.abstractText
      : typeof article?.abstract === "string"
        ? article.abstract
        : article?.abstract?.text ||
          reconstructOpenAlexAbstract(article?.abstract_inverted_index);

  const keywordValues = [];
  collectKeywordStrings(article?.keywords, keywordValues);
  collectKeywordStrings(article?.keywordList, keywordValues);
  collectKeywordStrings(article?.keywordlist, keywordValues);
  collectKeywordStrings(article?.meshHeadingList, keywordValues);
  collectKeywordStrings(article?.meshheadinglist, keywordValues);
  collectKeywordStrings(article?.meshHeadings, keywordValues);

  const seen = new Set();
  const keywords = keywordValues.filter(value => {
    const key = value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return { abstract: String(abstract || ""), keywords };
}


/**
 * Choose the publication date used for visible-year filtering and sorting.
 * PubMed's ESummary pubdate can describe a later print issue even when the
 * article was first published electronically years earlier. Prefer epubdate
 * for PubMed so the displayed year agrees with ESearch's publication-date
 * filter; retain the existing precedence for other providers.
 */
export function selectPreferredPublicationDate(article, source) {
  const fields = source === "pubmed"
    ? ["epubdate", "year", "publication_year", "pubYear", "pubdate", "publication_date"]
    : ["year", "publication_year", "pubYear", "pubdate", "publication_date"];

  for (const field of fields) {
    const value = article?.[field];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }

  return "";
}
