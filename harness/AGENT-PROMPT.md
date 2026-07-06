# HSS-CE Parity Harness — Cursor Agent / Automation Prompt

Use this prompt for **Cursor Automations**, **Cloud Agent**, or **`/loop`** until `harness/parity-state.json` shows all `mvp_phases` as `done`.

## Repo scope

- **Only** edit `docs/codebase/hss-ce` (or standalone `Phuong38/hss-ce` on branch `feature/riva-full-parity-plan`)
- **hss-ce repo** for Phases 0–9; **nrivia** for Phase 10 adapter (done)
- Read plan: `docs/RIVA-FULL-PARITY-PLAN.md`
- Update state: `harness/parity-state.json` after each phase
- Append notes: `_riva-output/riva-full-parity-plan/implementation-notes.md` (in parent nrivia workspace if present)

## Per-run workflow

1. Read `harness/parity-state.json` → pick `next_phase`
2. Implement **one phase only** (smallest correct diff)
3. Add/update unit tests; run `npm test` (Node ≥22)
4. Run `node src/cli.js bench . run` — must not regress cold index badly
5. Mark phase `done` in `parity-state.json`, set `next_phase`
6. Stop — next automation tick continues

## Phase checklist

| Phase | Deliverables |
|-------|----------------|
| phase_4 | `doc-extractor.js`, migration, `ingest-docs` stub, MCP `get_doc_index` |
| phase_5 | cross-ref builder, `query_feature_context` MCP, `riva-export` on-demand |
| phase_1 | edge confidence on `dependencies` (1.0/0.9/0.7) — **next after MVP** |
| phase_6 | `--semantic` background only; default off |
| phase_7 | lazy tree-sitter grammars |
| phase_8 | directory communities + `trace_flow` on-demand |
| phase_10 | **blocked** until MVP DoD |

## Anti-patterns (hard stop)

- No eager blast-radius precompute for all nodes
- No embedding at default index time
- No writing 9 markdown files on every `index()`
- No loading 14 tree-sitter grammars when repo is JS-only

## Test gate

```bash
export PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH"
cd docs/codebase/hss-ce   # or repo root
npm test
```

## Cursor Automation (Agents Window)

Trigger: **cron weekdays 9am** or **manual**  
Repo: `Phuong38/hss-ce` branch `feature/riva-full-parity-plan`  
Instructions: paste this file + "Execute next_phase from parity-state.json"
