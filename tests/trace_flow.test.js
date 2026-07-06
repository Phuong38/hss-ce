import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';
import { traceFlow } from '../src/trace-flow.js';

console.log('--- TRACE FLOW TESTS ---');

const ws = path.resolve('./temp_ws_trace_flow');
const dbPath = path.join(ws, '.hss-ce', 'graph.db');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws, { recursive: true });

fs.writeFileSync(path.join(ws, 'a.js'), `import { b } from './b.js';\nexport function a() { b(); }\n`);
fs.writeFileSync(path.join(ws, 'b.js'), `import { c } from './c.js';\nexport function b() { c(); }\n`);
fs.writeFileSync(path.join(ws, 'c.js'), `export function c() {}\n`);

try {
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, ws);
  await indexer.index(true);

  const upstream = traceFlow(db, 'c.js', { direction: 'upstream', maxDepth: 5 });
  assert.ok(upstream.flows.length >= 2);
  const endFiles = upstream.flows.map((f) => f.end_file);
  assert.ok(endFiles.includes('b.js'));
  assert.ok(endFiles.includes('a.js'));

  const downstream = traceFlow(db, 'a.js', { direction: 'downstream', maxDepth: 5 });
  assert.ok(downstream.flows.length >= 2);

  const symbolFlow = traceFlow(db, 'c', { direction: 'upstream', maxDepth: 5 });
  assert.ok(symbolFlow.start_files.includes('c.js'));

  db.close();
  console.log('✅ trace_flow.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
