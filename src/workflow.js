import * as fs from 'node:fs';
import * as path from 'node:path';

export const PHASES = {
  define: 'define',
  plan: 'plan',
  build: 'build',
  verify: 'verify',
  review: 'review',
  ship: 'ship'
};

export const DEFAULT_TASKS = {
  define: [
    'Clarify requirements and user intent',
    'Identify potential edge cases and constraints',
    'Define inputs, outputs, and interface structure'
  ],
  plan: [
    'Create a step-by-step implementation plan',
    'Locate target files and modules to modify',
    'Identify external or internal dependencies'
  ],
  build: [
    'Write clean, modular implementation code',
    'Eliminate unused code, imports, and variables',
    'Adhere to the project design patterns and style guidelines'
  ],
  verify: [
    'Run the codebase test suite',
    'Write unit or integration tests for new code',
    'Manually verify edge cases and boundary conditions'
  ],
  review: [
    'Run HSS-CE security audit (npx hss-ce audit)',
    'Review complexity metrics and check for lint errors',
    'Analyze git diff to ensure surgical, clean changes'
  ],
  ship: [
    'Update README and documentation files',
    'Write a concise commit message (no agent name in co-authors)',
    'Clean up temporary/scratch files and create a PR'
  ]
};

export const PHASE_RULES = {
  define: [
    'Do not write any implementation code yet.',
    'Focus on understanding goals and API definitions.',
    'Ask the user for clarification on any ambiguous requirements.'
  ],
  plan: [
    'Draft a checklist/plan before editing files.',
    'Discuss options and complexity with the user.',
    'Keep modules deep and interfaces simple.'
  ],
  build: [
    'Prefer simple, robust solutions over speculative features.',
    'Delete dead code/unused imports immediately.',
    'Follow TDD if possible and write clean code.'
  ],
  verify: [
    'Tests must pass and should not be flaky.',
    'Verify both happy paths and error handling paths.',
    'Run verification commands and check outputs.'
  ],
  review: [
    'Always run "hss-ce audit" to detect security issues.',
    'Optimize performance if any bottlenecks are found.',
    'Verify git diff is clean and matches requirements.'
  ],
  ship: [
    'Put each full sentence in modified markdown files on its own line.',
    'Write clear commit messages and PR descriptions.',
    'Clean up all debug code, logs, and comments.'
  ]
};

function getWorkflowFilePath(rootDir) {
  return path.join(rootDir, '.hss-ce', 'workflow.json');
}

export function loadWorkflow(rootDir) {
  const filePath = getWorkflowFilePath(rootDir);
  const defaultState = {
    currentPhase: PHASES.define,
    goals: '',
    tasks: DEFAULT_TASKS.define.map(t => ({ text: t, completed: false }))
  };

  if (!fs.existsSync(filePath)) {
    // Ensure parent directory exists
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, JSON.stringify(defaultState, null, 2), 'utf-8');
    return defaultState;
  }

  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    // Handle structural integrity fallback
    return {
      currentPhase: data.currentPhase || PHASES.define,
      goals: data.goals || '',
      tasks: Array.isArray(data.tasks) ? data.tasks : []
    };
  } catch {
    return defaultState;
  }
}

export function saveWorkflow(rootDir, state) {
  const filePath = getWorkflowFilePath(rootDir);
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf-8');
}

export function setWorkflowPhase(rootDir, phase, goals = '') {
  if (!PHASES[phase]) {
    throw new Error(`Invalid phase: ${phase}. Choose from: ${Object.keys(PHASES).join(', ')}`);
  }

  const state = loadWorkflow(rootDir);
  state.currentPhase = phase;
  state.goals = goals || state.goals || `Evolve codebase during ${phase} phase`;
  state.tasks = DEFAULT_TASKS[phase].map(t => ({ text: t, completed: false }));
  saveWorkflow(rootDir, state);
  return state;
}

export function addWorkflowTask(rootDir, text) {
  if (!text || typeof text !== 'string') {
    throw new Error('Task text must be a non-empty string');
  }

  const state = loadWorkflow(rootDir);
  state.tasks.push({ text: text.trim(), completed: false });
  saveWorkflow(rootDir, state);
  return state;
}

export function toggleWorkflowTask(rootDir, index, completed) {
  const state = loadWorkflow(rootDir);
  if (index < 0 || index >= state.tasks.length) {
    throw new Error(`Invalid task index: ${index}. Range is 0 to ${state.tasks.length - 1}`);
  }

  state.tasks[index].completed = completed !== undefined ? !!completed : !state.tasks[index].completed;
  saveWorkflow(rootDir, state);
  return state;
}
