import * as fs from 'node:fs';
import * as path from 'node:path';
import { CodeDatabase } from '../src/db.js';
import { CodeIndexer } from '../src/indexer.js';
import { packDiffContext } from '../src/diff-packer.js';

const tempDir = path.join(process.cwd(), 'temp_clusters_test');
const dbPath = path.join(tempDir, '.hss-ce', 'graph.db');

try {
  if (fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
  fs.mkdirSync(path.join(tempDir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(tempDir, '.hss-ce'), { recursive: true });

  console.log('--- RUNNING HSS-CE COMMUNITY CLUSTER & DIFF MCP TESTS ---');
  
  // 1. Create dummy files representing two distinct subsystem clusters
  // Cluster A: Auth Subsystem
  fs.writeFileSync(path.join(tempDir, 'src', 'db.js'), `
    export function connectDb() { return "db_conn"; }
    export function queryUser(id) { return "user"; }
  `);

  fs.writeFileSync(path.join(tempDir, 'src', 'auth.js'), `
    import { connectDb, queryUser } from './db.js';
    export function authenticateUser(username, password) {
      connectDb();
      return queryUser(username);
    }
  `);

  // Cluster B: Parser Subsystem
  fs.writeFileSync(path.join(tempDir, 'src', 'parser.js'), `
    export function parseAST(code) { return { type: "Program" }; }
  `);

  fs.writeFileSync(path.join(tempDir, 'src', 'ast_utils.js'), `
    import { parseAST } from './parser.js';
    export function inspectNode(node) { return parseAST(node); }
  `);

  // 2. Index workspace
  const db = new CodeDatabase(dbPath);
  const indexer = new CodeIndexer(db, tempDir);
  indexer.index();

  // 3. Test getCommunityClusters
  console.log('Test 1: Testing getCommunityClusters()...');
  const clusters = indexer.getCommunityClusters();
  console.log(`Discovered ${clusters.length} community clusters.`);
  
  if (clusters.length < 1) {
    throw new Error('Expected at least 1 community cluster');
  }

  const cluster1 = clusters[0];
  console.log(`Top Cluster ID: ${cluster1.id}, Name: ${cluster1.name}, File count: ${cluster1.fileCount}`);
  if (cluster1.fileCount < 2) {
    throw new Error('Expected connected cluster to contain at least 2 files');
  }

  // 4. Test packDiffContext
  console.log('Test 2: Testing packDiffContext()...');
  const diffPack = await packDiffContext(db, tempDir, {
    budget: 2000,
    format: 'xml',
    includeUntracked: true
  });

  if (!diffPack.content.includes('<hss_ce_git_diff_pack>')) {
    throw new Error('Expected diff pack to contain XML root header tag');
  }

  console.log('✅ ALL COMMUNITY CLUSTERS & DIFF MCP TESTS PASSED SUCCESSFULLY!');
} catch (err) {
  console.error('❌ COMMUNITY CLUSTERS TEST FAILED:', err);
  process.exit(1);
} finally {
  if (fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}
