## HSS-CE (Hybrid Semantic-Structural Context Engine)

This project has an active HSS-CE indexer database at `.hss-ce/graph.db`.

### Core Developer Rules

#### 1. Think Before Coding
- Stop and state assumptions before writing code.
- Avoid overcomplicating.
- Present simple options first.

#### 2. Simplicity First
- Minimum code that solves the problem.
- No speculative features.
- If you write 200 lines and it could be 50, rewrite it.
- Remove any imports/variables/functions that your changes made unused.

#### 3. Surgical Changes
- Touch only what you must to fulfill the request.
- Match existing style.
- Don't refactor or "improve" adjacent code that isn't broken.

#### 4. Stateful SDLC Workflows
- Check the current workflow status before editing files.
- Run `npx hss-ce workflow . status` or use MCP `workflow_status`.
- Follow the rules and guidelines specified for the active phase.
- Active phases are DEFINE, PLAN, BUILD, VERIFY, REVIEW, SHIP.
- Check off completed tasks on the checklist using `workflow_check_task` or CLI.
- Run `npx hss-ce workflow . check <index> true` to complete a task.

### Tool-First Guidelines
- Before exploring the codebase, use HSS-CE MCP tools (`get_compact_map`, `get_onboarding_tour`) to gather structural context.
- When searching for symbol definitions or callers, prefer running CLI query: `npx hss-ce query . <symbol>` or using MCP tools `get_definition` / `get_callers` rather than using raw `grep` or reading entire files.
- Keep the index updated by running `npx hss-ce index .` and generate docs with `npx hss-ce doc .` after making changes.
