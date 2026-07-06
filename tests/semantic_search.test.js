import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';
import { fallbackEmbed, hybridSearch, searchSemantic } from '../src/semantic-search.js';

console.log('--- SEMANTIC SEARCH TESTS ---');

const v1 = fallbackEmbed('authenticate user login');
const v2 = fallbackEmbed('user authentication service');
const v3 = fallbackEmbed('database migration schema');
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
assert.ok(cosine(v1, v2) > cosine(v1, v3), 'auth phrases should rank closer than unrelated text');

const ws = path.resolve('./temp_ws_semantic');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws, { recursive: true });
fs.writeFileSync(path.join(ws, 'auth.js'), `
export function authenticateUser(email, password) {
  return validateCredentials(email, password);
}
export function validateCredentials(email, password) {
  return email && password;
}
`);

try {
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, ws);
  await indexer.index(true, null, { semantic: true });

  const stats = db.getSemanticIndexStats();
  assert.ok(stats.symbol_count >= 2, `expected embeddings, got ${stats.symbol_count}`);

  const semantic = await searchSemantic(db, 'authenticate login', { forceFallback: true, limit: 5 });
  assert.ok(semantic.length >= 1);
  assert.ok(semantic[0].file_path === 'auth.js');

  const hybrid = await hybridSearch(db, 'validate credentials', { forceFallback: true, limit: 5 });
  assert.ok(hybrid.length >= 1);

  db.close();
  console.log('✅ semantic_search.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
