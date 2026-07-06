import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { CodeDatabase } from '../src/db.js';

const tempDbPath = path.resolve('./temp_plan_test.db');
const tempWorkspace = path.resolve('./temp_plan_workspace');

// Clean up any old files
if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);
if (fs.existsSync(tempWorkspace)) fs.rmSync(tempWorkspace, { recursive: true });

// Setup workspace
fs.mkdirSync(tempWorkspace);
fs.mkdirSync(path.join(tempWorkspace, '.hss-ce'), { recursive: true });

try {
  console.log('--- RUNNING HSS-CE PERSISTENT AGENT PLANNING & MEMORY TESTS ---');

  // Test 1: Initialize Database and verify schemas
  console.log('Test 1: Initializing database and testing plan persistence...');
  const db = new CodeDatabase(tempDbPath);
  assert.ok(db, 'Database should initialize');

  // Plan should be null initially
  let plan = db.getPlan();
  assert.strictEqual(plan, null, 'Plan should be null initially');

  // Save a plan
  const goal = 'Implement planning and memory features';
  const checklist = [
    { text: 'Design DB schema', status: 'completed' },
    { text: 'Write tests', status: 'pending' }
  ];
  const activeFiles = ['src/db.js', 'src/cli.js'];
  const notes = 'Need to support SQLite and plan.json fallback.';

  db.savePlan(goal, checklist, activeFiles, notes);

  // Retrieve plan
  plan = db.getPlan();
  assert.ok(plan, 'Plan should exist');
  assert.strictEqual(plan.goal, goal);
  assert.strictEqual(plan.checklist.length, 2);
  assert.strictEqual(plan.checklist[0].status, 'completed');
  assert.strictEqual(plan.activeFiles[0], 'src/db.js');
  assert.strictEqual(plan.notes, notes);

  // Test 2: Testing memory persistence (K-V store)
  console.log('Test 2: Testing memory persistence...');
  let mem = db.getMemory('test_key');
  assert.strictEqual(mem, null, 'Memory should be null');

  db.saveMemory('test_key', 'test_value', ['tag1', 'tag2']);
  mem = db.getMemory('test_key');
  assert.ok(mem, 'Memory should exist');
  assert.strictEqual(mem.value, 'test_value');
  assert.deepStrictEqual(mem.tags, ['tag1', 'tag2']);

  const allMems = db.getAllMemories();
  assert.strictEqual(allMems.length, 1);
  assert.strictEqual(allMems[0].key, 'test_key');

  // Test 3: JSON file syncing / fallback
  console.log('Test 3: Checking plan.json file sync...');
  // The database directory is the directory containing the SQLite database.
  // In our db.js, plan.json is created in the directory of the DB path.
  const expectedPlanJsonPath = path.join(path.dirname(tempDbPath), 'plan.json');
  assert.ok(fs.existsSync(expectedPlanJsonPath), 'plan.json should be synced to disk');
  const planJsonContent = JSON.parse(fs.readFileSync(expectedPlanJsonPath, 'utf-8'));
  assert.strictEqual(planJsonContent.goal, goal);

  // Test 4: CLI Commands Integration
  console.log('Test 4: Verifying CLI subcommands...');
  
  // CLI plan-init
  console.log('  Running plan-init command...');
  const initOutput = execSync(`node src/cli.js plan-init ${tempWorkspace}`).toString();
  assert.ok(initOutput.includes('Initialized new agent plan') || initOutput.includes('Plan already exists'), 'Should report plan status');

  // CLI plan-update
  console.log('  Running plan-update command...');
  execSync(`node src/cli.js plan-update ${tempWorkspace} --goal="Evolve HSS-CE" --notes="My new notes" --add-task="Task from CLI"`).toString();

  // CLI plan-status
  console.log('  Running plan-status command...');
  const statusOutput = execSync(`node src/cli.js plan-status ${tempWorkspace}`).toString();
  assert.ok(statusOutput.includes('Goal: Evolve HSS-CE'), 'Status output should show updated goal');
  assert.ok(statusOutput.includes('My new notes'), 'Status output should show updated notes');
  assert.ok(statusOutput.includes('Task from CLI'), 'Status output should show added task');

  console.log('✅ ALL PERSISTENT AGENT PLANNING & MEMORY TESTS PASSED SUCCESSFULLY!');
} catch (err) {
  console.error('❌ TEST FAILURE:', err);
  process.exit(1);
} finally {
  // Clean up
  if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);
  const localPlanJson = path.resolve('./plan.json');
  if (fs.existsSync(localPlanJson)) fs.unlinkSync(localPlanJson);
  if (fs.existsSync(tempWorkspace)) fs.rmSync(tempWorkspace, { recursive: true });
}
