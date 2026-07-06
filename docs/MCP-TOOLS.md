# HSS-CE MCP Tools — Riva Parity Contract

**Engine:** HSS-CE MCP server (`node src/cli.js mcp <path>`)  
**Transport:** stdio  
**Database:** `.hss-ce/graph.db`

## Core (structural)

| Tool | Purpose | Riva equivalent |
|------|---------|-----------------|
| `get_skeleton` | PageRank file/symbol map | riva-context skeleton |
| `get_definition` | Symbol location | code-index lookup |
| `get_callers` | Reverse dependencies | graph upstream |
| `get_change_impact` | Blast radius (on-demand, cached) | riva-graph `impact` |
| `get_dependency_path` | Import chain A→B | flow-index |
| `search_symbols` | Fuzzy symbol search | function-index |
| `search_code` | FTS5 full-text | chunk keyword |
| `search_hybrid` | FTS + semantic RRF | riva-graph hybrid (opt-in) |

## Facets (SQLite — single index pass)

| Tool | Tables |
|------|--------|
| `get_routes` | `api_endpoints` |
| `get_schema` | `schema_tables`, `schema_columns` |
| `get_ui_screens` | `ui_screens` |
| `get_ui_navigation` | `ui_navigation` |
| `get_doc_index` | `doc_sections`, `doc_requirements` |
| `query_feature_context` | entities + facets + gaps (CP1) |

## Brownfield CP3

| Tool | CLI equivalent |
|------|----------------|
| `create_snapshot` | `hss-ce snapshot <tag> [--checkpoint=pre-cp3\|post-cp3]` |
| `diff_snapshots` | `hss-ce diff --from <tag> --to <tag> [--output=file.md]` |

### CP3 brownfield workflow (HSS-CE replaces riva-graph snapshot)

```bash
# 1. Baseline before CP3 code generation
node src/cli.js index <codebase> --force
node src/cli.js snapshot <codebase> pre-cp3-<feature-slug> --checkpoint=pre-cp3

# 2. After CP3 implementation + reindex
node src/cli.js index <codebase> --git
node src/cli.js snapshot <codebase> post-cp3-<feature-slug> --checkpoint=post-cp3

# 3. Diff report
node src/cli.js diff <codebase> --from=pre-cp3-<feature-slug> --to=post-cp3-<feature-slug> --output=cp3-diff.md
```

From nrivia root with `hss_ce_snapshot_cp3: true`:

```bash
HSS_CE_SNAPSHOT=1 HSS_CE_SNAPSHOT_TAG=pre-cp3-my-feature ./scripts/hss-ce-pre-cp1.sh
```

## Lazy graph intel (Phase 7–8)

| Tool | Notes |
|------|-------|
| `get_parse_manifest` | Lazy tree-sitter grammars loaded |
| `get_communities` | Directory heuristic communities |
| `trace_flow` | On-demand BFS (not precomputed) |

## Riva workflow integration

```bash
# Pre-CP1 (from nrivia root)
./scripts/hss-ce-pre-cp1.sh

# Or manually
cd docs/codebase/hss-ce
node src/cli.js index . --git
node src/cli.js riva-rag-export . --riva-root=/path/to/nrivia
```

Set in `src/riva/engine/riva-engine-mode.yaml`:
```yaml
context_engine: hss-ce
hss_ce_codebase_path: "docs/codebase/hss-ce"
```

## Anti-patterns

- Do not read entire `code-index.md` when MCP `query_feature_context` suffices
- Do not enable `riva_graph_precompute` alongside `context_engine: hss-ce`
- Semantic search: `index --semantic` only when needed (background OK)
