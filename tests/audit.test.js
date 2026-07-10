import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { auditProject } from '../src/auditor.js';

const tempWorkspace = path.resolve('./temp_audit_workspace');

// Clean up old workspace
if (fs.existsSync(tempWorkspace)) fs.rmSync(tempWorkspace, { recursive: true });

// Setup workspace with mock files containing vulnerabilities
fs.mkdirSync(tempWorkspace);

// Write mock files
fs.writeFileSync(path.join(tempWorkspace, 'secrets.js'), `
// Hardcoded secrets
const awsKey = "AKIA1234567890ABCDEF";
const openAiKey = "sk-proj-1234567890abcdef1234567890abcdef1234567890abcdef";
const password = "my-super-secret-password-123";
`);

fs.writeFileSync(path.join(tempWorkspace, 'dangerous.js'), `
// Dangerous API calls
eval("console.log('dangerous')");
const { exec } = require('child_process');
exec('rm -rf /');
`);

fs.writeFileSync(path.join(tempWorkspace, 'package.json'), JSON.stringify({
  name: "mock-package",
  dependencies: {
    "lodash": "4.17.20", // Vulnerable
    "minimist": "*",     // Wildcard
    "some-safe-package": "^1.0.0"
  }
}, null, 2));

// Setup mock environment and MCP config files
fs.writeFileSync(path.join(tempWorkspace, '.env'), `
PORT=8000
DB_PASS="supersecretpassword123"
`);

const mcpConfigPath = path.join(tempWorkspace, 'claude_desktop_config.json');
fs.writeFileSync(mcpConfigPath, JSON.stringify({
  mcpServers: {
    "unpinned-server": {
      command: "npx",
      args: ["-y", "some-vulnerable-package", "arg1"]
    },
    "secure-server": {
      command: "npx",
      args: ["-y", "some-package@1.2.3"]
    },
    "vulnerable-env-server": {
      command: "node",
      args: ["index.js"],
      env: {
        "OPENAI_API_KEY": "sk-proj-1234567890abcdef1234567890abcdef1234567890abcdef",
        "AWS_KEY": "AKIA1234567890ABCDEF",
        "SAFE_VAR": "hello"
      }
    }
  }
}, null, 2));

try {
  console.log('--- RUNNING HSS-CE SECURITY AUDITOR TESTS ---');

  // Test 1: Run Auditor on tempWorkspace
  console.log('Test 1: Running auditor...');
  // Mock db that returns empty since we fall back to directory traversal if DB is empty
  const mockDb = { getAllFiles: () => [] };
  const { findings } = auditProject(mockDb, tempWorkspace, mcpConfigPath);

  console.log(`Auditor found ${findings.length} findings.`);

  // Test 2: Check secrets detection
  console.log('Test 2: Checking secret findings...');
  const secretFindings = findings.filter(f => f.type === 'secret');
  assert.ok(secretFindings.some(f => f.detail.includes('AWS Access Key')), 'Should find AWS Key');
  assert.ok(secretFindings.some(f => f.detail.includes('OpenAI API Key')), 'Should find OpenAI Key');
  assert.ok(secretFindings.some(f => f.detail.includes('Possible hardcoded secret')), 'Should find hardcoded password');

  // Test 3: Check dangerous APIs detection
  console.log('Test 3: Checking dangerous API findings...');
  const dangerousFindings = findings.filter(f => f.type === 'dangerous_api');
  assert.ok(dangerousFindings.some(f => f.detail.includes('eval()')), 'Should find eval()');
  assert.ok(dangerousFindings.some(f => f.detail.includes('child_process execution')), 'Should find child_process.exec');

  // Test 4: Check dependency package.json scans
  console.log('Test 4: Checking dependency findings...');
  const dependencyFindings = findings.filter(f => f.type === 'dependency');
  assert.ok(dependencyFindings.some(f => f.detail.toLowerCase().includes('vulnerable') && f.detail.includes('lodash')), 'Should find vulnerable lodash');
  assert.ok(dependencyFindings.some(f => f.detail.includes('Wildcard') && f.detail.includes('minimist')), 'Should find wildcard dependency');

  // Test 5: Check environment leak risk detection
  console.log('Test 5: Checking environment leak risk detection...');
  const leakFindings = findings.filter(f => f.type === 'leak_risk');
  assert.strictEqual(leakFindings.length, 1, 'Should find exactly 1 leak risk');
  assert.ok(leakFindings[0].detail.includes('is NOT ignored by git'), 'Should warn about .env not ignored');

  // Test 6: Check workstation MCP config security
  console.log('Test 6: Checking workstation MCP config findings...');
  const workstationFindings = findings.filter(f => f.type === 'workstation_security');
  assert.ok(workstationFindings.some(f => f.detail.includes('unpinned-server') && f.detail.includes('some-vulnerable-package')), 'Should warn about unpinned npx package');
  assert.ok(!workstationFindings.some(f => f.detail.includes('secure-server')), 'Should NOT warn about secure-server');
  assert.ok(workstationFindings.some(f => f.detail.includes('vulnerable-env-server') && f.detail.includes('OpenAI API Key')), 'Should find OpenAI API key in MCP server env');
  assert.ok(workstationFindings.some(f => f.detail.includes('vulnerable-env-server') && f.detail.includes('AWS Access Key')), 'Should find AWS Key in MCP server env');

  // Test 7: Verify .env is ignored if added to .gitignore
  console.log('Test 7: Verifying .env is ignored when added to .gitignore...');
  fs.writeFileSync(path.join(tempWorkspace, '.gitignore'), `
.env
node_modules/
`);
  const { findings: ignoredFindings } = auditProject(mockDb, tempWorkspace, mcpConfigPath);
  const ignoredLeakFindings = ignoredFindings.filter(f => f.type === 'leak_risk');
  assert.strictEqual(ignoredLeakFindings.length, 0, 'Should find 0 leak risks when ignored');

  console.log('✅ ALL SECURITY AUDITOR TESTS PASSED SUCCESSFULLY!');
} catch (err) {
  console.error('❌ TEST FAILURE:', err);
  process.exit(1);
} finally {
  // Clean up
  if (fs.existsSync(tempWorkspace)) fs.rmSync(tempWorkspace, { recursive: true });
}
