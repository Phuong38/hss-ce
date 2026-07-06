# CP3 Snapshot Deprecation — riva-graph vs HSS-CE

When `context_engine: hss-ce` in `riva-engine-mode.yaml`:

| Legacy (riva-graph) | Replacement (HSS-CE) |
|---------------------|----------------------|
| `riva-graph snapshot` | `hss-ce snapshot <tag> --checkpoint=pre-cp3\|post-cp3` |
| `riva-graph diff` | `hss-ce diff --from --to` |
| `riva-graph impact` | MCP `get_change_impact` |
| `riva-graph query` | MCP `query_feature_context` |

**Task shims:** `build-riva-graph.md` has Phase 10 deprecation banner — skip when `context_engine: hss-ce`.

**Extension:** `packages/riva-graph` (if present in Extension bundle) is optional when HSS-CE is the context engine; brownfield CP3 uses SQLite snapshots only.

**No change:** `packages/mcp-brownfield` baseline/verify tasks.
