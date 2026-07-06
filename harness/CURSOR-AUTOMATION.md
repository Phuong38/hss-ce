# Cursor Automation — HSS-CE RIVA Parity (draft)

> **Mở trong Cursor Agents Window** (Cmd/Ctrl+Shift+P → Automations) để tạo automation từ draft này. Session IDE thường không có `cursor-app-control` MCP.

## Automation config

| Field | Value |
|-------|--------|
| **Name** | HSS-CE Parity — next phase |
| **Trigger** | Manual, hoặc Cron `0 9 * * 1-5` |
| **Repository** | `Phuong38/hss-ce` |
| **Branch** | `feature/riva-full-parity-plan` |
| **Model** | Auto (hoặc Composer) |

## Instructions (paste vào automation)

```
You are implementing docs/RIVA-FULL-PARITY-PLAN.md for HSS-CE.

1. Read harness/parity-state.json — work ONLY on next_phase (one phase per run).
2. Read harness/AGENT-PROMPT.md for anti-patterns and gates.
3. Implement the phase; run: bash harness/run-next-phase.sh
4. Update harness/parity-state.json (mark done, set next_phase).
5. Stop after one phase — do not batch multiple phases.

Scope: docs/codebase/hss-ce only. Do NOT edit nrivia until phase_10 unblocked.
Node >= 22 required.
```

## Remaining phases (after MVP facets)

1. **phase_1** — edge confidence on dependencies (1.0 / 0.9 / 0.7)
2. **phase_6** — `--semantic` opt-in background search
3. **phase_7** — lazy Tree-sitter grammars
4. **phase_8** — directory communities + `trace_flow` on-demand
5. **phase_10** — Riva adapter in nrivia (blocked until explicit unlock)

## Local loop (không cần Automation)

```bash
cd docs/codebase/hss-ce
# Paste harness/AGENT-PROMPT.md vào agent chat, hoặc:
/loop 30m "Continue RIVA parity: read harness/parity-state.json next_phase"
```
