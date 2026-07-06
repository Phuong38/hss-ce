import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';
import {
  createSnapshot,
  diffSnapshots,
  formatDiffMarkdown,
  getSnapshotsDir
} from '../src/snapshot.js';

console.log('--- CP3 SNAPSHOT E2E TESTS ---');

const FEATURE_SLUG = 'hss-ce-parity-close';
const PRE_TAG = `pre-cp3-${FEATURE_SLUG}`;
const POST_TAG = `post-cp3-${FEATURE_SLUG}`;

const fixtureDir = path.resolve('./tests/fixtures/riva-parity');
const ws = path.resolve('./temp_ws_cp3_snapshot_e2e');
const fixturesRoot = path.join(ws, 'fixtures');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');

if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(fixturesRoot, { recursive: true });
fs.cpSync(fixtureDir, fixturesRoot, { recursive: true });

try {
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, fixturesRoot);
  await indexer.index(true);
  db.close();

  const pre = createSnapshot(dbPath, ws, PRE_TAG, 'pre-cp3');
  assert.strictEqual(pre.checkpoint, 'pre-cp3');
  assert.ok(fs.existsSync(pre.path));

  const preMeta = JSON.parse(
    fs.readFileSync(path.join(getSnapshotsDir(ws), PRE_TAG, 'meta.json'), 'utf-8')
  );
  assert.strictEqual(preMeta.checkpoint, 'pre-cp3');

  const newRouteFile = path.join(fixturesRoot, 'mini-express', 'dashboard-stats.js');
  fs.writeFileSync(
    newRouteFile,
    `import express from 'express';\nconst app = express();\napp.get('/api/dashboard/stats', (req, res) => res.json({ ok: true }));\nexport default app;\n`
  );

  const db2 = new CodeDatabase(dbPath);
  const indexer2 = new CodeIndexer(db2, fixturesRoot);
  await indexer2.index(false);
  db2.close();

  const post = createSnapshot(dbPath, ws, POST_TAG, 'post-cp3');
  assert.strictEqual(post.checkpoint, 'post-cp3');

  const postMeta = JSON.parse(
    fs.readFileSync(path.join(getSnapshotsDir(ws), POST_TAG, 'meta.json'), 'utf-8')
  );
  assert.strictEqual(postMeta.checkpoint, 'post-cp3');

  const diff = diffSnapshots(ws, PRE_TAG, POST_TAG);
  const relAdded = 'mini-express/dashboard-stats.js';
  assert.ok(
    diff.files.added.some((f) => f.endsWith(relAdded)),
    `Expected added file ${relAdded}, got: ${diff.files.added.join(', ')}`
  );
  assert.ok(diff.symbols.added.length >= 1, 'Expected new symbols after CP3 change');
  assert.ok(
    diff.routes.added.length >= 1 || diff.symbols.added.some((id) => id.includes('route')),
    'Expected new route symbols'
  );

  const md = formatDiffMarkdown(diff);
  assert.ok(md.includes('pre-cp3-hss-ce-parity-close'));
  assert.ok(md.includes('Added'));

  const reportPath = process.env.HSS_CE_CP3_REPORT_PATH;
  if (reportPath) {
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    const report = [
      '# CP3 Snapshot Verification — HSS-CE Brownfield',
      '',
      `**Feature slug:** \`${FEATURE_SLUG}\``,
      `**Verified:** ${new Date().toISOString()}`,
      '',
      '## Workflow',
      '',
      '1. Index codebase → `create_snapshot` with `--checkpoint=pre-cp3`',
      '2. Apply CP3 code changes → incremental reindex',
      '3. `create_snapshot` with `--checkpoint=post-cp3`',
      '4. `diff --from pre --to post`',
      '',
      md,
      '',
      '## Gate',
      '',
      `- Pre tag: \`${PRE_TAG}\` checkpoint \`pre-cp3\` ✅`,
      `- Post tag: \`${POST_TAG}\` checkpoint \`post-cp3\` ✅`,
      `- Files added: ${diff.files.added.length} ✅`,
      `- Symbols added: ${diff.symbols.added.length} ✅`,
      ''
    ].join('\n');
    fs.writeFileSync(reportPath, report);
  }

  console.log('✅ cp3_snapshot_e2e.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
