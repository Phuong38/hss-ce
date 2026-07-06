/**
 * Export change-impact results as a read-only pseudo-Cypher plan (T-FK-03).
 */

function escapeCypherString(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * @param {import('./db.js').CodeDatabase['getChangeImpact'] extends (...args: any) => infer R ? R : never} impact
 * @param {{ target: string, maxDepth?: number }} options
 */
export function exportImpactAsCypherPlan(impact, options = {}) {
  const target = impact.target ?? options.target ?? 'unknown';
  const maxDepth = options.maxDepth ?? 5;
  const lines = [
    '// HSS-CE impact plan (read-only pseudo-Cypher — not executable)',
    `// target: ${target}`,
    `// maxDepth: ${maxDepth}`,
    '',
    `MATCH (origin:File {path: '${escapeCypherString(target)}'})`,
    '// upstream importers (blast radius)',
  ];

  const startFiles = impact.startFiles ?? [];
  for (const sf of startFiles) {
    lines.push(`// start: '${escapeCypherString(sf)}'`);
  }

  const byDepth = new Map();
  for (const row of impact.impactedFiles ?? []) {
    const d = row.depth ?? 1;
    if (!byDepth.has(d)) byDepth.set(d, []);
    byDepth.get(d).push(row);
  }

  for (const depth of [...byDepth.keys()].sort((a, b) => a - b)) {
    lines.push('');
    lines.push(`// hop ${depth}`);
    for (const row of byDepth.get(depth)) {
      const conf = row.confidence ?? 0.7;
      const sym = row.importedSymbol ? `, symbol: '${escapeCypherString(row.importedSymbol)}'` : '';
      lines.push(
        `MATCH (src:File)-[:IMPORTS {confidence: ${conf}${sym}}]->(dst:File {path: '${escapeCypherString(row.filePath)}'})`
      );
    }
  }

  if ((impact.impactedFiles ?? []).length === 0) {
    lines.push('// no upstream importers within depth');
  }

  lines.push('');
  lines.push(`RETURN count(DISTINCT impacted) AS blast_radius_files; // ${(impact.impactedFiles ?? []).length} files`);

  return {
    target,
    maxDepth,
    blast_radius_count: (impact.impactedFiles ?? []).length,
    cypher_plan: lines.join('\n'),
  };
}
