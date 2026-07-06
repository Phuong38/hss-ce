import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';
import { queryFeatureContext } from '../src/query-feature-context.js';

console.log('--- CROSS-REF / FEATURE CONTEXT TESTS ---');

const fixtureDir = path.resolve('./tests/fixtures/riva-parity');
const ws = path.resolve('./temp_ws_cross_ref');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws, { recursive: true });
fs.cpSync(fixtureDir, path.join(ws, 'fixtures'), { recursive: true });

try {
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, path.join(ws, 'fixtures'));
  await indexer.index(true);

  const ctx = queryFeatureContext(db, 'dashboard', { includeChunks: true });
  assert.ok(ctx.ui_screens.length >= 1 || ctx.entities.length >= 1);
  assert.ok(Array.isArray(ctx.gaps));
  if (ctx.chunks) assert.ok(ctx.chunks.length >= 1);
  assert.ok(ctx.brief, 'brief should be attached');
  assert.ok(ctx.brief.start_here?.path);

  db.close();
  console.log('✅ cross_ref.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
