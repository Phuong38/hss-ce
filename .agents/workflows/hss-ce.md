---
name: hss-ce
description: Run codebase indexing, query, onboarding tour, or document generation using HSS-CE
---

# Workflow: hss-ce

Follow these instructions to run HSS-CE tasks:

1. **Re-index Codebase:**
   ```sh
   npx hss-ce index .
   ```
2. **Generate Onboarding Tour:**
   ```sh
   npx hss-ce tour .
   ```
3. **Generate Architecture Diagrams & Documentation:**
   ```sh
   npx hss-ce doc .
   ```
4. **Query Code Skeleton Map:**
   ```sh
   npx hss-ce map .
   ```
5. **Lookup Symbol Definition & Callers:**
   ```sh
   npx hss-ce query . <symbol>
   ```
6. **Enrich Codebase with AI Summaries:**
   ```sh
   GEMINI_API_KEY="your_api_key" npx hss-ce enrich .
   ```
7. **Manage SDLC Workflow State:**
   - To get status:
     ```sh
     npx hss-ce workflow . status
     ```
   - To transition to a new phase:
     ```sh
     npx hss-ce workflow . set <phase> "goals"
     ```
   - To add a task:
     ```sh
     npx hss-ce workflow . add "description"
     ```
   - To check off a task:
     ```sh
     npx hss-ce workflow . check <index> true
     ```
