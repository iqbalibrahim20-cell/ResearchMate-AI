import { buildSearchQuery } from "./research-query-engine.mjs";

/**
 * Build the DOAJ article query used by both the browser application and
 * the known-item retrieval benchmark.
 *
 * DOAJ applies the publication-year range before its bounded result window.
 * Callers must still validate returned metadata locally as a defensive check.
 */
export function buildDOAJArticleQuery(
  rawQuery,
  {
    yearFrom,
    yearTo,
    currentYear = new Date().getUTCFullYear(),
    minYear = 2010,
    exact = false
  } = {}
) {
  const from = Number(yearFrom || minYear);
  const to = Number(yearTo || currentYear);

  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    !Number.isInteger(minYear) ||
    !Number.isInteger(currentYear) ||
    from < minYear ||
    to > currentYear ||
    from > to
  ) {
    throw new Error("Rentang tahun untuk pencarian DOAJ tidak valid.");
  }

  const articleQuery = buildSearchQuery(rawQuery, "doaj", Boolean(exact));
  return "(" + articleQuery + ") AND bibjson.year:[" + from + " TO " + to + "]";
}
