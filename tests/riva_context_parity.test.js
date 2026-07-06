import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';
import {
  queryFeatureContext,
  buildFeatureContextBrief,
  scoreBriefParity,
  formatBriefMarkdown
} from '../src/query-feature-context.js';

console.log('--- RIVA CONTEXT PARITY TESTS ---');

const fixtureDir = path.resolve('./tests/fixtures/riva-parity');
const ws = path.resolve('./temp_ws_riva_context_parity');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws, { recursive: true });
fs.cpSync(fixtureDir, path.join(ws, 'fixtures'), { recursive: true });

try {
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, path.join(ws, 'fixtures'));
  await indexer.index(true);

  const ctx = queryFeatureContext(db, 'dashboard', { includeChunks: true, includeBrief: true });
  assert.ok(ctx.brief, 'brief should be included by default');
  assert.ok(ctx.parity || scoreBriefParity(ctx.brief).gate_pass);

  const parity = scoreBriefParity(ctx.brief);
  console.log(`Dashboard parity: ${parity.score}/${parity.max} — failed: ${parity.failed_fields.join(', ') || 'none'}`);
  assert.strictEqual(parity.gate_pass, true, `Expected >=95% parity, got ${parity.score}: ${parity.failed_fields.join(', ')}`);

  assert.ok(ctx.brief.start_here?.path.includes('dashboard'), 'Start Here should point to dashboard screen');
  assert.ok(ctx.brief.ui_impact.length >= 1, 'dashboard should match UI screens');
  assert.ok(ctx.brief.affected_files.View.length >= 1, 'View layer should list dashboard page');

  const briefOnly = buildFeatureContextBrief(db, 'user', { limit: 10 });
  const userParity = scoreBriefParity(briefOnly);
  assert.ok(userParity.score >= 90, `user feature parity ${userParity.score}`);

  const md = formatBriefMarkdown(ctx.brief);
  assert.ok(md.includes('## Start Here'));
  assert.ok(md.includes('## Estimated Scope'));

  db.close();
  console.log('✅ riva_context_parity.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
