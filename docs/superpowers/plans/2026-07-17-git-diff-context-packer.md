# Git Diff Context Packer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.
> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build git-diff aware context packing tool to optimize LLM agent context budget during active feature development.

**Architecture:** Run git diff and status to identify changed files.
Query SQLite DB to find files in blast radius (upstream importers).
Bundle raw diffs, full changed file contents, blast radius skeletons, and global codebase skeletons.
Respect token budget by dropping less relevant content first.

**Tech Stack:** Node.js, SQLite, Git CLI (via child_process).

## Global Constraints

- No em dash.
Use plain dash.
- Put each full sentence on its own line in Markdown.
- Skip Caveman when updating README and creating PR description.
- All test scenarios must pass successfully.

---

## Task 1: Add Git Diff and Status Parser Helper

**Files:**
- Create: `src/git-utils.js`
- Test: `tests/git-utils.test.js`

**Interfaces:**
- Consumes: Git CLI (execSync)
- Produces: `getGitChanges(rootDir, targetBranch)` -> returns `{ modified: string[], untracked: string[], diff: string }`

- [ ] **Step 1: Write the failing test**

```javascript
import assert from 'node:assert';
import { getGitChanges } from '../src/git-utils.js';

// Test that it runs and returns expected keys
try {
  const result = getGitChanges('.', 'main');
  assert.ok('modified' in result);
  assert.ok('untracked' in result);
  assert.ok('diff' in result);
  console.log('Task 1 test passed');
} catch (err) {
  console.error('Task 1 test failed:', err);
  process.exit(1);
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/git-utils.test.js`
Expected: FAIL with "Cannot find module '../src/git-utils.js'"

- [ ] **Step 3: Write minimal implementation**

```javascript
import { execSync } from 'node:child_process';
import * as path from 'node:path';
import * as fs from 'node:fs';

export function getGitChanges(rootDir, targetBranch = 'main') {
  const absoluteRoot = path.resolve(rootDir);
  const result = { modified: [], untracked: [], diff: '' };
  
  try {
    // 1. Get modified/added/unstaged/staged files
    const statusOut = execSync('git status --porcelain', { cwd: absoluteRoot, encoding: 'utf-8' });
    statusOut.split('\n').forEach(line => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const spaceIdx = trimmed.search(/\s/);
      if (spaceIdx === -1) return;
      
      const status = trimmed.slice(0, spaceIdx);
      let filePath = trimmed.slice(spaceIdx + 1).trim();
      if (filePath.startsWith('"') && filePath.endsWith('"')) {
        filePath = filePath.slice(1, -1);
      }
      
      if (status === '??') {
        result.untracked.push(filePath);
      } else {
        result.modified.push(filePath);
      }
    });

    // 2. Get diff text against target branch
    const diffOut = execSync(`git diff ${targetBranch}`, { cwd: absoluteRoot, encoding: 'utf-8' });
    result.diff = diffOut;
  } catch (err) {
    // Return empty changes if not in git repo or git fails
  }
  
  return result;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/git-utils.test.js`
Expected: PASS with "Task 1 test passed"

- [ ] **Step 5: Commit**

```bash
git add src/git-utils.js tests/git-utils.test.js
git commit -m "feat: add git-utils helper and test"
```

---

## Task 2: Implement Context Diff Packer Engine logic

**Files:**
- Create: `src/diff-packer.js`
- Test: `tests/diff-packer.test.js`

**Interfaces:**
- Consumes: `getGitChanges` from `src/git-utils.js`, `CodeDatabase` from `src/db.js`
- Produces: `packDiffContext(db, rootDir, options)` -> returns `{ content: string, tokens: number }`

- [ ] **Step 1: Write the failing test**

```javascript
import assert from 'node:assert';
import { packDiffContext } from '../src/diff-packer.js';

// Test basic signature
try {
  const result = await packDiffContext(null, '.', { budget: 1000 });
  assert.ok('content' in result);
  assert.ok('tokens' in result);
  console.log('Task 2 test passed');
} catch (err) {
  console.error('Task 2 test failed:', err);
  process.exit(1);
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/diff-packer.test.js`
Expected: FAIL with "Cannot find module '../src/diff-packer.js'"

- [ ] **Step 3: Write minimal implementation**

```javascript
import * as path from 'node:path';
import * as fs from 'node:fs';
import { getGitChanges } from './git-utils.js';
import { generateSkeletonContent } from './parser.js';

export async function packDiffContext(db, rootDir, options = {}) {
  const budget = options.budget || 2000;
  const targetBranch = options.targetBranch || 'main';
  const format = options.format || 'xml';
  const noComments = options.noComments || false;
  const includeUntracked = options.includeUntracked !== false;

  const estimateTokens = (str) => Math.ceil(str.length / 4);

  // 1. Get git changes
  const gitChanges = getGitChanges(rootDir, targetBranch);
  const changedFiles = [...gitChanges.modified];
  if (includeUntracked) {
    changedFiles.push(...gitChanges.untracked);
  }

  // 2. Identify blast radius (upstream importers)
  const blastRadius = new Set();
  if (db && changedFiles.length > 0) {
    for (const file of changedFiles) {
      try {
        const impact = db.getChangeImpact(file, 2);
        if (impact && impact.impactedFiles) {
          impact.impactedFiles.forEach(imp => blastRadius.add(imp.filePath));
        }
      } catch {}
    }
  }

  let packedBlocks = '';
  
  // 3. Add Raw Git Diff at top
  if (gitChanges.diff) {
    const diffHeader = format === 'markdown' 
      ? `## Git Diff vs ${targetBranch}\n\`\`\`diff\n${gitChanges.diff}\n\`\`\`\n\n`
      : `<git_diff target_branch="${targetBranch}">\n${gitChanges.diff}\n</git_diff>\n`;
    
    if (estimateTokens(packedBlocks + diffHeader) < budget) {
      packedBlocks += diffHeader;
    }
  }

  // 4. Add Full Changed Files
  for (const file of changedFiles) {
    const absPath = path.join(rootDir, file);
    if (!fs.existsSync(absPath)) continue;
    try {
      let fileContent = fs.readFileSync(absPath, 'utf-8');
      const ext = path.extname(file);
      
      let block = '';
      if (format === 'markdown') {
        block = `### File: ${file} (Modified Full)\n\`\`\`\n${fileContent}\n\`\`\`\n\n`;
      } else {
        block = `<file path="${file}" type="full">\n${fileContent}\n</file>\n`;
      }
      
      if (estimateTokens(packedBlocks + block) < budget) {
        packedBlocks += block;
      }
    } catch {}
  }

  // 5. Add Blast Radius Skeletons
  if (db) {
    const skeletonMap = db.getSkeletonMap();
    for (const skel of skeletonMap) {
      if (blastRadius.has(skel.path) && !changedFiles.includes(skel.path)) {
        const absPath = path.join(rootDir, skel.path);
        if (!fs.existsSync(absPath)) continue;
        try {
          const content = fs.readFileSync(absPath, 'utf-8');
          const ext = path.extname(skel.path);
          const skelBlockContent = generateSkeletonContent(content, ext, skel.symbols, skel.summary);
          
          let block = '';
          if (format === 'markdown') {
            block = `### File: ${skel.path} (Blast Radius Skeleton)\n\`\`\`\n${skelBlockContent}\n\`\`\`\n\n`;
          } else {
            block = `<file path="${skel.path}" type="blast-radius-skeleton">\n${skelBlockContent}\n</file>\n`;
          }
          
          if (estimateTokens(packedBlocks + block) < budget) {
            packedBlocks += block;
          }
        } catch {}
      }
    }
  }

  return {
    content: packedBlocks,
    tokens: estimateTokens(packedBlocks)
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/diff-packer.test.js`
Expected: PASS with "Task 2 test passed"

- [ ] **Step 5: Commit**

```bash
git add src/diff-packer.js tests/diff-packer.test.js
git commit -m "feat: add diff-packer logic and test"
```

---

## Task 3: Expose MCP Tool and CLI Command

**Files:**
- Modify: `src/mcp-server.js`
- Modify: `src/cli.js`
- Test: `tests/integration.test.js`

**Interfaces:**
- Expose MCP Tool: `pack_git_diff_context`
- Expose CLI Command: `hss-ce pack-diff <path>`

- [ ] **Step 1: Write integration test**

```javascript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/integration.test.js`
Expected: FAIL with command unrecognized or error in pack-diff

- [ ] **Step 3: Implement pack-diff in cli.js and mcp-server.js**

Add tool declaration to `src/mcp-server.js`:
```javascript
        {
          name: 'pack_git_diff_context',
          description: 'Pack codebase context dynamically focusing on changed files and their blast radius of importers/dependencies under a token budget.',
          inputSchema: {
            type: 'object',
            properties: {
              budget: { type: 'integer', description: 'Token budget', default: 2000 },
              targetBranch: { type: 'string', description: 'Branch to diff against', default: 'main' },
              format: { type: 'string', enum: ['xml', 'markdown'], default: 'xml' },
              noComments: { type: 'boolean', default: false },
              includeUntracked: { type: 'boolean', default: true }
            }
          }
        }
```

Add handler in `src/mcp-server.js`:
```javascript
        case 'pack_git_diff_context': {
          const budget = args?.budget || 2000;
          const targetBranch = args?.targetBranch || 'main';
          const format = args?.format || 'xml';
          const noComments = args?.noComments || false;
          const includeUntracked = args?.includeUntracked !== false;
          
          const result = await packDiffContext(db, rootDir, {
            budget,
            targetBranch,
            format,
            noComments,
            includeUntracked
          });
          
          return {
            content: [{ type: 'text', text: result.content }]
          };
        }
```

Add CLI command in `src/cli.js`:
```javascript
  } else if (command === 'pack-diff') {
    const budget = parseInt(args.find(a => a.startsWith('--budget='))?.split('=')[1] || '2000');
    const format = args.find(a => a.startsWith('--format='))?.split('=')[1] || 'xml';
    const targetBranch = args.find(a => a.startsWith('--branch='))?.split('=')[1] || 'main';
    const noComments = args.includes('--no-comments');
    const includeUntracked = !args.includes('--no-untracked');
    
    const dbPath = path.join(resolvedPath, '.hss-ce', 'graph.db');
    const db = fs.existsSync(dbPath) ? new CodeDatabase(dbPath) : null;
    
    const result = await packDiffContext(db, resolvedPath, {
      budget,
      targetBranch,
      format,
      noComments,
      includeUntracked
    });
    
    console.log(result.content);
  }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/integration.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/mcp-server.js src/cli.js tests/integration.test.js
git commit -m "feat: expose pack_git_diff_context tool and pack-diff command"
```

---

## Task 4: Documentation and Pull Request Preparation

**Files:**
- Modify: `README.md`
- Create: `PR_DESCRIPTION.md`

- [ ] **Step 1: Write updates in README.md**

Modify `README.md` (no Caveman, put each sentence on its own line). Include `pack-diff` in CLI table and describe `pack_git_diff_context` in MCP list.

- [ ] **Step 2: Create PR_DESCRIPTION.md**

Write clear PR description (no Caveman, each sentence on its own line) explaining why this change was introduced and how to test it.

- [ ] **Step 3: Run full test suite**

Run: `npm test`
Expected: PASS

- [ ] **Step 4: Commit and push**

```bash
git add README.md PR_DESCRIPTION.md
git commit -m "docs: document pack-diff and create PR description"
```
