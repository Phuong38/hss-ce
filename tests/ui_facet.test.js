import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { extractUi } from '../src/facets/ui-extractor.js';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';

console.log('--- UI FACET TESTS ---');

const fixtureDir = path.resolve('./tests/fixtures/riva-parity');

const nextContent = fs.readFileSync(
  path.join(fixtureDir, 'mini-next/app/dashboard/page.tsx'),
  'utf-8'
);
const nextUi = extractUi({ content: nextContent }, 'mini-next/app/dashboard/page.tsx', { ext: '.tsx' });
assert.ok(nextUi.screens.some((s) => s.route_path === '/dashboard'));
assert.ok(nextUi.navigation.length >= 2);

const vueContent = fs.readFileSync(path.join(fixtureDir, 'mini-vue/HomeView.vue'), 'utf-8');
const vueUi = extractUi({ content: vueContent }, 'mini-vue/HomeView.vue', { ext: '.vue' });
assert.ok(vueUi.screens.length >= 1);
assert.ok(vueUi.navigation.some((n) => n.to_route === '/about'));

const ws = path.resolve('./temp_ws_ui_facets');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws, { recursive: true });
fs.cpSync(fixtureDir, path.join(ws, 'fixtures'), { recursive: true });

try {
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, path.join(ws, 'fixtures'));
  await indexer.index(true);

  const screens = db.getUiScreens();
  assert.ok(screens.length >= 2, `expected screens, got ${screens.length}`);

  const nav = db.getUiNavigation();
  assert.ok(nav.length >= 2, `expected nav links, got ${nav.length}`);

  db.close();
  console.log('✅ ui_facet.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
