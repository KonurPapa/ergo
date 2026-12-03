---
name: critical-customer-simulation
description: >-
  Simulates a 1-week trial across 20 (or N) diverse, highly critical prospective customers
  grounded in the current codebase, scores the product 0-10 per customer, details exact
  friction points and Path-to-10 requirements, and compiles a prioritized engineering action plan.
  Use when the user asks to simulate critical customers, run a persona stress-test, evaluate
  product-market fit/willingness to pay, or re-run the customer simulation after product changes.
---

# Critical Customer 1-Week Simulation

Evaluate the current state of the application through the eyes of skeptical, demanding prospective customers across many industries and technical skill levels, then turn every friction point into a concrete, file-referenced engineering roadmap.

## Inputs & Defaults

Accept optional overrides from the user prompt; otherwise use these defaults:
- **Customer Count (`N`):** `20`
- **Trial Duration:** `7 days` (1 simulated workweek)
- **Output Document:** `docs/CUSTOMER_SIMULATION_ACTION_PLAN.md` (or a dated file such as `docs/CUSTOMER_SIMULATION_ACTION_PLAN_YYYY-MM-DD.md` if comparing against an earlier baseline)
- **Focus Segments:** If the user specifies particular roles (e.g., "focus on enterprise teams" or "re-test after P0 fixes"), weight the cohort accordingly while preserving critical skepticism.

For the persona diversity matrix, 0–10 scoring rubric, and report template, read [persona-archetypes-and-rubric.md](./references/persona-archetypes-and-rubric.md).

## Procedure

### 1. Ground Truth Codebase Audit (Mandatory First Step)
Never evaluate from memory or outdated marketing docs. Inspect the live codebase before simulating any customer:
1. Check recent changes (`git log -n 15 --oneline` or `git status`) to see what shipped since any prior simulation.
2. Inspect key user-facing flows directly in source:
   - **Onboarding & Setup:** `src/components/OnboardingScreen.tsx`, `src/components/LocalModelSetup.tsx`, `src/hooks/useBridgeHealth.ts`
   - **Task Workspace & Planning:** `src/components/TaskPane.tsx`, `src/components/KanbanBoard.tsx`, `src/components/BriefPane.tsx`, `src/components/HumanAiAssistantModal.tsx`
   - **Execution, Models & Cost:** `src/lib/agentPipeline/` (`manager.ts`, `autoRouter.ts`, `escalation.ts`, `steeringQueue.ts`, `verifier.ts`), `src/components/BvTokenCounterCard.tsx`, `src/lib/localModel/decisions.ts`
   - **Code/Doc Indexing & Memory:** `src/lib/codeIndex/codeIndex.ts`, `src/lib/memory/memoryStore.ts`, `src/hooks/useWorkspaceMemorySync.ts`
   - **Diffs, Previews, Scheduling & Git:** `src/components/VisualDiffModal.tsx`, `src/components/LivePreviewPane.tsx`, `src/lib/taskScheduler.ts`, `bridge/ideGit.ts`, `bridge/preview.ts`
   - **Integrations, Auth & Security:** `src/components/McpHubModal.tsx`, `src/components/OAuthConnectModal.tsx`, `src/lib/mcpClient.ts`, `bridge/plugins.ts`, `src/lib/storageManager.ts`
3. Record **verified strengths** and **verified gaps/bugs** with exact file paths and symbol names. Compare `README.md` / `docs/` claims against actual code behavior to catch expectation mismatches.

### 2. Construct the Critical Customer Cohort
Build `N` distinct customers using [persona-archetypes-and-rubric.md](./references/persona-archetypes-and-rubric.md):
- Mix **developer power users** (CLI/Vim purists, frontend, SRE, security, data/ML, firmware, QA), **semi-technical builders** (indie game dev, RevOps, solo founder, DevRel), and **non-technical professionals** (PM, UX designer, legal, finance, marketing, educator, academic).
- Ensure **critical mindsets** are strongly represented:
  - Reluctant evaluators forced by a manager/peer to try it
  - Price-sensitive/anti-subscription users who refuse to pay unless it clearly beats plain ChatGPT/Claude/Gemini/Cursor
  - Security/privacy skeptics who inspect local storage, network calls, and permissions
  - Impatient professionals who quit if Day 1 setup exceeds 10–15 minutes
- Name the exact **Primary Comparison Tool** each customer benchmarks the product against.

### 3. Simulate the 7-Day Trial & Score Each Customer
For every customer, simulate realistic day-by-day usage (`Day 1` onboarding → `Day 2–3` primary workflow → `Day 4–5` edge cases, cost, integrations, or collaboration → `Day 6–7` ROI verdict):
1. **Stay strictly honest:** Do not inflate scores. If a customer hits a Day 1 setup blocker, missing file parser, or security red flag, reflect it in a low score (1–4). Give 7–9 only when the product genuinely outperforms plain AI models on their workflow.
2. **Cite concrete mechanisms:** Every praise or complaint must reference real observed behavior (e.g., `CHUNK_LINES = 30`, browser-tab-only `taskScheduler.ts`, plaintext `secrets.json`, `VisualDiffModal` missing hunk-level discard, `LivePreviewPane` dev-server console gap).
3. **Apply the 0–10 Rubric:**
   - `0`: Unusable / fatal blocker; uninstalled immediately.
   - `1–3`: Severe blocker or missing core workflow; rejects tool.
   - `4–6`: Promising idea, blocked from conversion by friction, missing integrations, or cost uncertainty.
   - `7–8`: Strong value and beats plain AI chat, with specific missing pieces preventing a 10.
   - `9–10`: Unquestionable daily driver worth a monthly subscription.
4. **State the Subscription Verdict** (`Yes`, `Maybe`, `No` + price sensitivity) and list the exact **Path to 10/10** items.

### 4. Assemble the Actionable Implementation Plan
Aggregate all `N` trial reports into a prioritized engineering plan:
1. **Cluster Friction Points** by frequency across personas (e.g., `13/20 customers hit X`).
2. **Prioritize into `P0` → `P3` Tiers** based on score lift, conversion impact, and trust/safety severity.
3. For each action item, specify:
   - **Customers Unblocked** (with estimated score lift, e.g., `Marcus 5→8`)
   - **Current Defect** (grounded in exact files)
   - **Implementation Spec** (concrete, verifiable engineering changes)
   - **Target Files**
4. Include an **Executive Scoreboard** (mean, median, willingness-to-pay %, milestone projections).

### 5. Write & Verify Output
1. Write the full report to the target document path (default: `docs/CUSTOMER_SIMULATION_ACTION_PLAN.md`).
2. Verify every file path and key symbol cited in the document exists in the repository (e.g., via a quick shell existence check).
3. Summarize the scoreboard, top friction clusters, and P0 priorities concisely for the user with a clickable link to the saved document.
