import assert from 'node:assert';
import { ImpactCache } from '../src/impact-cache.js';
import { CodeDatabase } from '../src/db.js';
import * as fs from 'node:fs';
import * as path from 'node:path';

const tempDb = path.resolve('./temp_impact_cache.db');
const ws = path.resolve('./temp_ws_impact');

if (fs.existsSync(tempDb)) fs.unlinkSync(tempDb);
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws);
fs.writeFileSync(path.join(ws, 'a.js'), `export function a() {}\nimport './b.js';`);
fs.writeFileSync(path.join(ws, 'b.js'), `export function b() {}\n`);

try {
  const db = new CodeDatabase(tempDb);
  db.saveFile('a.js', 'h1', 'service', null, 1, Date.now());
  db.saveFile('b.js', 'h2', 'service', null, 1, Date.now());
  db.saveSymbol('b.js', 'b', 'function', 'b()', 1, 1);
  db.saveDependency('a.js', 'b.js', 'b');

  const cache = new ImpactCache(db, { maxEntries: 10, ttlMs: 60000 });
  const r1 = cache.getChangeImpact('b.js', 3);
  assert.strictEqual(cache.size(), 1);
  assert.strictEqual(r1._cache.hit, false);
  const r2 = cache.getChangeImpact('b.js', 3);
  assert.strictEqual(r2._cache.hit, true);
  assert.strictEqual(r1.impactedFiles.length, r2.impactedFiles.length);
  cache.invalidate();
  assert.strictEqual(cache.size(), 0);
  console.log('✅ impact_cache.test.js passed');
} finally {
  if (fs.existsSync(tempDb)) fs.unlinkSync(tempDb);
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
