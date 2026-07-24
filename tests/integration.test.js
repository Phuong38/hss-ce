import assert from 'node:assert';
import { execSync } from 'node:child_process';

try {
  const out = execSync('node src/cli.js pack-diff . --budget=2000 --format=markdown', { encoding: 'utf-8' });
  assert.ok(out.includes('Git Diff') || out.includes('File:'));
  console.log('Task 3 test passed');
} catch (err) {
  console.error('Task 3 test failed:', err);
  process.exit(1);
}
