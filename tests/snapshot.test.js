import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';
import { createSnapshot, diffSnapshots } from '../src/snapshot.js';

const ws = path.resolve('./temp_ws_snapshot');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');

if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws);
fs.writeFileSync(path.join(ws, 'x.js'), 'export function x() {}');
fs.writeFileSync(path.join(ws, 'y.js'), 'export function y() {}');

try {
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, ws);
  await indexer.index(true);

  db.close();
  createSnapshot(dbPath, ws, 'pre-test', 'pre-cp3');
  fs.writeFileSync(path.join(ws, 'z.js'), 'export function z() {}');
  const db2 = new CodeDatabase(dbPath);
  const indexer2 = new CodeIndexer(db2, ws);
  await indexer2.index(false);
  db2.close();

  createSnapshot(dbPath, ws, 'post-test', 'post-cp3');
  const diff = diffSnapshots(ws, 'pre-test', 'post-test');
  assert.ok(diff.files.added.includes('z.js'));
  console.log('✅ snapshot.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
