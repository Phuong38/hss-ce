import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { extractSchema } from '../src/facets/schema-extractor.js';
import { extractApi } from '../src/facets/api-extractor.js';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';

const fixtureDir = path.resolve('./tests/fixtures/riva-parity');

console.log('--- FACET EXTRACTOR UNIT TESTS ---');

const sqlContent = fs.readFileSync(path.join(fixtureDir, 'schema.sql'), 'utf-8');
const sqlResult = extractSchema({ content: sqlContent }, 'schema.sql', { ext: '.sql' });
assert.ok(sqlResult.tables.length >= 2);
assert.ok(sqlResult.tables.some((t) => t.name === 'users'));
assert.ok(sqlResult.tables.find((t) => t.name === 'users').columns.some((c) => c.name === 'email'));

const prismaContent = fs.readFileSync(path.join(fixtureDir, 'schema.prisma'), 'utf-8');
const prismaResult = extractSchema({ content: prismaContent }, 'schema.prisma', { ext: '.prisma' });
assert.ok(prismaResult.tables.some((t) => t.name === 'User'));

const expressContent = fs.readFileSync(path.join(fixtureDir, 'mini-express/server.js'), 'utf-8');
const expressApi = extractApi({ content: expressContent, symbols: [] }, 'mini-express/server.js', { ext: '.js' });
assert.ok(expressApi.endpoints.some((e) => e.method === 'GET' && e.path === '/api/health'));
assert.ok(expressApi.endpoints.some((e) => e.method === 'POST' && e.path === '/api/users'));

const fastapiContent = fs.readFileSync(path.join(fixtureDir, 'mini-fastapi/main.py'), 'utf-8');
const fastapiApi = extractApi({ content: fastapiContent, symbols: [] }, 'mini-fastapi/main.py', { ext: '.py' });
assert.ok(fastapiApi.endpoints.some((e) => e.framework === 'fastapi'));

console.log('--- FACET INDEX INTEGRATION TEST ---');
const ws = path.resolve('./temp_ws_facets');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws, { recursive: true });
fs.cpSync(fixtureDir, path.join(ws, 'fixtures'), { recursive: true });

try {
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, path.join(ws, 'fixtures'));
  await indexer.index(true);

  const routes = db.getRoutes();
  assert.ok(routes.length >= 4, `expected routes, got ${routes.length}`);

  const tables = db.getSchemaTables();
  assert.ok(tables.length >= 2, `expected tables, got ${tables.length}`);

  db.close();
  console.log('✅ facets.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
