import assert from 'node:assert';
import path from 'node:path';
import { safeResolvePath } from '../src/mcp-server.js';

try {
  console.log('--- RUNNING HSS-CE SECURITY SANDBOX TESTS ---');

  const rootDir = '/Users/phuonglt/Projects/hss-ce';

  // Test 1: Relative path inside root
  console.log('Test 1: Resolving valid relative path inside root...');
  const path1 = 'src/cli.js';
  const resolved1 = safeResolvePath(rootDir, path1);
  assert.strictEqual(resolved1, path.resolve(rootDir, path1));

  // Test 2: Absolute path inside root
  console.log('Test 2: Resolving valid absolute path inside root...');
  const path2 = '/Users/phuonglt/Projects/hss-ce/src/db.js';
  const resolved2 = safeResolvePath(rootDir, path2);
  assert.strictEqual(resolved2, path2);

  // Test 3: Path traversal relative path outside root
  console.log('Test 3: Blocking path traversal relative path outside root (expected to throw)...');
  const path3 = '../../etc/passwd';
  assert.throws(() => {
    safeResolvePath(rootDir, path3);
  }, /Access denied: Path lies outside workspace root/);

  // Test 4: Absolute path outside root
  console.log('Test 4: Blocking absolute path outside root (expected to throw)...');
  const path4 = '/etc/passwd';
  assert.throws(() => {
    safeResolvePath(rootDir, path4);
  }, /Access denied: Path lies outside workspace root/);

  // Test 5: Dot path (root itself)
  console.log('Test 5: Resolving dot path...');
  const path5 = '.';
  const resolved5 = safeResolvePath(rootDir, path5);
  assert.strictEqual(resolved5, path.resolve(rootDir));

  console.log('✅ ALL SECURITY SANDBOX TESTS PASSED SUCCESSFULLY!');
} catch (err) {
  console.error('❌ TEST FAILURE:', err);
  process.exit(1);
}
