import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CONFIDENCE } from '../src/edge-confidence.js';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';
import { ImpactCache } from '../src/impact-cache.js';

console.log('--- EDGE CONFIDENCE TESTS ---');

const ws = path.resolve('./temp_ws_edge_conf');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws, { recursive: true });

fs.writeFileSync(path.join(ws, 'a.js'), `import { b } from './b.js';\nexport function a() { b(); }\n`);
fs.writeFileSync(path.join(ws, 'b.js'), `export function b() {}\n`);
fs.writeFileSync(path.join(ws, 'c.js'), `import { b } from 'b.js';\nexport function c() { b(); }\n`);

try {
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, ws);
  await indexer.index(true);

  const deps = db.getDependencies();
  const resolved = deps.find((d) => d.from_file === 'a.js' && d.to_file === 'b.js');
  assert.ok(resolved, 'expected a.js -> b.js dependency');
  assert.strictEqual(resolved.confidence, CONFIDENCE.RESOLVED);

  const cDep = deps.find((d) => d.from_file === 'c.js');
  if (cDep) {
    assert.ok(cDep.confidence >= CONFIDENCE.HEURISTIC && cDep.confidence <= CONFIDENCE.SAME_FILE);
  }

  const impact = db.getChangeImpact('b.js', 5);
  assert.ok(impact.impactedFiles.every((f) => f.confidence !== undefined));

  const filtered = db.getChangeImpact('b.js', 5, { minConfidence: 0.95 });
  assert.strictEqual(filtered.impactedFiles.length, 0);

  const cache = new ImpactCache(db);
  for (let i = 0; i < 20; i++) cache.getChangeImpact('b.js', 3);
  for (let i = 0; i < 80; i++) cache.getChangeImpact('b.js', 3);
  const stats = cache.getLatencyStats();
  assert.ok(stats.p95_ms < 80, `cached P95 should be <80ms, got ${stats.p95_ms}`);

  db.close();
  console.log('✅ edge_confidence.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
