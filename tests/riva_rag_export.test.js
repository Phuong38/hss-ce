import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';
import { exportRivaRagIndex } from '../src/riva-rag-export.js';

console.log('--- RIVA RAG EXPORT TESTS ---');

const fixtureDir = path.resolve('./tests/fixtures/riva-parity');
const ws = path.resolve('./temp_ws_riva_rag_export');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');
const outDir = path.join(ws, 'riva-output', 'rag-index');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws, { recursive: true });
fs.cpSync(fixtureDir, path.join(ws, 'fixtures'), { recursive: true });

try {
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, path.join(ws, 'fixtures'));
  await indexer.index(true);

  const status = exportRivaRagIndex(db, path.join(ws, 'fixtures'), outDir);
  assert.strictEqual(status.engine, 'hss-ce');
  assert.ok(fs.existsSync(path.join(outDir, 'manifest.yaml')));
  assert.ok(fs.existsSync(path.join(outDir, 'api-index.md')));
  assert.ok(fs.existsSync(path.join(outDir, 'cross-ref.md')));
  assert.ok(fs.existsSync(path.join(outDir, 'chunk-index.yaml')));
  const chunks = fs.readdirSync(path.join(outDir, 'chunks'));
  assert.ok(chunks.length >= 1);

  const manifest = fs.readFileSync(path.join(outDir, 'manifest.yaml'), 'utf-8');
  assert.ok(manifest.includes('engine: hss-ce'));

  db.close();
  console.log('✅ riva_rag_export.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
