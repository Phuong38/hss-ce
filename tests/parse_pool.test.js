import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { ParsePool } from '../src/parse-pool.js';

const ws = path.resolve('./temp_ws_parse_pool');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws);
for (let i = 0; i < 12; i++) {
  fs.writeFileSync(path.join(ws, `f${i}.js`), `export function fn${i}() { return ${i}; }`);
}

try {
  const pool = new ParsePool(2);
  const entries = [];
  for (let i = 0; i < 12; i++) {
    const rel = `f${i}.js`;
    entries.push({ filePath: path.join(ws, rel), relativePath: rel });
  }
  const results = await pool.parseFiles(entries);
  await pool.destroy();
  assert.strictEqual(results.length, 12);
  assert.ok(results.every((r) => r.ok !== false && r.symbols.length >= 1));
  console.log('✅ parse_pool.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
