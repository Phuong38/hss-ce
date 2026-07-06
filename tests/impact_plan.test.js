import assert from 'node:assert';
import { CodeDatabase } from '../src/db.js';
import { exportImpactAsCypherPlan } from '../src/impact-plan.js';
import * as fs from 'node:fs';
import * as path from 'node:path';

const tempDb = path.resolve('./temp_impact_plan.db');
const ws = path.resolve('./temp_ws_plan');

if (fs.existsSync(tempDb)) fs.unlinkSync(tempDb);
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws);
fs.writeFileSync(path.join(ws, 'a.js'), `import './b.js';\nexport function a() {}\n`);
fs.writeFileSync(path.join(ws, 'b.js'), `import './c.js';\nexport function b() {}\n`);
fs.writeFileSync(path.join(ws, 'c.js'), `export function c() {}\n`);

try {
  const db = new CodeDatabase(tempDb);
  db.saveFile('a.js', 'h1', 'service', null, 1, Date.now());
  db.saveFile('b.js', 'h2', 'service', null, 1, Date.now());
  db.saveFile('c.js', 'h3', 'service', null, 1, Date.now());
  db.saveDependency('a.js', 'b.js', 'b');
  db.saveDependency('b.js', 'c.js', 'c');

  const impact = db.getChangeImpact('c.js', 5);
  assert.ok(impact.impactedFiles.length >= 2);

  const plan = exportImpactAsCypherPlan(impact, { target: 'c.js', maxDepth: 5 });
  assert.ok(plan.cypher_plan.includes('MATCH'));
  assert.ok(plan.cypher_plan.includes('c.js'));
  assert.strictEqual(plan.blast_radius_count, impact.impactedFiles.length);

  console.log('✅ impact_plan.test.js passed');
} finally {
  if (fs.existsSync(tempDb)) fs.unlinkSync(tempDb);
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
