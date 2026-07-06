import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseWithLazyTreeSitterSync } from '../src/tree-sitter-parse.js';
import { buildManifest, activateGrammarsForManifest, manifestToRows } from '../src/tree-sitter-manifest.js';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';

console.log('--- TREE-SITTER LAZY TESTS ---');

const javaContent = fs.readFileSync(
  path.join('./tests/fixtures/riva-parity/mini-java/UserController.java'),
  'utf-8'
);
const javaResult = parseWithLazyTreeSitterSync(javaContent, '.java');
assert.ok(javaResult.symbols.some((s) => s.name === 'UserController'));
assert.ok(javaResult.symbols.some((s) => s.name === 'login'));
assert.ok(javaResult.imports.length >= 1);

const fixtureDir = path.resolve('./tests/fixtures/riva-parity');
const ws = path.resolve('./temp_ws_tree_sitter');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws, { recursive: true });
fs.cpSync(fixtureDir, path.join(ws, 'fixtures'), { recursive: true });

try {
  const counts = buildManifest([
    path.join(ws, 'fixtures/mini-java/UserController.java'),
    path.join(ws, 'fixtures/mini-express/server.js')
  ]);
  const active = activateGrammarsForManifest(counts, { performance: { tree_sitter_lazy: true } });
  assert.ok(active.has('.java'));

  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, path.join(ws, 'fixtures'));
  await indexer.index(true);

  const manifest = db.getParseManifest();
  assert.ok(manifest.some((m) => m.extension === '.java' && m.grammar_loaded === 1));

  const symbols = db.db.prepare(`SELECT name FROM symbols WHERE file_path LIKE '%UserController.java'`).all();
  assert.ok(symbols.some((s) => s.name === 'UserController'));

  db.close();
  console.log('✅ tree_sitter.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
