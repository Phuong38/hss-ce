import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { loadWorkflow, setWorkflowPhase, addWorkflowTask, toggleWorkflowTask, PHASES } from '../src/workflow.js';

const tempWorkspace = path.resolve('./temp_workflow_test_ws');

// Clean up any old files
if (fs.existsSync(tempWorkspace)) fs.rmSync(tempWorkspace, { recursive: true });

// Setup workspace
fs.mkdirSync(tempWorkspace);

try {
  console.log('--- RUNNING HSS-CE SDLC WORKFLOW ENGINE TESTS ---');

  // Test 1: Load workflow initially (should create state file and be in DEFINE phase)
  console.log('Test 1: Initializing workflow...');
  const state1 = loadWorkflow(tempWorkspace);
  assert.strictEqual(state1.currentPhase, PHASES.define, 'Default phase should be define');
  assert.ok(state1.tasks.length > 0, 'Should initialize default tasks for define');
  assert.strictEqual(state1.tasks[0].completed, false, 'Default tasks should be incomplete');

  // Test 2: Transition to PLAN phase
  console.log('Test 2: Transitioning to PLAN phase...');
  const state2 = setWorkflowPhase(tempWorkspace, PHASES.plan, 'Plan the new workflow features');
  assert.strictEqual(state2.currentPhase, PHASES.plan, 'Phase should be plan');
  assert.strictEqual(state2.goals, 'Plan the new workflow features', 'Goals should match');
  assert.ok(state2.tasks.length > 0, 'Should initialize default tasks for plan');

  // Test 3: Add a task
  console.log('Test 3: Adding a custom task...');
  const taskText = 'Review schema changes';
  const state3 = addWorkflowTask(tempWorkspace, taskText);
  const addedTask = state3.tasks.find(t => t.text === taskText);
  assert.ok(addedTask, 'Added task should exist');
  assert.strictEqual(addedTask.completed, false, 'Added task should be incomplete');

  // Test 4: Check off a task
  console.log('Test 4: Checking off a task...');
  const taskIndex = state3.tasks.indexOf(addedTask);
  const state4 = toggleWorkflowTask(tempWorkspace, taskIndex, true);
  assert.strictEqual(state4.tasks[taskIndex].completed, true, 'Task should be completed');

  // Test 5: Uncheck a task
  console.log('Test 5: Unchecking a task...');
  const state5 = toggleWorkflowTask(tempWorkspace, taskIndex, false);
  assert.strictEqual(state5.tasks[taskIndex].completed, false, 'Task should be incomplete');

  // Test 6: CLI Integration test
  console.log('Test 6: Testing CLI integration...');
  
  // Set phase via CLI
  execSync(`node src/cli.js workflow ${tempWorkspace} set build "Build implementation"`, { stdio: 'inherit' });
  
  // Get status via CLI
  const statusOutput = execSync(`node src/cli.js workflow ${tempWorkspace} status`, { encoding: 'utf8' });
  assert.ok(statusOutput.includes('BUILD'), 'CLI output should show active phase is BUILD');
  assert.ok(statusOutput.includes('Build implementation'), 'CLI output should show active goals');

  // Add task via CLI
  execSync(`node src/cli.js workflow ${tempWorkspace} add "Run unit tests"`, { stdio: 'inherit' });
  
  // Check task via CLI
  const afterAddOutput = execSync(`node src/cli.js workflow ${tempWorkspace} status`, { encoding: 'utf8' });
  assert.ok(afterAddOutput.includes('Run unit tests'), 'CLI output should list added task');

  console.log('✅ ALL SDLC WORKFLOW TESTS PASSED SUCCESSFULLY!');
} catch (err) {
  console.error('❌ TEST FAILURE:', err);
  process.exit(1);
} finally {
  // Clean up files
  if (fs.existsSync(tempWorkspace)) fs.rmSync(tempWorkspace, { recursive: true });
}
