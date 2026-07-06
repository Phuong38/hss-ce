import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { extractDoc } from '../src/facets/doc-extractor.js';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';
import { queryFeatureContext } from '../src/query-feature-context.js';
import { exportRivaContext } from '../src/riva-export.js';

console.log('--- DOC FACET TESTS ---');

const fixtureDir = path.resolve('./tests/fixtures/riva-parity');
const mdContent = fs.readFileSync(path.join(fixtureDir, 'docs/user-auth.md'), 'utf-8');
const docResult = extractDoc({ content: mdContent }, 'docs/user-auth.md', { ext: '.md' });
assert.ok(docResult.sections.some((s) => /Requirements/i.test(s.title)));
assert.ok(docResult.requirements.some((r) => r.req_id === 'REQ-101'));

const ws = path.resolve('./temp_ws_doc_facets');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws, { recursive: true });
fs.cpSync(fixtureDir, path.join(ws, 'fixtures'), { recursive: true });

try {
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, path.join(ws, 'fixtures'));
  await indexer.index(true);

  const docIndex = db.getDocIndex();
  assert.ok(docIndex.sections.length >= 3, `sections: ${docIndex.sections.length}`);
  assert.ok(docIndex.requirements.length >= 3, `requirements: ${docIndex.requirements.length}`);

  const stats = db.getCrossRefStats();
  assert.ok(stats.entities >= 1, `entities: ${stats.entities}`);

  const ctx = queryFeatureContext(db, 'users');
  assert.ok(ctx.routes.length >= 1 || ctx.schema_tables.length >= 1);

  const exported = exportRivaContext(db, ws, 'users');
  assert.ok(fs.existsSync(path.join(exported.outDir, 'index.md')));

  db.close();
  console.log('✅ doc_facet.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
