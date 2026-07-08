# HSS-CE: Hybrid Semantic-Structural Context Engine

Local codebase indexer and MCP server designed to optimize context retrieval for AI coding agents.

## Architecture Diagram

```mermaid
graph TD
  classDef entrypoint fill:#311b22,stroke:#f43f5e,stroke-width:2px,color:#fda4af;
  classDef service fill:#0f1d30,stroke:#38bdf8,stroke-width:2px,color:#7dd3fc;
  classDef storage fill:#06261a,stroke:#34d399,stroke-width:2px,color:#a7f3d0;

  subgraph Entrypoints["🚀 Entrypoints"]
    subgraph src["📂 src"]
      src_cli_js["🚀 cli.js"]
    end
  end
  class src_cli_js entrypoint;

  subgraph Services["⚙️ Services"]
    subgraph src["📂 src"]
      src_workflow_js["⚙️ workflow.js"]
      src_parser_js["⚙️ parser.js"]
      src_mcp_server_js["⚙️ mcp-server.js"]
      src_indexer_js["⚙️ indexer.js"]
      src_integrate_js["⚙️ integrate.js"]
      src_auditor_js["⚙️ auditor.js"]
      src_pagerank_js["⚙️ pagerank.js"]
      src_enrich_js["⚙️ enrich.js"]
      src_explore_server_js["⚙️ explore-server.js"]
      src_explore_html["⚙️ explore.html"]
    end
    subgraph Root["📂 Root"]
      architecture_html["⚙️ architecture.html"]
      install_sh["⚙️ install.sh"]
    end
    subgraph tests["📂 tests"]
      tests_workflow_test_js["⚙️ workflow.test.js"]
      tests_compression_test_js["⚙️ compression.test.js"]
      tests_pack_test_js["⚙️ pack.test.js"]
      tests_fts_test_js["⚙️ fts.test.js"]
      tests_dependency_path_test_js["⚙️ dependency_path.test.js"]
      tests_audit_test_js["⚙️ audit.test.js"]
      tests_drift_impact_test_js["⚙️ drift_impact.test.js"]
      tests_go_rust_test_js["⚙️ go_rust.test.js"]
      tests_python_ast_test_js["⚙️ python_ast.test.js"]
      tests_smart_json_crusher_test_js["⚙️ smart_json_crusher.test.js"]
      tests_watch_test_js["⚙️ watch.test.js"]
    end
  end
  class src_workflow_js service;
  class src_parser_js service;
  class src_mcp_server_js service;
  class src_indexer_js service;
  class src_integrate_js service;
  class architecture_html service;
  class src_auditor_js service;
  class tests_workflow_test_js service;
  class src_pagerank_js service;
  class tests_compression_test_js service;
  class src_enrich_js service;
  class install_sh service;
  class tests_pack_test_js service;
  class src_explore_server_js service;
  class tests_fts_test_js service;
  class src_explore_html service;
  class tests_dependency_path_test_js service;
  class tests_audit_test_js service;
  class tests_drift_impact_test_js service;
  class tests_go_rust_test_js service;
  class tests_python_ast_test_js service;
  class tests_smart_json_crusher_test_js service;
  class tests_watch_test_js service;

  subgraph Storage["💾 Storage"]
    subgraph src["📂 src"]
      src_db_js["💾 db.js"]
    end
  end
  class src_db_js storage;

  src_enrich_js -->|"parseFile"| src_parser_js
  src_explore_server_js -->|"CodeDatabase"| src_db_js
  src_explore_server_js -->|"CodeIndexer"| src_indexer_js
  tests_fts_test_js -->|"CodeDatabase"| src_db_js
  tests_fts_test_js -->|"CodeIndexer"| src_indexer_js
  tests_dependency_path_test_js -->|"CodeDatabase"| src_db_js
  tests_dependency_path_test_js -->|"CodeIndexer"| src_indexer_js
  tests_pack_test_js -->|"CodeDatabase"| src_db_js
  tests_pack_test_js -->|"CodeIndexer"| src_indexer_js
  tests_pack_test_js -->|"determineLayer"| src_parser_js
  tests_pack_test_js -->|"generateSkeletonContent"| src_parser_js
  src_cli_js -->|"CodeDatabase"| src_db_js
  src_cli_js -->|"CodeIndexer"| src_indexer_js
  src_cli_js -->|"runMcpServer"| src_mcp_server_js
  src_cli_js -->|"stripComments"| src_parser_js
  src_cli_js -->|"generateSkeletonContent"| src_parser_js
  src_cli_js -->|"auditProject"| src_auditor_js
  src_indexer_js -->|"parseFile"| src_parser_js
  src_indexer_js -->|"determineLayer"| src_parser_js
  src_indexer_js -->|"calculatePageRank"| src_pagerank_js
  src_mcp_server_js -->|"CodeDatabase"| src_db_js
  src_mcp_server_js -->|"CodeIndexer"| src_indexer_js
  src_mcp_server_js -->|"stripComments"| src_parser_js
  src_mcp_server_js -->|"generateSkeletonContent"| src_parser_js
  src_mcp_server_js -->|"compressText"| src_parser_js
  src_mcp_server_js -->|"auditProject"| src_auditor_js
  src_mcp_server_js -->|"loadWorkflow"| src_workflow_js
  src_mcp_server_js -->|"setWorkflowPhase"| src_workflow_js
  src_mcp_server_js -->|"addWorkflowTask"| src_workflow_js
  src_mcp_server_js -->|"toggleWorkflowTask"| src_workflow_js
  src_mcp_server_js -->|"PHASES"| src_workflow_js
  src_mcp_server_js -->|"PHASE_RULES"| src_workflow_js
  tests_audit_test_js -->|"auditProject"| src_auditor_js
  tests_compression_test_js -->|"CodeDatabase"| src_db_js
  tests_compression_test_js -->|"CodeIndexer"| src_indexer_js
  tests_compression_test_js -->|"compressText"| src_parser_js
  tests_drift_impact_test_js -->|"CodeDatabase"| src_db_js
  tests_drift_impact_test_js -->|"CodeIndexer"| src_indexer_js
  tests_go_rust_test_js -->|"parseFile"| src_parser_js
  tests_go_rust_test_js -->|"stripComments"| src_parser_js
  tests_go_rust_test_js -->|"generateSkeletonContent"| src_parser_js
  tests_go_rust_test_js -->|"determineLayer"| src_parser_js
  tests_go_rust_test_js -->|"CodeIndexer"| src_indexer_js
  tests_python_ast_test_js -->|"parseFile"| src_parser_js
  tests_smart_json_crusher_test_js -->|"CodeDatabase"| src_db_js
  tests_smart_json_crusher_test_js -->|"CodeIndexer"| src_indexer_js
  tests_watch_test_js -->|"CodeDatabase"| src_db_js
  tests_watch_test_js -->|"CodeIndexer"| src_indexer_js
  tests_workflow_test_js -->|"loadWorkflow"| src_workflow_js
  tests_workflow_test_js -->|"setWorkflowPhase"| src_workflow_js
  tests_workflow_test_js -->|"addWorkflowTask"| src_workflow_js
  tests_workflow_test_js -->|"toggleWorkflowTask"| src_workflow_js
  tests_workflow_test_js -->|"PHASES"| src_workflow_js
```


## Codebase Map & Symbols (PageRank Ordered)

### [src/workflow.js](file:////Users/phuonglt/Projects/hss-ce/src/workflow.js)
* **Rank:** 1.000 | **Layer:** service
* **Symbols:**
  - `[FUNCTION]` `function getWorkflowFilePath(rootDir)`
  - `[FUNCTION]` `function loadWorkflow(rootDir)`
  - `[FUNCTION]` `function saveWorkflow(rootDir, state)`
  - `[FUNCTION]` `function setWorkflowPhase(rootDir, phase, goals = '')`
  - `[FUNCTION]` `function addWorkflowTask(rootDir, text)`
  - `[FUNCTION]` `function toggleWorkflowTask(rootDir, index, completed)`

### [src/parser.js](file:////Users/phuonglt/Projects/hss-ce/src/parser.js)
* **Rank:** 0.487 | **Layer:** service
* **Symbols:**
  - `[FUNCTION]` `function getLineNumber(content, index)`
  - `[FUNCTION]` `function extractSummary(content, ext)`
  - `[FUNCTION]` `function parseFile(filePath)`
  - `[FUNCTION]` `function walk(node, callback)`
  - `[FUNCTION]` `function parseJS(content, symbols, imports)`
  - `[FUNCTION]` `const getSourceSlice = (start, end) => ...`
  - `[FUNCTION]` `function parseJSRegex(content, symbols, imports)`
  - `[FUNCTION]` `function parsePython(content, symbols, imports)`
  - `[FUNCTION]` `function parseGo(content, symbols, imports)`
  - `[FUNCTION]` `function parseRust(content, symbols, imports)`
  - `[FUNCTION]` `function determineLayer(filePath, symbols = [])`
  - `[FUNCTION]` `function stripComments(content, ext)`
  - `[FUNCTION]` `function generateSkeletonContent(content, ext, symbols = [], summary = null)`
  - `[FUNCTION]` `function parsePythonAST(filePath)`
  - `[FUNCTION]` `function compressText(content, hashKey, ratio = 0.5)`

### [src/mcp-server.js](file:////Users/phuonglt/Projects/hss-ce/src/mcp-server.js)
* **Rank:** 0.408 | **Layer:** service
* **Symbols:**
  - `[FUNCTION]` `const redactSecrets = (content) => ...`
  - `[FUNCTION]` `function compactJsonContent(content, filePath)`
  - `[FUNCTION]` `const crush = (val, depth = 0) => ...`
  - `[FUNCTION]` `async function runMcpServer(dbPath, rootDir)`
  - `[FUNCTION]` `const makeSafeId = (p) => ...`
  - `[FUNCTION]` `const estimateTokens = (str) => ...`
  - `[FUNCTION]` `const estimateTokens = (str) => ...`
  - `[FUNCTION]` `const getRelativePath = (p) => ...`
  - `[FUNCTION]` `const getRelativePath = (p) => ...`

### [src/indexer.js](file:////Users/phuonglt/Projects/hss-ce/src/indexer.js)
* **Rank:** 0.368 | **Layer:** service
* **Symbols:**
  - `[CLASS]` `class CodeIndexer`
  - `[FUNCTION]` `const triggerReindex = () => ...`

### [README.md](file:////Users/phuonglt/Projects/hss-ce/README.md)
* **Rank:** 0.352 | **Layer:** documentation
* No exported symbols.

### [src/db.js](file:////Users/phuonglt/Projects/hss-ce/src/db.js)
* **Rank:** 0.333 | **Layer:** storage
* **Symbols:**
  - `[CLASS]` `class CodeDatabase`

### [src/cli.js](file:////Users/phuonglt/Projects/hss-ce/src/cli.js)
* **Rank:** 0.324 | **Layer:** entrypoint
* **Symbols:**
  - `[FUNCTION]` `const makeSafeId = (p) => ...`
  - `[FUNCTION]` `function compactJsonContent(content, filePath)`
  - `[FUNCTION]` `const crush = (val, depth = 0) => ...`
  - `[FUNCTION]` `function getGroupForPath(filePath)`
  - `[FUNCTION]` `function generateMermaidGraph(deps, isMarkdown = false)`
  - `[FUNCTION]` `function generateLayeredMermaidGraph(deps, map, isMarkdown = false)`
  - `[FUNCTION]` `const getGroupIcon = (groupName) => ...`
  - `[FUNCTION]` `const getNodeIcon = (layer) => ...`
  - `[FUNCTION]` `const renderLayer = (layerId, displayName, files, layerClass) => ...`
  - `[FUNCTION]` `function estimateTokens(str)`
  - `[FUNCTION]` `function redactSecrets(content)`
  - `[FUNCTION]` `function formatCompactMap(map, tokenBudget)`
  - `[FUNCTION]` `const shutdown = async () => ...`
  - `[FUNCTION]` `const getRelativePath = (p) => ...`
  - `[FUNCTION]` `function printUsage()`
  - `[FUNCTION]` `function formatSkeletonMap(map)`

### [package.json](file:////Users/phuonglt/Projects/hss-ce/package.json)
* **Rank:** 0.303 | **Layer:** config
* No exported symbols.

### [src/integrate.js](file:////Users/phuonglt/Projects/hss-ce/src/integrate.js)
* **Rank:** 0.245 | **Layer:** service
* **Symbols:**
  - `[FUNCTION]` `const askQuestion = (query) => ...`
  - `[FUNCTION]` `function ensureDir(dir)`
  - `[FUNCTION]` `function writeOrAppend(filePath, content)`
  - `[FUNCTION]` `function generateAgentRules(targetProject, cliPath)`
  - `[FUNCTION]` `function setupGitHooks(targetProject, cliPath)`
  - `[FUNCTION]` `async function main()`

### [architecture.html](file:////Users/phuonglt/Projects/hss-ce/architecture.html)
* **Rank:** 0.217 | **Layer:** service
* No exported symbols.

### [CODEBASE.md](file:////Users/phuonglt/Projects/hss-ce/CODEBASE.md)
* **Rank:** 0.199 | **Layer:** documentation
* No exported symbols.

### [src/auditor.js](file:////Users/phuonglt/Projects/hss-ce/src/auditor.js)
* **Rank:** 0.117 | **Layer:** service
* **Symbols:**
  - `[FUNCTION]` `function auditProject(db, rootDir)`
  - `[FUNCTION]` `const scanDir = (dir) => ...`

### [.aider.instructions.md](file:////Users/phuonglt/Projects/hss-ce/.aider.instructions.md)
* **Rank:** 0.083 | **Layer:** documentation
* No exported symbols.

### [CLAUDE.md](file:////Users/phuonglt/Projects/hss-ce/CLAUDE.md)
* **Rank:** 0.083 | **Layer:** documentation
* No exported symbols.

### [tests/workflow.test.js](file:////Users/phuonglt/Projects/hss-ce/tests/workflow.test.js)
* **Rank:** 0.083 | **Layer:** service
* No exported symbols.

### [src/pagerank.js](file:////Users/phuonglt/Projects/hss-ce/src/pagerank.js)
* **Rank:** 0.028 | **Layer:** service
* **Symbols:**
  - `[FUNCTION]` `function calculatePageRank(files, dependencies, iterations = 20, d = 0.85, personalization = null, gitWeights = null)`

### [tests/compression.test.js](file:////Users/phuonglt/Projects/hss-ce/tests/compression.test.js)
* **Rank:** 0.020 | **Layer:** service
* No exported symbols.

### [src/enrich.js](file:////Users/phuonglt/Projects/hss-ce/src/enrich.js)
* **Rank:** 0.017 | **Layer:** service
* **Symbols:**
  - `[FUNCTION]` `function enrichCodebase(db, rootDir, apiKey, force = false)`

### [install.sh](file:////Users/phuonglt/Projects/hss-ce/install.sh)
* **Rank:** 0.017 | **Layer:** service
* No exported symbols.

### [package-lock.json](file:////Users/phuonglt/Projects/hss-ce/package-lock.json)
* **Rank:** 0.017 | **Layer:** config
* No exported symbols.

### [tests/pack.test.js](file:////Users/phuonglt/Projects/hss-ce/tests/pack.test.js)
* **Rank:** 0.017 | **Layer:** service
* **Symbols:**
  - `[FUNCTION]` `function testFunc(a, b)`
  - `[CLASS]` `class Calculator`
  - `[FUNCTION]` `function testFunc(a, b)`
  - `[CLASS]` `class Calculator`
  - `[FUNCTION]` `function testFunc(a, b)`
  - `[CLASS]` `class Calculator`
  - `[CLASS]` `class body`
  - `[CLASS]` `class MyClass`
  - `[CLASS]` `class MyClass`
  - `[CLASS]` `class MyClass`
  - `[CLASS]` `class body`
  - `[FUNCTION]` `function foo()`
  - `[FUNCTION]` `function foo()`
  - `[FUNCTION]` `const estimateTokens = (str) => ...`
  - `[FUNCTION]` `const generateBlock = (fileContent, skeletonMode) => ...`
  - `[FUNCTION]` `function foo()`

### [src/explore-server.js](file:////Users/phuonglt/Projects/hss-ce/src/explore-server.js)
* **Rank:** 0.014 | **Layer:** service
* **Symbols:**
  - `[FUNCTION]` `function runExploreServer(dbPath, rootDir, port = 3000)`
  - `[FUNCTION]` `const makeSafeId = (p) => ...`

### [tests/fts.test.js](file:////Users/phuonglt/Projects/hss-ce/tests/fts.test.js)
* **Rank:** 0.014 | **Layer:** service
* **Symbols:**
  - `[FUNCTION]` `function calculateTotal(price, tax)`
  - `[FUNCTION]` `function analyzeCodebase()`

### [src/explore.html](file:////Users/phuonglt/Projects/hss-ce/src/explore.html)
* **Rank:** 0.014 | **Layer:** service
* No exported symbols.

### [tests/dependency_path.test.js](file:////Users/phuonglt/Projects/hss-ce/tests/dependency_path.test.js)
* **Rank:** 0.014 | **Layer:** service
* **Symbols:**
  - `[FUNCTION]` `function funA()`
  - `[FUNCTION]` `function funB()`
  - `[FUNCTION]` `function funC()`

### [tests/audit.test.js](file:////Users/phuonglt/Projects/hss-ce/tests/audit.test.js)
* **Rank:** 0.014 | **Layer:** service
* No exported symbols.

### [tests/drift_impact.test.js](file:////Users/phuonglt/Projects/hss-ce/tests/drift_impact.test.js)
* **Rank:** 0.014 | **Layer:** service
* No exported symbols.

### [tests/go_rust.test.js](file:////Users/phuonglt/Projects/hss-ce/tests/go_rust.test.js)
* **Rank:** 0.014 | **Layer:** service
* **Symbols:**
  - `[CLASS]` `class MockDatabase`

### [tests/python_ast.test.js](file:////Users/phuonglt/Projects/hss-ce/tests/python_ast.test.js)
* **Rank:** 0.014 | **Layer:** service
* No exported symbols.

### [tests/smart_json_crusher.test.js](file:////Users/phuonglt/Projects/hss-ce/tests/smart_json_crusher.test.js)
* **Rank:** 0.014 | **Layer:** service
* No exported symbols.

### [tests/watch.test.js](file:////Users/phuonglt/Projects/hss-ce/tests/watch.test.js)
* **Rank:** 0.014 | **Layer:** service
* **Symbols:**
  - `[FUNCTION]` `const onSync = () => ...`

### [.agents/rules/hss-ce.md](file:////Users/phuonglt/Projects/hss-ce/.agents/rules/hss-ce.md)
* **Rank:** 0.008 | **Layer:** documentation
* No exported symbols.

### [.agents/workflows/hss-ce.md](file:////Users/phuonglt/Projects/hss-ce/.agents/workflows/hss-ce.md)
* **Rank:** 0.008 | **Layer:** documentation
* No exported symbols.



## How to Run

### 1. Build Index
```bash
node src/cli.js index .
```

### 2. Run MCP Server
```bash
node src/cli.js mcp .
```
