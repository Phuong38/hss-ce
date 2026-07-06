import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { loadConfig } from '../src/config.js';

const ws = path.resolve('./temp_ws_config');
if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
fs.mkdirSync(ws);

try {
  const defaults = loadConfig(ws);
  assert.strictEqual(defaults.performance.tier, 'fast');
  assert.strictEqual(defaults.performance.impact_mode, 'ondemand');

  fs.writeFileSync(path.join(ws, 'hss-ce.config.json'), JSON.stringify({
    performance: { parse_workers: 2, tier: 'standard' }
  }));
  const merged = loadConfig(ws);
  assert.strictEqual(merged.performance.parse_workers, 2);
  assert.strictEqual(merged.performance.tier, 'standard');
  assert.strictEqual(merged.performance.sqlite_wal, true);
  console.log('✅ config.test.js passed');
} finally {
  if (fs.existsSync(ws)) fs.rmSync(ws, { recursive: true });
}
