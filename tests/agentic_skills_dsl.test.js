import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';
import { parseSkillFile } from '../src/parser.js';
import { executeCodeDsl } from '../src/dsl-engine.js';

describe('Agentic Skills DSL and Session Memory Engine', () => {
  const testDir = path.join(process.cwd(), 'temp_test_agentic_skills');
  const dbPath = path.join(testDir, '.hss.db');
  let db;
  let indexer;

  before(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
    fs.mkdirSync(testDir, { recursive: true });

    // Create sample codebase files
    fs.mkdirSync(path.join(testDir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(testDir, 'src', 'index.js'),
      'export function main() { return "hello world"; }'
    );

    // Create a sample agent skill file in skills/
    fs.mkdirSync(path.join(testDir, 'skills', 'deploy'), { recursive: true });
    const skillContent = `---
name: deploy-pipeline
description: Standard deployment workflow checklist and instructions.
triggers: deploy, release
tags: devops, ci
---

# Deploy Pipeline
Step 1: Run tests.
Step 2: Build bundle.
Step 3: Deploy to production.
`;
    fs.writeFileSync(path.join(testDir, 'skills', 'deploy', 'SKILL.md'), skillContent);

    db = new CodeDatabase(dbPath);
    indexer = new CodeIndexer(db, testDir);
    indexer.index();
  });

  after(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  it('should parse skill markdown files correctly', () => {
    const raw = `---
name: test-skill
description: A test skill frontmatter
triggers: test
tags: unit
---
# Instructions
Do testing carefully.`;

    const parsed = parseSkillFile('skills/test/SKILL.md', raw);
    assert.strictEqual(parsed.name, 'test-skill');
    assert.strictEqual(parsed.description, 'A test skill frontmatter');
    assert.strictEqual(parsed.triggers, 'test');
    assert.strictEqual(parsed.tags, 'unit');
    assert.strictEqual(parsed.content.trim(), '# Instructions\nDo testing carefully.');
  });

  it('should index skills automatically during indexing', () => {
    const skills = db.getAllSkills();
    assert.strictEqual(skills.length, 1);
    assert.strictEqual(skills[0].name, 'deploy-pipeline');
    assert.strictEqual(skills[0].description, 'Standard deployment workflow checklist and instructions.');

    const found = db.searchSkills('deploy');
    assert.strictEqual(found.length, 1);
    assert.strictEqual(found[0].name, 'deploy-pipeline');
  });

  it('should store and query agent session memories', () => {
    db.addSessionMemory('src/index.js', 'main', 'architecture', 'main function is the application entrypoint');
    db.addSessionMemory('src/index.js', null, 'note', 'check error handling here');

    const memoriesForFile = db.getSessionMemories('src/index.js');
    assert.strictEqual(memoriesForFile.length, 2);

    const archMemories = db.getSessionMemories(null, null, 'architecture');
    assert.strictEqual(archMemories.length, 1);
    assert.strictEqual(archMemories[0].symbol_name, 'main');
    assert.strictEqual(archMemories[0].memory_text, 'main function is the application entrypoint');
  });

  it('should execute JS/DSL scripts against HSS engine', () => {
    const script = `
      const skel = HSS.getSkeleton();
      const skills = HSS.searchSkills('deploy');
      HSS.remember('src/index.js', 'main', 'dsl', 'Added memory from DSL');
      console.log('Skeleton count:', skel.length);
      return {
        skeletonCount: skel.length,
        foundSkill: skills[0].name
      };
    `;

    const execution = executeCodeDsl(db, testDir, script);
    assert.strictEqual(execution.success, true);
    assert.strictEqual(execution.result.skeletonCount, 2);
    assert.strictEqual(execution.result.foundSkill, 'deploy-pipeline');
    assert.strictEqual(execution.logs.includes('Skeleton count: 2'), true);

    const memories = db.getSessionMemories('src/index.js', null, 'dsl');
    assert.strictEqual(memories.length, 1);
    assert.strictEqual(memories[0].memory_text, 'Added memory from DSL');
  });
});
