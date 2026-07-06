import assert from 'node:assert';
import { CodeDatabase } from '../src/db.js';
import { ImpactCache } from '../src/impact-cache.js';
import * as fs from 'node:fs';
import * as path from 'node:path';

const tempDb = path.resolve('./temp_impact_batch.db');
const ws = path.resolve('./temp_ws_batch');

if (fs.existsSync(tempDb)) fs.unlinkSync(tempDb);
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws);

const files = ['hub.js', 'a.js', 'b.js', 'c.js', 'd.js'];
for (const f of files) {
  fs.writeFileSync(path.join(ws, f), `export const ${f.replace('.js', '')} = 1;\n`);
}

try {
  const db = new CodeDatabase(tempDb);
  for (const f of files) {
    db.saveFile(f, `h-${f}`, 'service', null, 1, Date.now());
  }
  db.saveDependency('a.js', 'hub.js', 'hub');
  db.saveDependency('b.js', 'hub.js', 'hub');
  db.saveDependency('c.js', 'hub.js', 'hub');
  db.saveDependency('d.js', 'hub.js', 'hub');

  const impact = db.getChangeImpact('hub.js', 2);
  assert.strictEqual(impact.impactedFiles.length, 4);

  const cache = new ImpactCache(db);
  const samples = [];
  for (let i = 0; i < 20; i++) {
    const r = cache.getChangeImpact('hub.js', 5);
    samples.push(r._cache.latency_ms);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1];
  assert.ok(p95 < 80, `expected P95 cached impact <80ms, got ${p95}`);

  console.log('✅ impact_batch.test.js passed');
} finally {
  if (fs.existsSync(tempDb)) fs.unlinkSync(tempDb);
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
