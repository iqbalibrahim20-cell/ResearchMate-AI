/**
 * Re-sort every selected provider's pending year-sort buffer.
 *
 * A cross-provider identity merge can enrich an existing article with a
 * publication year after that article has already been queued in another
 * provider's buffer. Re-sorting all buffers keeps the k-way merge comparator
 * consistent with the article's updated metadata.
 */
export function resortProviderMergeBuffers(sourceStates, sources, compareArticles) {
  if (
    !sourceStates ||
    !Array.isArray(sources) ||
    typeof compareArticles !== "function"
  ) {
    return 0;
  }

  let sortedCount = 0;
  for (const source of sources) {
    const buffer = sourceStates[source]?.mergeBuffer;
    if (!Array.isArray(buffer)) continue;
    buffer.sort(compareArticles);
    sortedCount += 1;
  }

  return sortedCount;
}
