
# HSS-CE instructions for Claude Code

## Core Developer Rules
- **Think Before Coding**: State assumptions, push back on overcomplication.
- **Simplicity First**: Write minimal code. Clean up imports/variables/functions that your changes make unused.
- **Surgical Changes**: Touch only what you must. Match existing style.

## Stateful SDLC Workflows
- The project maintains an active SDLC workflow state.
- Run `npx hss-ce workflow . status` or use MCP tools like `workflow_status` to see current phase guidelines and checklist.
- Respect phase constraints.
- Do not write code in DEFINE/PLAN phases.
- Update and check off checklist items using `npx hss-ce workflow . check <idx> true` as they are completed.

## Tool-First Guidelines
- Use the HSS-CE MCP server tools (including `get_onboarding_tour`) to search and gather structural context for functions/classes.
- To understand the project structure, run the onboarding tour: `npx hss-ce tour .`
- Keep the index updated: `npx hss-ce index .` after edits.
- Use `npx hss-ce map .` for structural visualization of codebase.
