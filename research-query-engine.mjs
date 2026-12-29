/* ResearchMate shared query engine.
 * Used by the browser UI, Cloudflare Worker, and Node tests.
 * Boolean semantics: NOT is a binary exclusion operator; AND binds tighter
 * than OR. Parentheses may be nested. Unsupported syntax throws explicitly.
 */
const STOP_WORDS = new Set([
  "yang", "yg", "the", "a", "an", "and", "or", "not", "dan", "atau", "bukan",
  "in", "on", "of", "for", "to", "by", "from", "with", "dengan", "di", "ke",
  "dari", "pada", "terhadap", "untuk", "dalam", "oleh", "antara", "serta",
  "during", "among", "between", "related", "association", "associated",
  "relationship", "correlation", "regarding", "about", "involving", "that",
  "which", "who", "is", "are", "was", "were"
]);

const CONCEPTS = [
  {
    id: "gestational_diabetes",
    label: "diabetes gestasional",
    aliases: ["gestational diabetes mellitus", "gestational diabetes", "diabetes gestasional", "diabetes kehamilan", "gdm"],
    terms: ["gestational diabetes", "gestational diabetes mellitus", "diabetes gestasional", "diabetes kehamilan", "GDM"],
    mesh: "Diabetes, Gestational"
  },
  {
    id: "type_2_diabetes",
    label: "diabetes tipe 2",
    aliases: ["type 2 diabetes mellitus", "type 2 diabetes", "diabetes mellitus type 2", "diabetes tipe 2", "t2dm"],
    terms: ["type 2 diabetes", "type 2 diabetes mellitus", "diabetes mellitus type 2", "diabetes tipe 2", "T2DM"],
    mesh: "Diabetes Mellitus, Type 2"
  },
  {
    id: "type_1_diabetes",
    label: "diabetes tipe 1",
    aliases: ["type 1 diabetes mellitus", "type 1 diabetes", "diabetes mellitus type 1", "diabetes tipe 1", "t1dm"],
    terms: ["type 1 diabetes", "type 1 diabetes mellitus", "diabetes mellitus type 1", "diabetes tipe 1", "T1DM"],
    mesh: "Diabetes Mellitus, Type 1"
  },
  {
    id: "pregnancy_induced_hypertension",
    label: "hipertensi yang diinduksi kehamilan",
    aliases: ["pregnancy induced hypertension", "gestational hypertension", "hipertensi gestasional", "hipertensi akibat kehamilan"],
    terms: ["pregnancy-induced hypertension", "pregnancy induced hypertension", "gestational hypertension", "hipertensi gestasional", "hipertensi akibat kehamilan"],
    mesh: "Hypertension, Pregnancy-Induced"
  },
  {
    id: "preeclampsia",
    label: "preeklamsia",
    aliases: ["pre eclampsia", "pre-eclampsia", "preeclampsia", "preeklampsia", "preeklamsia"],
    terms: ["preeclampsia", "pre-eclampsia", "pre eclampsia", "preeklampsia", "preeklamsia"],
    mesh: "Pre-Eclampsia"
  },
  {
    id: "hypertension",
    label: "hipertensi",
    aliases: ["high blood pressure", "tekanan darah tinggi", "hypertension", "hypertensive", "hipertensi", "htn"],
    terms: ["hypertension", "hypertensive", "hipertensi", "HTN", "high blood pressure", "tekanan darah tinggi"],
    mesh: "Hypertension"
  },
  {
    id: "diabetes",
    label: "diabetes mellitus umum",
    aliases: ["diabetes mellitus", "diabetes melitus", "kencing manis", "diabetes", "diabetic"],
    terms: ["diabetes mellitus", "diabetes melitus", "diabetes", "diabetic", "kencing manis"],
    mesh: "Diabetes Mellitus"
  },
  {
    id: "pregnancy",
    label: "kehamilan",
    aliases: ["pregnancy", "pregnant", "gestation"],
    terms: ["pregnancy", "pregnant", "gestation"],
    mesh: "Pregnancy"
  },
  {
    id: "iron_deficiency_anemia",
    label: "anemia defisiensi besi",
    aliases: ["iron deficiency anemia", "iron-deficiency anemia", "iron deficiency anaemia", "iron-deficiency anaemia"],
    terms: ["iron deficiency anemia", "iron-deficiency anemia", "iron deficiency anaemia", "iron-deficiency anaemia", "iron deficient anemia", "iron deficient anaemia"],
    mesh: "Anemia, Iron-Deficiency"
  },
  {
    id: "iron_deficiency",
    label: "defisiensi besi",
    aliases: ["iron deficiencies", "iron deficiency", "iron-deficient"],
    terms: ["iron deficiency", "iron deficiencies", "iron deficient", "iron-deficient"],
    mesh: "Iron Deficiencies"
  },
  {
    id: "calcium_dietary",
    label: "kalsium diet dan suplementasi",
    aliases: ["calcium supplementation", "calcium supplements", "calcium supplement", "dietary calcium"],
    terms: ["calcium supplementation", "calcium supplement", "calcium supplements", "dietary calcium"],
    mesh: "Calcium, Dietary"
  },
  {
    id: "nutrition_therapy",
    label: "terapi nutrisi",
    aliases: ["medical nutrition therapy", "medical nutritional therapy", "nutrition therapy"],
    terms: ["nutrition therapy", "medical nutrition therapy", "medical nutritional therapy"],
    mesh: "Nutrition Therapy"
  },
  {
    id: "malnutrition",
    label: "malnutrisi",
    aliases: ["malnutrition", "undernutrition", "undernourishment"],
    terms: ["malnutrition", "undernutrition", "undernourishment", "malnourishment"],
    mesh: "Malnutrition"
  },
  {
    id: "inpatients",
    label: "pasien rawat inap",
    aliases: ["inpatients", "inpatient", "hospitalized patients", "hospitalized patient", "hospital inpatients"],
    terms: ["inpatients", "inpatient", "hospitalized patients", "hospitalized patient", "hospital inpatients"],
    mesh: "Inpatients"
  },
  {
    id: "critical_illness",
    label: "penyakit kritis",
    aliases: ["critical illness", "critically ill"],
    terms: ["critical illness", "critically ill"],
    mesh: "Critical Illness"
  },
  {
    id: "critical_care",
    label: "perawatan kritis",
    aliases: ["critical care", "intensive care"],
    terms: ["critical care", "intensive care"],
    mesh: "Critical Care"
  },
  {
    id: "intensive_care_units",
    label: "unit perawatan intensif",
    aliases: ["intensive care units", "intensive care unit", "icu"],
    terms: ["intensive care units", "intensive care unit", "ICU"],
    mesh: "Intensive Care Units"
  },
  {
    id: "dietary_proteins",
    label: "protein diet",
    aliases: ["dietary proteins", "dietary protein", "protein intake"],
    terms: ["dietary proteins", "dietary protein", "protein intake"],
    mesh: "Dietary Proteins"
  },
  {
    id: "nutritional_support",
    label: "dukungan nutrisi",
    aliases: ["nutritional support", "nutrition support"],
    terms: ["nutritional support", "nutrition support", "artificial feeding"],
    mesh: "Nutritional Support"
  },
  {
    id: "enteral_nutrition",
    label: "nutrisi enteral",
    aliases: ["enteral nutrition", "enteral feeding", "tube feeding"],
    terms: ["enteral nutrition", "enteral feeding", "tube feeding"],
    mesh: "Enteral Nutrition"
  }
];

const CONCEPT_BY_ID = new Map(CONCEPTS.map(concept => [concept.id, concept]));

export class QuerySyntaxError extends Error {
  constructor(message) {
    super(message);
    this.name = "QuerySyntaxError";
  }
}

function normalizeSearchText(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[-–—]/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function transformOutsideQuotes(value, transform) {
  return String(value || "")
    .split(/("(?:\\.|[^"\\])*")/g)
    .map((part, index) => index % 2 === 1 ? part : transform(part))
    .join("");
}

function prepareBooleanInput(rawQuery) {
  return transformOutsideQuotes(String(rawQuery || "").normalize("NFKC"), part => {
    let text = part.toLowerCase()
      .replace(/[,;]+/g, " AND ")
      .replace(/\s*&\s*/g, " AND ")
      .replace(/\s+\/\s+/g, " OR ")
      .replace(/\s*\+\s*/g, " AND ");

    text = text
      .replace(/^(?:relationship|association|correlation)\s+between\s+/i, "")
      .replace(/^(?:relationship|association|correlation)\s+of\s+/i, "")
      .replace(/^(?:relationship|association|correlation)\s+/i, "")
      .replace(/^(?:hubungan|korelasi|asosiasi)\s+antara\s+/i, "")
      .replace(/^(?:hubungan|korelasi|asosiasi)\s+/i, "")
      .replace(/^(?:effect|impact|influence)\s+of\s+/i, "")
      .replace(/^(?:pengaruh|dampak|efek)\s+/i, "")
      .replace(/\b(?:in relation to|related to|associated with|correlated with|linked to|associated to|related with)\b/gi, " AND ")
      .replace(/\b(?:berkaitan dengan|berhubungan dengan|terkait dengan|berasosiasi dengan|berkorelasi dengan)\b/gi, " AND ")
      .replace(/\b(?:terkait|berkaitan|berhubungan)\b/gi, " AND ")
      .replace(/\b(?:dengan|with)\b/gi, " AND ");

    return text;
  }).replace(/\s+/g, " ").trim();
}

function tokenize(query) {
  const quoteCount = (String(query).match(/"/g) || []).length;
  if (quoteCount % 2 !== 0) {
    throw new QuerySyntaxError("Tanda kutip tidak berpasangan. Tutup frasa dengan tanda kutip ganda.");
  }

  const rawTokens = [];
  const pattern = /"((?:\\.|[^"\\])*)"|([()])|([^\s()]+)/g;
  let match;
  while ((match = pattern.exec(query)) !== null) {
    if (match[1] !== undefined) {
      rawTokens.push({ kind: "term", value: match[1].replace(/\\"/g, '"'), exact: true });
      continue;
    }
    if (match[2] === "(") {
      rawTokens.push({ kind: "open" });
      continue;
    }
    if (match[2] === ")") {
      rawTokens.push({ kind: "close" });
      continue;
    }

    const word = String(match[3] || "");
    const upper = word.toUpperCase();
    const operators = {
      AND: "AND", DAN: "AND",
      OR: "OR", ATAU: "OR",
      NOT: "NOT", BUKAN: "NOT"
    };
    if (operators[upper]) rawTokens.push({ kind: "operator", value: operators[upper] });
    else rawTokens.push({ kind: "word", value: word });
  }

  const tokens = [];
  let phrase = [];
  const flushPhrase = () => {
    if (phrase.length) {
      tokens.push({ kind: "term", value: phrase.join(" "), exact: false });
      phrase = [];
    }
  };

  for (const token of rawTokens) {
    if (token.kind === "word") {
      phrase.push(token.value);
    } else {
      flushPhrase();
      tokens.push(token);
    }
  }
  flushPhrase();
  return tokens;
}

export function parseResearchQuery(rawQuery, options = {}) {
  const original = String(rawQuery || "").trim();
  if (!original) throw new QuerySyntaxError("Masukkan istilah pencarian terlebih dahulu.");

  if (options.exact === true) {
    return { type: "term", value: original, exact: true, original: true };
  }

  const prepared = prepareBooleanInput(original);
  const tokens = tokenize(prepared);
  if (!tokens.length) throw new QuerySyntaxError("Query tidak berisi istilah pencarian.");

  let cursor = 0;
  const peek = () => tokens[cursor] || null;
  const consume = () => tokens[cursor++] || null;

  function parsePrimary() {
    const token = consume();
    if (!token) throw new QuerySyntaxError("Query berakhir sebelum ekspresi selesai.");
    if (token.kind === "term") return { type: "term", value: token.value, exact: token.exact };
    if (token.kind === "open") {
      if (peek()?.kind === "close") throw new QuerySyntaxError("Tanda kurung kosong tidak diperbolehkan.");
      const expression = parseOr();
      if (peek()?.kind !== "close") {
        throw new QuerySyntaxError("Tanda kurung buka tidak memiliki pasangan penutup.");
      }
      consume();
      return expression;
    }
    if (token.kind === "close") {
      throw new QuerySyntaxError("Ada tanda kurung tutup tanpa pasangan.");
    }
    if (token.kind === "operator" && token.value === "NOT") {
      throw new QuerySyntaxError("NOT harus mengikuti istilah positif, misalnya: hypertension NOT diabetes.");
    }
    throw new QuerySyntaxError("Operator Boolean tidak memiliki istilah di sebelah kiri atau kanan.");
  }

  function parseNot() {
    let left = parsePrimary();
    while (peek()?.kind === "operator" && peek().value === "NOT") {
      consume();
      const right = parsePrimary();
      left = { type: "not", left, right };
    }
    return left;
  }

  function parseAnd() {
    let left = parseNot();
    while (peek()?.kind === "operator" && peek().value === "AND") {
      consume();
      if (peek()?.kind === "operator" && peek().value === "NOT") {
        // "A AND NOT B" is accepted as the conventional shorthand "A NOT B".
        consume();
        const right = parsePrimary();
        left = { type: "not", left, right };
        continue;
      }
      const right = parseNot();
      left = { type: "and", left, right };
    }
    return left;
  }

  function parseOr() {
    let left = parseAnd();
    while (peek()?.kind === "operator" && peek().value === "OR") {
      consume();
      const right = parseAnd();
      left = { type: "or", left, right };
    }
    return left;
  }

  const ast = parseOr();
  if (cursor < tokens.length) {
    const token = peek();
    if (token?.kind === "close") throw new QuerySyntaxError("Ada tanda kurung tutup tanpa pasangan.");
    if (token?.kind === "term") {
      throw new QuerySyntaxError("Ditemukan dua istilah berdampingan tanpa operator. Gunakan AND, OR, atau NOT secara eksplisit.");
    }
    throw new QuerySyntaxError("Struktur Boolean tidak valid. Periksa posisi AND, OR, NOT, dan tanda kurung.");
  }

  return ast;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^{}()|[\]\\]/g, "\\$&");
}

function expandTermNode(node) {
  if (node.exact) return node;
  const original = normalizeSearchText(node.value);
  if (!original) return node;

  let remaining = " " + original + " ";
  const matches = [];
  const aliases = CONCEPTS.flatMap(concept =>
    concept.aliases.map(alias => ({
      concept,
      alias: normalizeSearchText(alias)
    }))
  ).sort((a, b) => b.alias.length - a.alias.length);

  for (const item of aliases) {
    if (!item.alias) continue;
    const pattern = new RegExp("(^|\\s)" + escapeRegex(item.alias) + "(?=\\s|$)");
    if (pattern.test(remaining)) {
      matches.push(item.concept);
      remaining = remaining.replace(pattern, "$1 ");
    }
  }

  const concepts = [...new Map(matches.map(concept => [concept.id, concept])).values()];
  if (!concepts.length) return node;

  const normalizedTokens = remaining.trim().split(/\s+/).filter(Boolean);
  const hasVitaminAQualifier = /\bvitamin\s+a\b/.test(original);
  const residual = normalizedTokens.filter((token, index) =>
    token &&
    (
      !STOP_WORDS.has(token) ||
      (token === "a" && hasVitaminAQualifier)
    ) &&
    // Keep numeric and single-letter clinical qualifiers, e.g. stage 2,
    // vitamin A, T cells, and B cells.
    (token.length > 1 || /^\d+$/.test(token) || /^[a-z]$/.test(token))
  );
  const children = concepts.map(concept => ({
    type: "concept",
    conceptId: concept.id,
    label: concept.label,
    aliases: concept.aliases,
    terms: concept.terms
  }));
  for (const token of [...new Set(residual)]) {
    children.push({ type: "term", value: token, exact: false, generated: true });
  }

  return children.reduce((left, right) =>
    left ? { type: "and", left, right } : right, null
  );
}

function quote(value) {
  return '"' + String(value || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
}

function splitWords(value) {
  const words = normalizeSearchText(value).split(/\s+/).filter(Boolean);
  const protectedPrepositionPhrases = new Set(["vitro", "vivo", "utero", "situ", "silico"]);
  const isVitaminA = words.some((word, index) => word === "vitamin" && words[index + 1] === "a");
  return words.filter((word, index) =>
    !STOP_WORDS.has(word) ||
    (word === "in" && protectedPrepositionPhrases.has(words[index + 1])) ||
    (word === "a" && isVitaminA && words[index - 1] === "vitamin")
  );
}

function serializeConcept(node, source) {
  const concept = CONCEPT_BY_ID.get(node.conceptId);
  if (!concept) throw new QuerySyntaxError("Pemetaan konsep tidak dikenal: " + node.conceptId);

  if (source === "openalex") {
    return "(" + concept.terms.map(quote).join(" OR ") + ")";
  }
  if (source === "pubmed") {
    const terms = concept.terms.map(term => quote(term) + "[Title/Abstract]");
    const mesh = concept.mesh ? [quote(concept.mesh) + "[MeSH Terms]"] : [];
    return "(" + [...mesh, ...terms].join(" OR ") + ")";
  }
  if (source === "europepmc") {
    return "(" + concept.terms.flatMap(term => [
      "TITLE:" + quote(term),
      "ABSTRACT:" + quote(term)
    ]).join(" OR ") + ")";
  }
  if (source === "doaj") {
    return "(" + concept.terms.flatMap(term => [
      "bibjson.title:" + quote(term),
      "bibjson.keywords:" + quote(term)
    ]).join(" OR ") + ")";
  }
  throw new QuerySyntaxError("Sumber pencarian tidak dikenal: " + source);
}

function serializeTerm(node, source) {
  const value = String(node.value || "").trim();
  if (!value) throw new QuerySyntaxError("Ada istilah pencarian yang kosong.");
  const words = splitWords(value);
  if (!node.exact && !words.length) {
    throw new QuerySyntaxError("Istilah pencarian hanya berisi kata penghubung umum. Tambahkan istilah ilmiah yang bermakna atau gunakan mode frasa persis.");
  }

  if (source === "openalex") {
    if (node.exact) return quote(value);
    return words.join(" AND ");
  }
  if (source === "pubmed") {
    if (node.exact) return quote(value) + "[Title/Abstract]";
    return words.map(word => word + "[Title/Abstract]").join(" AND ");
  }
  if (source === "europepmc") {
    if (node.exact) {
      return "(TITLE:" + quote(value) + " OR ABSTRACT:" + quote(value) + ")";
    }
    return words.map(word =>
      "(TITLE:" + quote(word) + " OR ABSTRACT:" + quote(word) + ")"
    ).join(" AND ");
  }
  if (source === "doaj") {
    if (node.exact) {
      return "(bibjson.title:" + quote(value) + " OR bibjson.keywords:" + quote(value) + ")";
    }
    return words.map(word =>
      "(bibjson.title:" + quote(word) + " OR bibjson.keywords:" + quote(word) + ")"
    ).join(" AND ");
  }
  throw new QuerySyntaxError("Sumber pencarian tidak dikenal: " + source);
}

function serializeExpanded(node, source) {
  if (!node) throw new QuerySyntaxError("Struktur query kosong.");
  if (node.type === "term") {
    const expanded = expandTermNode(node);
    if (expanded !== node) return serializeExpanded(expanded, source);
    return serializeTerm(node, source);
  }
  if (node.type === "concept") return serializeConcept(node, source);
  if (node.type === "and" || node.type === "or" || node.type === "not") {
    const left = serializeExpanded(node.left, source);
    const right = serializeExpanded(node.right, source);

    // Multiple synonyms in an explicit OR expression may resolve to the
    // same controlled concept. Collapse only an identical OR branch.
    if (node.type === "or" && left === right) return left;

    const operator = node.type === "and" ? "AND" : node.type === "or" ? "OR" : "NOT";
    return "(" + left + " " + operator + " " + right + ")";
  }
  throw new QuerySyntaxError("Node query tidak dikenal: " + node.type);
}

function expandResearchQueryAst(node) {
  if (!node) return node;
  if (node.type === "term") return expandTermNode(node);
  if (node.type === "and" || node.type === "or" || node.type === "not") {
    return {
      ...node,
      left: expandResearchQueryAst(node.left),
      right: expandResearchQueryAst(node.right)
    };
  }
  return node;
}

export function parseExpandedResearchQuery(rawQuery, options = {}) {
  const ast = parseResearchQuery(rawQuery, options);
  return options.exact === true ? ast : expandResearchQueryAst(ast);
}

export function buildSearchQuery(rawQuery, source, exact = false) {
  const ast = parseResearchQuery(rawQuery, { exact });
  return serializeExpanded(ast, source);
}

export function buildSearchQueryPreviews(rawQuery, sources, exact = false) {
  return (sources || []).map(source => ({
    source,
    query: buildSearchQuery(rawQuery, source, exact)
  }));
}

export function describeResearchQuery(rawQuery, exact = false) {
  const ast = parseResearchQuery(rawQuery, { exact });
  function describe(node) {
    if (node.type === "term") return node.exact ? '"' + node.value + '"' : node.value;
    if (node.type === "not") return "(" + describe(node.left) + " NOT " + describe(node.right) + ")";
    const op = node.type === "and" ? " AND " : " OR ";
    return "(" + describe(node.left) + op + describe(node.right) + ")";
  }
  return describe(ast);
}

function normalizeDOIValue(value) {
  const normalized = String(value || "")
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .replace(/[.,;]+$/, "")
    .toLowerCase();

  if (
    normalized.length > 500 ||
    !/^10\.\d{4,9}\/\S+$/i.test(normalized) ||
    /[\u0000-\u001F\u007F]/.test(normalized)
  ) {
    return "";
  }

  return normalized;
}

function normalizePMIDValue(value) {
  let text = String(value || "").trim();
  const match = text.match(/^https?:\/\/(?:www\.)?pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)(?:\/|$)/i);
  if (match) text = match[1];
  text = text.replace(/^PMID\s*:\s*/i, "").replace(/\/+$/, "");
  if (!/^\d{1,10}$/.test(text)) return "";
  const result = text.replace(/^0+(?=\d)/, "");
  return result && result !== "0" ? result : "";
}

export function extractPubMedIdentifier(value) {
  const text = String(value || "").trim();
  const explicit = text.match(/^PMID\s*:\s*(\d{1,10})$/i);
  const digits = explicit?.[1] ||
    (/^\d{6,10}$/.test(text) ? text : "");
  return normalizePMIDValue(digits);
}
function normalizePMCIDValue(value) {
  let text = String(value || "").trim();
  const match = text.match(/^https?:\/\/(?:www\.)?(?:ncbi\.nlm\.nih\.gov\/pmc\/articles|pmc\.ncbi\.nlm\.nih\.gov\/articles)\/(?:PMC)?(\d+)(?:\.\d+)?(?:\/|$)/i);
  if (match) text = match[1];
  text = text.replace(/^PMCID\s*:\s*/i, "").replace(/\/+$/, "").replace(/^PMC/i, "");
  const parsed = text.match(/^(\d+)(?:\.\d+)?$/);
  return parsed ? parsed[1].replace(/^0+(?=\d)/, "") : "";
}

function valuesFromRecord(record, field, normalize) {
  const values = new Set();
  const direct = normalize(record?.[field]);
  if (direct) values.add(direct);

  const provenance = record?.identityProvenance?.[field];
  if (Array.isArray(provenance)) {
    for (const item of provenance) {
      const value = normalize(item?.value);
      if (value) values.add(value);
    }
  }

  const raw = record?.rawIdentityCandidates?.[field];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const value = normalize(item);
      if (value) values.add(value);
    }
  }
  return values;
}

function normalizeOpenAlexValue(value) {
  const text = String(value || "").trim();
  const match = text.match(/^https:\/\/openalex\.org\/(W\d+)\/?$/i) ||
    text.match(/^(W\d+)$/i);
  return match ? match[1].toUpperCase() : "";
}

const ID_NORMALIZERS = {
  doi: normalizeDOIValue,
  pmid: normalizePMIDValue,
  pmcid: normalizePMCIDValue,
  openAlexId: normalizeOpenAlexValue
};

export function findConflictingStrongIdentifierFields(leftRecord, rightRecord) {
  const fields = Object.keys(ID_NORMALIZERS);
  return fields.filter(field => {
    const left = valuesFromRecord(leftRecord, field, ID_NORMALIZERS[field]);
    const right = valuesFromRecord(rightRecord, field, ID_NORMALIZERS[field]);

    if (!left.size || !right.size) return false;
    return [...left].some(value =>
      [...right].some(other => other !== value)
    );
  });
}

export function validateEuropePmcIdentity(article, candidate) {
  const fields = Object.keys(ID_NORMALIZERS);
  const sourceValues = {};
  const candidateValues = {};
  let sourceHasStrongId = false;
  let candidateHasStrongId = false;
  const matchedBy = [];

  for (const field of fields) {
    sourceValues[field] = valuesFromRecord(article, field, ID_NORMALIZERS[field]);
    candidateValues[field] = valuesFromRecord(candidate, field, ID_NORMALIZERS[field]);
    if (sourceValues[field].size > 1) {
      return { ok: false, reason: "source_identifier_conflict", matchedBy: [] };
    }
    if (candidateValues[field].size > 1) {
      return { ok: false, reason: "candidate_identifier_conflict", matchedBy: [] };
    }
    sourceHasStrongId ||= sourceValues[field].size > 0;
    candidateHasStrongId ||= candidateValues[field].size > 0;
  }

  if (sourceHasStrongId) {
    for (const field of fields) {
      const sourceSet = sourceValues[field];
      const candidateSet = candidateValues[field];
      if (sourceSet.size && candidateSet.size) {
        const sourceValue = [...sourceSet][0];
        const candidateValue = [...candidateSet][0];
        if (sourceValue !== candidateValue) {
          return { ok: false, reason: field + "_mismatch", matchedBy: [] };
        }
        matchedBy.push(field);
      }
    }

    if (matchedBy.length) return { ok: true, reason: "strong_identifier_match", matchedBy };
    return { ok: false, reason: "no_shared_strong_identifier", matchedBy: [] };
  }

  if (candidateHasStrongId) {
    return { ok: false, reason: "candidate_has_unmatched_identifier", matchedBy: [] };
  }

  const normalizeTitle = value => normalizeSearchText(value);
  const sourceTitle = normalizeTitle(article?.title);
  const candidateTitle = normalizeTitle(candidate?.title);
  const sourceYear = String(article?.year || "").match(/\b(?:18|19|20)\d{2}\b/)?.[0] || "";
  const candidateYear = String(candidate?.pubYear || candidate?.year || "").match(/\b(?:18|19|20)\d{2}\b/)?.[0] || "";

  if (!sourceTitle || sourceTitle.length < 12 || sourceTitle !== candidateTitle) {
    return { ok: false, reason: "title_mismatch", matchedBy: [] };
  }
  if (!sourceYear || !candidateYear || sourceYear !== candidateYear) {
    return { ok: false, reason: "year_missing_or_mismatch", matchedBy: [] };
  }

  return { ok: true, reason: "strict_title_year_match", matchedBy: ["title", "year"] };
}

const EUROPE_PMC_SOURCES = new Set([
  "MED", "PMC", "PAT", "AGR", "CBA", "HIR", "CTX", "ETH", "CIT", "PPR", "NBK"
]);

export function buildEuropePmcRecordUrl(record) {
  const source = String(record?.source || "").trim().toUpperCase();
  const id = String(record?.id || "").trim();

  if (
    EUROPE_PMC_SOURCES.has(source) &&
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(id) &&
    id !== "." &&
    id !== ".."
  ) {
    return "https://europepmc.org/article/" + source + "/" + encodeURIComponent(id);
  }

  const pmid = normalizePMIDValue(record?.pmid);
  if (pmid) {
    return "https://europepmc.org/article/MED/" + encodeURIComponent(pmid);
  }

  const pmcid = normalizePMCIDValue(record?.pmcid);
  if (pmcid) {
    return "https://europepmc.org/article/PMC/" + encodeURIComponent(pmcid);
  }

  return "";
}

export function buildEuropePmcIdentityLookup(article) {
  const pmid = valuesFromRecord(article, "pmid", normalizePMIDValue);
  const doi = valuesFromRecord(article, "doi", normalizeDOIValue);
  const pmcid = valuesFromRecord(article, "pmcid", normalizePMCIDValue);

  if (pmid.size === 1) return "EXT_ID:" + [...pmid][0] + " AND SRC:MED";
  if (doi.size === 1) return "DOI:" + quote([...doi][0]);
  if (pmcid.size === 1) return "PMCID:PMC" + [...pmcid][0];

  const title = String(article?.title || "").replace(/"/g, " ").trim();
  return title ? "TITLE:" + quote(title) : "";
}

export const RESEARCH_QUERY_SOURCES = Object.freeze([
  "openalex", "pubmed", "europepmc", "doaj"
]);
