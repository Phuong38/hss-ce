import assert from 'node:assert';
import * as path from 'node:path';
import {
  compareBench,
  loadBenchBaseline,
  resolveBenchRoot,
  runBenchCompare
} from '../src/bench.js';

console.log('--- BENCH RIVA GATE TESTS ---');

const hssCeRoot = path.resolve('.');

// Unit: baseline loader
const baseline = loadBenchBaseline('riva');
assert.ok(baseline.cold_index_ms >= 480000, 'riva baseline should be at least 8 min estimate');
console.log(`Baseline loaded: ${baseline.cold_index_ms}ms (${baseline.source})`);

// Unit: compareBench gate math
const fast = { cold_index_ms: 100000 };
const cmp = compareBench(fast, baseline.cold_index_ms);
assert.strictEqual(cmp.gate_pass, true);
assert.ok(parseFloat(cmp.speedup_ratio) >= 3);

// Unit: resolve riva fixture path (sibling in nrivia monorepo)
const rivaRoot = resolveBenchRoot(hssCeRoot, 'riva');
if (rivaRoot) {
  console.log(`Riva fixture root: ${rivaRoot}`);
} else {
  console.log('Riva fixture root not found — live gate will be skipped');
}

// Live gate: only when explicitly enabled (indexes thousands of files)
if (process.env.HSS_CE_BENCH_LIVE === '1' && rivaRoot) {
  console.log('Running live bench compare on riva fixture...');
  const live = await runBenchCompare(hssCeRoot, { fixture: 'riva' });
  assert.strictEqual(live.skipped, false);
  assert.strictEqual(live.gate_pass, true, JSON.stringify(live, null, 2));
  console.log(`Live gate PASS: ${live.speedup_ratio}x (${live.hss_cold_ms}ms vs ${live.baseline_cold_ms}ms baseline)`);
} else if (rivaRoot) {
  console.log('Live gate skipped (set HSS_CE_BENCH_LIVE=1 to run full riva index benchmark)');
}

console.log('✅ bench_riva_gate.test.js passed');
