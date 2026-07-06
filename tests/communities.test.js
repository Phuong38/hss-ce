import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { communityKeyForPath, buildDirectoryCommunities } from '../src/communities.js';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';

console.log('--- COMMUNITIES TESTS ---');

assert.strictEqual(communityKeyForPath('src/auth/login.js'), 'src/auth');
assert.strictEqual(communityKeyForPath('README.md'), 'root');

const fixtureDir = path.resolve('./tests/fixtures/riva-parity');
const ws = path.resolve('./temp_ws_communities');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws, { recursive: true });
fs.cpSync(fixtureDir, path.join(ws, 'fixtures'), { recursive: true });

try {
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, path.join(ws, 'fixtures'));
  await indexer.index(true);

  const communities = db.getCommunities();
  assert.ok(communities.length >= 2, `expected communities, got ${communities.length}`);

  const miniExpress = communities.find((c) => c.directory.includes('mini-express'));
  if (miniExpress) {
    const members = db.getCommunityMembers(miniExpress.id);
    assert.ok(members.length >= 1);
  }

  db.close();
  console.log('✅ communities.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
