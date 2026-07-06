/**
 * On-demand process / dependency flow trace (BFS — not precomputed).
 */

function resolveEntryFiles(db, entry) {
  const fileCheck = db.db.prepare('SELECT path FROM files WHERE path = ?').all(entry);
  if (fileCheck.length > 0) return fileCheck.map((r) => r.path);

  const symbolCheck = db.db.prepare('SELECT DISTINCT file_path FROM symbols WHERE name = ?').all(entry);
  return symbolCheck.map((r) => r.file_path);
}

export function traceFlow(db, entry, options = {}) {
  const maxDepth = options.maxDepth ?? 10;
  const direction = options.direction ?? 'both';
  const minConfidence = options.minConfidence ?? 0;

  const startFiles = resolveEntryFiles(db, entry);
  if (startFiles.length === 0) {
    return { entry, direction, flows: [], error: 'entry not found' };
  }

  const flows = [];

  if (direction === 'downstream' || direction === 'both') {
    flows.push(...bfsDependencies(db, startFiles, maxDepth, minConfidence, 'downstream'));
  }
  if (direction === 'upstream' || direction === 'both') {
    flows.push(...bfsDependencies(db, startFiles, maxDepth, minConfidence, 'upstream'));
  }

  return {
    entry,
    start_files: startFiles,
    direction,
    flow_count: flows.length,
    flows
  };
}

function bfsDependencies(db, startFiles, maxDepth, minConfidence, direction) {
  const visited = new Set(startFiles);
  const queue = startFiles.map((f) => ({ file: f, depth: 0, path: [] }));
  const flows = [];

  const downstreamStmt = db.db.prepare(`
    SELECT to_file, symbol, COALESCE(confidence, 0.7) as confidence
    FROM dependencies WHERE from_file = ? AND COALESCE(confidence, 0.7) >= ?
  `);
  const upstreamStmt = db.db.prepare(`
    SELECT from_file, symbol, COALESCE(confidence, 0.7) as confidence
    FROM dependencies WHERE to_file = ? AND COALESCE(confidence, 0.7) >= ?
  `);

  while (queue.length > 0) {
    const { file, depth, path } = queue.shift();
    if (depth >= maxDepth) continue;

    const edges = direction === 'downstream'
      ? downstreamStmt.all(file, minConfidence).map((e) => ({
          from: file,
          to: e.to_file,
          symbol: e.symbol,
          confidence: e.confidence
        }))
      : upstreamStmt.all(file, minConfidence).map((e) => ({
          from: e.from_file,
          to: file,
          symbol: e.symbol,
          confidence: e.confidence
        }));

    for (const edge of edges) {
      const nextFile = direction === 'downstream' ? edge.to : edge.from;
      const step = { ...edge, depth: depth + 1 };
      const newPath = [...path, step];
      flows.push({
        direction,
        depth: depth + 1,
        path: newPath,
        end_file: nextFile
      });

      if (!visited.has(nextFile)) {
        visited.add(nextFile);
        queue.push({ file: nextFile, depth: depth + 1, path: newPath });
      }
    }
  }

  return flows;
}
