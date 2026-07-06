import assert from 'node:assert';
import { compareBench } from '../src/bench.js';

const result = { cold_index_ms: 10000 };
const cmp = compareBench(result, 60000);
assert.strictEqual(cmp.gate_pass, true);
assert.ok(parseFloat(cmp.speedup_ratio) >= 3);
console.log('✅ bench.test.js passed');
