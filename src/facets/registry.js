const facets = new Map();

export function registerFacet(name, extractor) {
  facets.set(name, extractor);
}

export function getFacets() {
  return Array.from(facets.entries());
}

export function runFacetHooks(parseResult, relativePath, ctx = {}) {
  const results = {};
  for (const [name, extractor] of facets) {
    try {
      const facetData = extractor(parseResult, relativePath, ctx);
      if (facetData && Object.keys(facetData).length > 0) {
        results[name] = facetData;
      }
    } catch (err) {
      if (ctx.onError) ctx.onError(name, err);
    }
  }
  return results;
}
