# Ergo: 20-Customer Critical 1-Week Simulation & Actionable Implementation Plan (2026-11-29)

> **Methodology:** Twenty skeptical, demanding prospective customers across software engineering, infrastructure, data/ML, design, product, legal, finance, marketing, academia, hardware, security, operations, and education trialed Ergo's current codebase (`src/`, `bridge/`, `desktop/`, `tests/`) for a simulated 7-day workweek. Every strength, bug, and friction point below was verified directly in source files and test runs (`tsc -b && vite build`, `oxlint`, and `tests/*.test.ts`).
>
> **Delta vs. Earlier Baseline ([`docs/CUSTOMER_SIMULATION_ACTION_PLAN.md`](./CUSTOMER_SIMULATION_ACTION_PLAN.md)):** Significant infrastructure landed in the working tree—AES-256-GCM / `safeStorage` `secretsVault.ts`, `docParser.ts` (`.pdf`, `.docx`, `.xlsx`, `.csv`), `astChunker.ts` + `.ipynb` + `.ergoignore` + `gamedev` presets, ephemeral Git worktrees + hunk revert + PR creation in `ideGit.ts`, `handleDevServerProxy` console capture, `estimateTaskCost` + `activeCostCapUsd` mid-run pause, `projectExport.ts` (ZIP/CSV/HTML), `airGap.ts` + role-adaptive onboarding, and `externalMcp.ts` PKCE + Linear/Jira/Figma/GSheets. This re-simulation evaluates what actually works end-to-end vs. remaining wiring bugs, security holes, and stubbed integrations.
>
> **Scoring Scale (`0–10`):**
> - **0:** Hard abandon; could not install or hit a fatal blocker on Day 1–2.
> - **1–2:** Broken for role; core file types, security requirements, or primary workflows unsupported.
> - **3–4:** Too much friction; table-stakes integrations, reliability, or UX clarity fall well short of daily tools.
> - **5–6:** Promising / fence-sitter; useful in pockets, but key gaps block conversion or payment.
> - **7–8:** Strong fit (near-convert); beats plain LLM chat on structure/context, with 2–3 clear blockers keeping it from 10.
> - **9–10:** Must-have / paid advocate; unequivocally worth a monthly subscription.

---

## 1. Executive Summary & Scoreboard

- **Sample Size:** 20 critical prospective customers
- **Mean Score:** **5.60 / 10** (up from `4.95 / 10` in prior baseline) | **Median Score:** **5.5 / 10**
- **Willingness to Pay Today:** **5 / 20 (25%)** would pay monthly today (`Yes`); **5 / 20 (25%)** are borderline (`Maybe` / `Not yet`); **10 / 20 (50%)** reject Ergo (`No`) due to security/policy gaps, stubbed SaaS MCP tools, non-headless scheduling, or missing team/collaboration features.

| # | Customer | Field / Role | Mindset | Score | Pay Today? | Primary Comparison |
|:-:|:---|:---|:---|:---:|:---:|:---|
| 1 | **Marcus Vance** | Principal Backend & Distributed Systems | Neovim/tmux/CLI purist | **6/10** | Maybe | Neovim + Claude Code CLI |
| 2 | **Priya Nair** | Staff Frontend & Design Systems | DX & visual polish critic | **8/10** | Yes | Cursor + Vite DevTools |
| 3 | **Devon Kowalski** | Indie Game Dev (Godot / HTML5) | Solo creator, budget-conscious | **8/10** | Yes (if \$10–15) | Plain Claude + Godot |
| 4 | **Elena Rostova** | Staff SRE / DevOps / Platform | Skeptical evaluator (VP mandate) | **4/10** | No | Terminal + Git + Terraform |
| 5 | **Toby Chen** | CS Grad Student & TA | Strict \$0/mo budget | **5/10** | No (\$0 max) | Free Gemini/Ollama + VS Code |
| 6 | **Nadia Al-Mansoor** | Senior B2B Product Manager | Skeptical non-dev (forced trial) | **4/10** | No | Notion AI + Linear + ChatGPT |
| 7 | **Gabriel Morales** | Data Scientist / ML Engineer | Notebook & data skeptic | **6/10** | Maybe | VS Code + Jupyter + Claude |
| 8 | **Hannah Lindqvist** | UX/UI Designer & Prototyper | Visual non-coder, CLI-phobic | **5/10** | No | Figma Make + v0 + ChatGPT |
| 9 | **Victor Okafor** | Boutique Web Agency Founder | Margin & multi-client focused | **6/10** | Not yet | Linear + Cursor + Slack |
| 10 | **Claire Beaumont** | Corporate Legal Counsel | Strict privacy & compliance | **3/10** | No | Word + Harvey / CoCounsel |
| 11 | **Samir Patel** | FP&A / Financial Analyst | Spreadsheet purist, stingy | **4/10** | No | Excel + Copilot / Claude |
| 12 | **Rachel Kim** | Growth Marketing Lead | Time-crunched, non-dev | **5/10** | No | ChatGPT Plus + Notion |
| 13 | **Dr. Owen Gallagher** | Computational Biologist | Academic, mixed R/Python/LaTeX | **6/10** | Maybe | RStudio + Overleaf + Claude |
| 14 | **Keiko Takahashi** | Embedded Firmware Engineer | Air-gapped / C++ / hardware critic | **5/10** | No | CLion + Local LLM + GDB |
| 15 | **Liam O'Connor** | Staff QA / SDET Lead | Determinism & CI/CD stickler | **7/10** | Yes (Team) | Playwright + GitHub Copilot |
| 16 | **Sofia Mendoza** | Technical Docs & DevRel Lead | Docs-as-code perfectionist | **8/10** | Yes | VS Code + Mintlify + Claude |
| 17 | **Andre Baptiste** | RevOps & CRM Ops Manager | Semi-technical ops skeptic | **5/10** | No | Zapier + n8n + ChatGPT |
| 18 | **Maya Lin** | Solo Bootstrap SaaS Founder | Unit-economics & speed obsessed | **7/10** | Yes | Cursor + Claude Code |
| 19 | **Greg Holloway** | AppSec / Security Auditor | Adversarial security skeptic | **4/10** | No | Semgrep + CLI + Manual Audit |
| 20 | **Danielle Brooks** | Online Course Creator & Educator | Non-dev creator, budget-conscious | **6/10** | Maybe | Notion + ChatGPT + Loom |

### Top Friction Clusters (Frequency Across 20 Customers)

1. **No Bridge Bearer Token Auth & Localhost/Secret Guard Bypass (8/20 customers):** `guardBridgeRequest` / `checkBridgeAccess` in `bridge/plugins.ts` enforces Origin/Host/loopback/`sec-fetch-site` without a per-session Bearer token, leaving `/api/secrets`, `/api/cli/execute`, `/api/mcp/tools/call`, and `/api/pty` exposed to any local process. Meanwhile, `toolExecutor.ts` never calls `isBlockedSecretPath` and auto-approves `cat`, `head`, `tail`, `grep`, `printenv` in `ARGS_SAFE_COMMANDS` (`run_command("cat .env")` runs without prompt).
2. **Stubbed SaaS MCP Execution & Manual OAuth Client ID Friction (9/20 customers):** `OAuthConnectModal.tsx` labels the tab `"1-Click Sign In (Recommended)"`, yet only GitHub has 1-click Device Flow; Linear, Jira, Figma, GCal, and GSheets require users to register their own OAuth app and paste a `Client ID`. Worse, `mcp-gcal`, `mcp-slack`, `mcp-notion`, and `mcp-salesforce` verify/accept tokens in `bridge/externalMcp.ts` but have **no tool execution handlers**—falling through to the stub fallback in `bridge/plugins.ts`.
3. **Worker `costUsd` Dropped & Batch/Continuation Caps Bypassed (8/20 customers):** `src/lib/agentPipeline/manager.ts` omits `costUsd` when folding `workerUsage` into `ctx.usage`, wiping worker USD spend from persisted `task.totalUsage`, `ProjectUsagePanel.tsx`, and `batchBudgetRef.spentUsd`. `continuation.ts` omits `activeCostCapUsd`/`checkSpendCap`, `index.ts` ignores `baseUsage.costUsd` on resume, and `App.tsx` skips `batchBudgetRef` in `parallel` mode.
4. **Zero Team Collaboration, Cloud Sync, or Multi-Client Rollups (8/20 customers):** `MemoryStore` (`src/lib/memory/memoryStore.ts`) and workspace state are strictly single-user local disk, with no team boards, shared memory, or multi-client agency billing rollups.
5. **Non-Headless Scheduler Execution (6/20 customers):** `bridge/scheduler.ts` persists schedules and marks overdue jobs `'due'` on a 30s ticker, but **never executes tasks headlessly**—execution still depends on `src/App.tsx` polling `/api/schedules` every 15s in an open browser/Electron window.
6. **Air-Gap Mode & Verifier Write-Scope Leaks (5/20 customers):** `isAirGapMode()` is enforced in `llmClient.ts` and `providerLoop.ts`, but bypassed in `localModel/client.ts` (`installLocalModel`), `aiProviders.ts` (`executeCliHeadless`), `cliRunClient.ts`, `mcpClient.ts`, and `bridge/plugins.ts` (`/api/mcp/tools/call`). Separately, `verifier.ts` and `manager.ts` pass `readOnly: false, allowedWritePaths: []`, which `toolExecutor.ts` treats as *allowing* all writes.
7. **Cold-Start Setup, No Hosted Trial Credits & Test Runner Friction (6/20 customers):** Non-devs still face Bridge + BYOK/CLI setup (`OnboardingScreen.tsx`), `$0` evaluators lack hosted trial credits, and `package.json` lacks a `"test"` script (`npx tsx --test tests/*.test.ts` fails on 4 files without `--import ./scripts/compaction-bench/raw-loader.mjs` due to `.md` imports).
8. **Split-View Hunk Revert, Visual Diff & Direct PDF Export Gaps (6/20 customers):** `VisualDiffModal.tsx` supports hunk-level revert only in Unified view (not Split view) and has no image/screenshot diffing; `ExportProjectModal.tsx` exports ZIP/CSV/HTML but has no direct PDF export or in-app Print button.
9. **Mid-Run Pause Blindspot in Manager Loops & CLI Sessions (4/20 customers):** `managerProviderBase.beforeRound` (`manager.ts`) omits `waitIfPaused`, so Pause does not halt Solo/Decompose/Verify LLM rounds; `RunTimelineView.tsx` lacks Pause/Steer controls, and `AgentLiveStatus.tsx` hides them during PTY sessions.
10. **Structural AST Chunking Lacks Call-Graph & `codeIndex.ts` Context Budget Mismatch (4/20 customers):** `astChunker.ts` improves function/class boundaries and `.ipynb` extraction, but `probeTreeSitterGrammar` is optional without bundled `.wasm` grammars, `codeIndex.ts` still computes search context with `CHUNK_LINES = 30`, and `!` negation rules in `.ergoignore` are skipped.

---

## 2. Simulated 1-Week Critical Customer Trials

### 1. Marcus Vance — Principal Backend & Distributed Systems Engineer
- **Mindset:** Neovim, tmux, and `claude` CLI purist; hates sluggish wrappers that hide git state or mangle context.
- **Week Log:**
  - *Day 1:* Started Bridge via `npm run bridge`, linked Go + Rust monorepo. Appreciated `TODO.md` remaining plain Markdown editable in Neovim.
  - *Day 2–3:* Ran a multi-package gRPC refactor. `astChunker.ts` kept Go structs and methods intact up to 150 lines instead of arbitrary 30-line slices, noticeably reducing wasted `read_file` turns.
  - *Day 4–5:* Ran two tasks in parallel via `BatchRunModal.tsx` with `createRunWorktree` enabled in `bridge/ideGit.ts`—no more live working-tree collisions! Used `VisualDiffModal.tsx` Unified view to revert one unwanted hunk (`revertRunHunk`) and opened a GitHub PR via `commitAndCreatePr`.
  - *Day 6–7:* Checked `ProjectUsagePanel.tsx` and noticed worker costs from fan-out runs were missing (`$0.00` or partial) because `manager.ts` drops `costUsd` from `workerUsage`. Also caught `verifier.ts` modifying a file when it should only verify.
- **Final Score:** **6 / 10** | **Pay Monthly?** **Maybe**
- **Exact Friction Points:**
  1. `src/lib/agentPipeline/manager.ts` (`L974-981`, `L1187-1193`) omits `costUsd` when adding `workerUsage` into `ctx.usage`, erasing worker USD spend once the run finishes.
  2. `src/lib/agentPipeline/verifier.ts` (`L51`) and `manager.ts` (`L1100`) pass `readOnly: false, allowedWritePaths: []`, which `toolExecutor.ts` (`L686-690`) treats as unrestricted write access.
  3. `src/lib/codeIndex/codeIndex.ts` (`L682`) still uses `CHUNK_LINES = 30` for search context calculation, and `astChunker.ts` has no cross-file LSP/call-graph lookup.
  4. `VisualDiffModal.tsx` (`L629-635`) omits hunk revert in Split view; Kanban/list views still lack Vim keybindings (`j/k`, `Enter`, `:w`).
- **What Must Be Resolved for 10/10:**
  - Fix `manager.ts` `costUsd` aggregation and enforce write-blocking in `verifier.ts` / `toolExecutor.ts`.
  - Add Split-view hunk revert, Vim navigation bindings, and cross-file symbol/caller indexing.

### 2. Priya Nair — Staff Frontend & Design Systems Engineer
- **Mindset:** Obsesses over DX, live preview fidelity, console debugging, and clean component diffs.
- **Week Log:**
  - *Day 1:* Connected React/Vite design-system repo; `OnboardingScreen.tsx` Role = `Engineering` felt natural.
  - *Day 2–3:* Built a new modal component; `LivePreviewPane.tsx` auto-detected her Vite dev server via `listDevServers()` and proxied it through `handleDevServerProxy` (`bridge/preview.ts`) with `CONSOLE_BRIDGE_SCRIPT` capturing React warnings and runtime errors in the console drawer.
  - *Day 4–5:* Reviewed multi-file CSS/TSX changes in `VisualDiffModal.tsx` Unified view, reverted a noisy token hunk with `handleDiscardHunk`, and checked mobile (`390px`) and tablet (`768px`) toggles.
  - *Day 6–7:* Switched to Split view in `VisualDiffModal.tsx` and noticed the hunk-revert button disappears. Also had no visual screenshot diff for Storybook/rendered UI regressions.
- **Final Score:** **8 / 10** | **Pay Monthly?** **Yes**
- **Exact Friction Points:**
  1. `src/components/VisualDiffModal.tsx` (`L629-635`) omits the per-hunk revert button in Split diff mode (available only in Unified view at `L597-606`).
  2. `src/components/VisualDiffModal.tsx` (`L70-72, 581-582`) renders `"Binary file — line-by-line diff is not available."` for images/screenshots instead of side-by-side or overlay visual diffing.
  3. `bridge/preview.ts` (`L128-130`) dev-server proxy only attaches console capture to `text/html` responses; WebSocket HMR or SPA sub-resource errors aren't surfaced separately.
- **What Must Be Resolved for 10/10:**
  - Add per-hunk revert in Split view and side-by-side/slider image diffing in `VisualDiffModal.tsx`.
  - Capture network 4xx/5xx failures in the `LivePreviewPane.tsx` console drawer.

### 3. Devon Kowalski — Indie Game Developer (Godot / HTML5)
- **Mindset:** Solo creator, budget-conscious; uses Godot (`.gd`, `.tscn`, `.tres`, `.gdshader`) and HTML5 Canvas.
- **Week Log:**
  - *Day 1:* Enabled the `gamedev` preset in `McpHubModal.tsx` (`L904-994`) and added `.ergoignore` to skip `addons/` and `.godot/`.
  - *Day 2–3:* `codeIndex.ts` (`GAMEDEV_EXT`) and `astChunker.ts` indexed his GDScript `func`/`signal` blocks and `.gdshader` files cleanly. `LivePreviewPane.tsx` previewed his HTML5 mini-game build with console logs.
  - *Day 4–5:* Used `RunTaskDialog.tsx` pre-run cost estimate (`estimateTaskCost`) and set a `$1.50` task cap (`activeCostCapUsd`) before refactoring his inventory system.
  - *Day 6–7:* Loved Solo mode speed and `$` control, though `ProjectUsagePanel.tsx` under-reported fan-out worker spend, and Godot desktop scenes still required alt-tabbing.
- **Final Score:** **8 / 10** | **Pay Monthly?** **Yes (if \$10–15)**
- **Exact Friction Points:**
  1. `DEFAULT_INDEX_PRESETS` (`src/lib/codeIndex/codeIndex.ts:64`) excludes `gamedev`, requiring manual per-root toggle in `McpHubModal.tsx`.
  2. `src/lib/agentPipeline/manager.ts` (`L974-981`) drops worker `costUsd` from final persisted usage, skewing `ProjectUsagePanel.tsx`.
  3. `src/lib/agentPipeline/continuation.ts` (`L185-204`) omits `activeCostCapUsd`, so follow-up prompts after a run bypass his task cap.
- **What Must Be Resolved for 10/10:**
  - Auto-detect `project.godot` / `Assets/` to enable `gamedev` indexing automatically, and fix `costUsd` + `continuation.ts` cap inheritance.

### 4. Elena Rostova — Staff SRE / DevOps / Platform Engineer
- **Mindset:** Skeptical evaluator forced by VP to test Ergo; cares about command allow/deny policies, cron reliability, and local daemon security.
- **Week Log:**
  - *Day 1:* Inspected `bridge/plugins.ts` and `toolExecutor.ts`. Liked fail-closed `parseSimpleShell` (`L125-369`) and `evaluateCommandPolicy` (`L436-466`) where deny overrides allow and `bypass`.
  - *Day 2–3:* Tested `ScheduleTaskModal.tsx` + `bridge/scheduler.ts` for a recurring 08:00 infrastructure drift check. Closed her laptop/browser overnight—discovered next morning that `SchedulerService` (`bridge/scheduler.ts:229-259`) only marked the job `'due'` and **never executed it headlessly** until she reopened the UI (`src/App.tsx:4176-4261`).
  - *Day 4–5:* Audited Bridge security: found `guardBridgeRequest` (`bridge/plugins.ts:1400-1478`) has **no Bearer token auth**, meaning any local process on the host can hit `/api/cli/execute` or `/api/secrets`. Also found `toolExecutor.ts` auto-approves `run_command("cat .env")` and `printenv` because `ARGS_SAFE_COMMANDS` classifies them as read-only!
  - *Day 6–7:* Rejected Ergo for SRE/platform automation.
- **Final Score:** **4 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `bridge/scheduler.ts` (`L2-8, 229-259`) does not execute scheduled tasks headlessly; execution relies on `src/App.tsx` (`L4176-4261`) polling `/api/schedules` in an open client.
  2. `bridge/plugins.ts` (`L1400-1478`) lacks per-session Bearer token authentication on `/api/secrets`, `/api/cli/execute`, `/api/mcp/tools/call`, and `/api/pty`.
  3. `src/lib/agentPipeline/toolExecutor.ts` (`L72, 300, 484`) includes `cat`, `head`, `tail`, `grep`, `printenv` in `ARGS_SAFE_COMMANDS` without `isBlockedSecretPath` checks, auto-approving `run_command("cat .env")` in `acceptEdits`/`bypass` modes.
  4. `evaluateCommandPolicy` and `commandTimeoutMs` are enforced in `toolExecutor.ts` only, not on `/api/mcp/tools/call` or `/api/cli/execute` in `bridge/plugins.ts`.
- **What Must Be Resolved for 10/10:**
  - Headless Bridge worker execution for `SchedulerService`, mandatory per-session Bridge Bearer token auth, and unified command-policy + secret-path enforcement inside `bridge/plugins.ts`.

### 5. Toby Chen — CS Grad Student & TA
- **Mindset:** Strict `$0/mo` constraint; relies on free local Ollama models and free-tier Gemini.
- **Week Log:**
  - *Day 1:* Selected local Ollama path in `OnboardingScreen.tsx` (`parseOllamaTagsResponse` cleanly labeled his `qwen2.5-coder:7b` as `Solo mode (7B+)` and warned against full multi-agent fan-out).
  - *Day 2–3:* Indexed a class ML repo with `.ipynb` labs; `extractNotebookText` (`astChunker.ts:66-106`) stripped huge base64 plots and kept code/markdown cells clean.
  - *Day 4–5:* Tried running the repo's own unit tests (`npx tsx --test tests/*.test.ts`) inside Ergo's terminal—4 test files crashed with `ERR_UNKNOWN_FILE_EXTENSION: Unknown file extension ".md"` because `package.json` has no `"test"` script wiring `raw-loader.mjs`.
  - *Day 6–7:* Useful free local organizer, but without hosted free trial credits and with 7B models struggling on complex tasks, he won't pay.
- **Final Score:** **5 / 10** | **Pay Monthly?** **No (\$0 max)**
- **Exact Friction Points:**
  1. No hosted free-tier AI credits or built-in free cloud fallback for users without 16GB+ RAM for 14B+ local models.
  2. `package.json` lacks a `"test"` script, and `tests/*.test.ts` fail under plain `npx tsx --test` due to `.md` imports without `--import ./scripts/compaction-bench/raw-loader.mjs`.
  3. `RunTaskDialog.tsx` (`RunScreen`, `L180-345`) lacks quick `maxTaskCostUsd` / `useWorktree` controls when switching to a paid API key for a single hard assignment.
- **What Must Be Resolved for 10/10:**
  - Add a modest free hosted trial quota, wire `"test"` in `package.json`, and expose cap/worktree controls in `RunScreen`.

### 6. Nadia Al-Mansoor — Senior B2B Product Manager
- **Mindset:** Skeptical non-dev forced by engineering leadership to try Ergo; lives in Linear, Jira, Slack, Notion, and Google Docs.
- **Week Log:**
  - *Day 1:* Picked `Product & Ops` in `OnboardingScreen.tsx` (`setUserRole('product_ops')`), which hid CLI tool clutter and defaulted to API key mode. Still had to install/run Bridge and paste an API key.
  - *Day 2–3:* Used `parseInlineTaskMetadata` (`!high`, `@nadia`, `due:2026-12-05`, `#q4`) in `TODO.md` and `KanbanBoard.tsx`—liked the clean board and `ExportProjectModal.tsx` HTML summary.
  - *Day 4–5:* Opened `OAuthConnectModal.tsx` expecting 1-click sign-in to Linear, Slack, and Notion. Hit a wall: `"1-Click Sign In (Recommended)"` (`L659`) asked her to register an OAuth app and paste a `Client ID` for Linear (`L944-969`), and after pasting Slack/Notion bot tokens, **every Slack/Notion tool call returned a stub message** (`"Executed tool ... on server mcp-slack"` in `bridge/plugins.ts:4402-4412`)!
  - *Day 6–7:* Also realized her engineering team can't view or comment on her Kanban board because everything is local-only.
- **Final Score:** **4 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `src/components/OAuthConnectModal.tsx` (`L659, 944-969`) advertises `"1-Click Sign In"` but requires user-supplied OAuth `Client ID`s for Linear, Jira, Figma, GCal, and GSheets.
  2. `bridge/plugins.ts` (`L4402-4412`) & `bridge/externalMcp.ts` have **no execution handlers** for `mcp-slack`, `mcp-notion`, `mcp-gcal`, or `mcp-salesforce`—tool calls silently hit a stub fallback.
  3. Zero team collaboration, shared boards, or comment/approval workflows (`memoryStore.ts` and workspace files are local-only).
- **What Must Be Resolved for 10/10:**
  - Ship hosted/pre-registered OAuth client IDs for true 1-click sign-in, implement real API handlers for Slack/Notion/GCal, and add cloud/team board sync.

### 7. Gabriel Morales — Data Scientist / ML Engineer
- **Mindset:** Lives in Jupyter notebooks, SQL, CSV/Parquet, and pandas; hates surprise API retry bills.
- **Week Log:**
  - *Day 1:* Enabled `notebooks` preset in `McpHubModal.tsx` (`L904-994`). `extractNotebookText` (`astChunker.ts:66-106`) indexed his `.ipynb` markdown/code cells without base64 bloat.
  - *Day 2–3:* Used `docParser.ts` (`read_spreadsheet`) on `.csv` and `.xlsx` datasets (`MAX_ROWS = 100` preview) and viewed CSVs in `LivePreviewPane.tsx` table mode.
  - *Day 4–5:* Set a `$2.00` mid-run spend cap (`activeCostCapUsd`) on a multi-step feature-engineering pipeline; paused cleanly when hit.
  - *Day 6–7:* Noticed two cost bugs: worker USD spend disappeared from `ProjectUsagePanel.tsx` (`manager.ts:974-981`), and clicking follow-up in `continuation.ts` (`L185-204`) blew past his cap. Also missed `.parquet` support and inline matplotlib/chart previews.
- **Final Score:** **6 / 10** | **Pay Monthly?** **Maybe**
- **Exact Friction Points:**
  1. `src/lib/agentPipeline/manager.ts` (`L974-981`) drops worker `costUsd`, and `continuation.ts` (`L185-204`) omits `activeCostCapUsd` / `checkSpendCap`.
  2. `bridge/docParser.ts` (`L105`) supports `.csv`/`.tsv`/`.xlsx`/`.xls` but not `.parquet` or SQLite/DuckDB schemas.
  3. `DEFAULT_INDEX_PRESETS` (`codeIndex.ts:64`) excludes `notebooks` by default, and `LivePreviewPane.tsx` has no image/plot gallery or `.ipynb` rendered preview.
- **What Must Be Resolved for 10/10:**
  - Fix worker `costUsd` + `continuation.ts` cap enforcement, add `.parquet` schema inspection, and render `.ipynb` outputs/plots in `LivePreviewPane.tsx`.

### 8. Hannah Lindqvist — UX/UI Designer & Prototyper
- **Mindset:** Visual, CLI-phobic; benchmarks against Figma Make, v0, and ChatGPT.
- **Week Log:**
  - *Day 1:* Picked `Docs & Research` / `Product & Ops` in `OnboardingScreen.tsx`—glad CLI tools were collapsed, though Bridge port/local-network setup still felt technical.
  - *Day 2–3:* Connected Figma via PAT (`mcp-figma` in `bridge/externalMcp.ts` works for reading files/comments) because PKCE required her to create a Figma Developer OAuth App (`OAuthConnectModal.tsx:944-969`).
  - *Day 4–5:* Iterated on an interactive HTML/CSS prototype in `LivePreviewPane.tsx` using mobile/tablet/desktop toggles.
  - *Day 6–7:* Wanted to compare before/after screenshots of her prototype in `VisualDiffModal.tsx`—saw `"Binary file — line-by-line diff is not available."` (`L581-582`).
- **Final Score:** **5 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `OAuthConnectModal.tsx` (`L944-969`) requires manual Figma OAuth `Client ID`/`Secret` registration for PKCE.
  2. `VisualDiffModal.tsx` (`L70-72, 581-582`) lacks side-by-side/slider visual image diffing.
  3. `OnboardingScreen.tsx` still requires local Bridge installation and BYOK API key entry before trying a single prototype.
- **What Must Be Resolved for 10/10:**
  - 1-click Figma OAuth without developer app setup, visual screenshot diffing, and zero-setup hosted desktop/web trial.

### 9. Victor Okafor — Boutique Web Agency Founder
- **Mindset:** Runs a 6-person agency; evaluates client margin tracking, team handoff, and client-ready deliverables.
- **Week Log:**
  - *Day 1–2:* Tested Ergo on a client landing-page sprint. `LivePreviewPane.tsx` + `ExportProjectModal.tsx` (`buildExecutiveHtmlReport` + `buildProjectZipBlob`) produced clean client-ready HTML summaries and ZIP handoffs.
  - *Day 3–5:* Used `ProjectUsagePanel.tsx` and `buildTasksCsv` (`projectExport.ts`) to audit AI cost per task, but discovered worker costs from multi-agent runs were missing (`manager.ts:974-981`), making client margin math wrong.
  - *Day 6–7:* Could not roll up spend across multiple client workspaces or share a live board with his 5 developers and clients.
- **Final Score:** **6 / 10** | **Pay Monthly?** **Not yet**
- **Exact Friction Points:**
  1. `src/lib/agentPipeline/manager.ts` (`L974-981`) drops worker `costUsd`, under-reporting true spend in `ProjectUsagePanel.tsx` and `buildTasksCsv`.
  2. No multi-project / multi-client cost rollup dashboard (`ProjectUsagePanel.tsx` is single-workspace only).
  3. No team seats, shared Kanban sync, or hosted client preview links.
- **What Must Be Resolved for 10/10:**
  - Accurate worker+manager cost rollups across projects, team board sync, and shareable read-only preview links.

### 10. Claire Beaumont — Corporate Legal Counsel / Contracts Analyst
- **Mindset:** Strict privacy/compliance gatekeeper; audits secret storage, file access, and data retention.
- **Week Log:**
  - *Day 1:* Tested `docParser.ts` (`read_document`) on `.pdf` (via `pdf-parse`) and `.docx` (via `mammoth`) contracts—extraction worked cleanly!
  - *Day 2–3:* Checked `bridge/secretsVault.ts`—verified `secrets.json` is actually encrypted at rest (`safeStorage` or AES-256-GCM) and `.env` / `.pem` / `secrets.json` are blocked by `isBlockedSecretPath`.
  - *Day 4–5:* Had her IT security peer check `toolExecutor.ts` and `bridge/plugins.ts`: found that `run_command("cat .env")` is auto-approved in `toolExecutor.ts` (`L72, 300, 484`), `bridge/plugins.ts` has no Bearer token auth on `/api/secrets`, and cloud LLM calls lack enterprise Zero-Data-Retention (ZDR) / BAA guarantees.
  - *Day 6–7:* Also needed redline `.docx` track-changes diffing, which `VisualDiffModal.tsx` cannot do. Blocked by compliance.
- **Final Score:** **3 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `bridge/plugins.ts` (`L1400-1478`) exposes `/api/secrets` to any unauthenticated local process (no Bearer token), and `toolExecutor.ts` (`L72, 300, 484`) auto-approves `cat`/`grep`/`printenv` without `isBlockedSecretPath`.
  2. No enterprise ZDR/BAA enforcement, audit log export, or PII redaction beyond API-key regexes (`redactSecrets`).
  3. `VisualDiffModal.tsx` cannot render `.docx` redline/track-changes diffs, and `ExportProjectModal.tsx` has no direct `.pdf`/`.docx` export.
- **What Must Be Resolved for 10/10:**
  - Local Bridge Bearer token auth, strict PII/DLP redaction, `.docx` redline diff/export, and verifiable ZDR/enterprise mode.

### 11. Samir Patel — FP&A / Financial Analyst
- **Mindset:** Spreadsheet purist, stingy; wants automated Monday financial packs and clean PDF/Excel outputs.
- **Week Log:**
  - *Day 1–2:* Uploaded `.xlsx` and `.csv` budget models; `bridge/docParser.ts` (`XLSX`) parsed multi-sheet workbooks into Markdown tables and `LivePreviewPane.tsx` rendered an interactive table view (`totalRows`, `sheetNames`).
  - *Day 3–4:* Scheduled a recurring Monday 07:00 variance report in `ScheduleTaskModal.tsx` (`bridge/scheduler.ts`), then closed his laptop for the weekend. Monday morning: nothing ran until he opened the app (`src/App.tsx:4176-4261`).
  - *Day 5–7:* Used `ExportProjectModal.tsx` to export an executive report—got `.html` and `.csv` (`buildExecutiveHtmlReport`, `buildTasksCsv`), but no direct `.pdf` export (not even an in-app Print button) and no `.xlsx` formula write-back.
- **Final Score:** **4 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `bridge/scheduler.ts` (`L229-259`) cannot execute scheduled Monday reports headlessly while the UI is closed.
  2. `src/components/ExportProjectModal.tsx` & `src/lib/projectExport.ts` lack direct `.pdf` export (only `@media print` inside downloaded `.html`) and cannot write `.xlsx` formulas/tabs.
  3. `bridge/docParser.ts` (`DEFAULT_MAX_ROWS = 100`) truncates large financial ledgers unless explicitly overridden.
- **What Must Be Resolved for 10/10:**
  - Headless Bridge cron execution, direct PDF + formatted `.xlsx` export, and full-sheet aggregation tools.

### 12. Rachel Kim — Growth Marketing Lead
- **Mindset:** Time-crunched, non-dev; compares directly against ChatGPT Plus + Notion.
- **Week Log:**
  - *Day 1:* Picked `Product & Ops` in `OnboardingScreen.tsx`; appreciated simpler layout, though API key setup felt slower than ChatGPT Plus login.
  - *Day 2–3:* Indexed brand guidelines (`.md`/`.pdf`) and drafted a landing page in `LivePreviewPane.tsx` with mobile/desktop preview.
  - *Day 4–5:* Tried connecting Notion (`mcp-notion`), Slack (`mcp-slack`), and Google Calendar (`mcp-gcal`) to automate campaign briefs and standup posts. All three failed silently at execution because `bridge/plugins.ts` (`L4402-4412`) falls through to a stub response!
  - *Day 6–7:* Couldn't share a live landing-page preview link with her copywriter without zipping HTML.
- **Final Score:** **5 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `mcp-notion`, `mcp-slack`, and `mcp-gcal` have no execution handlers in `bridge/externalMcp.ts` / `bridge/plugins.ts` (`L4402-4412`).
  2. `OAuthConnectModal.tsx` requires manual developer OAuth Client IDs for Google/PKCE flows.
  3. No shareable hosted preview link or team workspace for marketing reviews.
- **What Must Be Resolved for 10/10:**
  - Working 1-click Notion/Slack/Google integrations and 1-click shareable preview URLs.

### 13. Dr. Owen Gallagher — Academic Researcher / Bioinformatician
- **Mindset:** Mixed R, Python, Snakemake, LaTeX/BibTeX; works on local workstation and remote HPC clusters.
- **Week Log:**
  - *Day 1–2:* Enabled `research` + `notebooks` presets in `McpHubModal.tsx` (`codeIndex.ts` supports `.tex`, `.bib`, `.r`, `.rmd`, `.ipynb`).
  - *Day 3–5:* `.ipynb` extraction (`extractNotebookText`) and `.pdf` paper parsing (`docParser.ts`) worked well for literature synthesis and pipeline scripts.
  - *Day 6–7:* Tried pointing Ergo at his university's remote SSH cluster—no remote SSH workspace support in Bridge. Also wanted rendered LaTeX/PDF preview in `LivePreviewPane.tsx`.
- **Final Score:** **6 / 10** | **Pay Monthly?** **Maybe**
- **Exact Friction Points:**
  1. No remote SSH workspace / remote Bridge tunnel support for HPC/cluster workflows.
  2. `DEFAULT_INDEX_PRESETS` (`src/lib/codeIndex/codeIndex.ts:64`) omits `research` and `notebooks`, requiring manual opt-in.
  3. `LivePreviewPane.tsx` lacks compiled LaTeX/PDF preview.
- **What Must Be Resolved for 10/10:**
  - Remote SSH Bridge mode, auto-enabled `research`/`notebooks` presets when `.tex`/`.ipynb` files exist, and PDF/LaTeX preview.

### 14. Keiko Takahashi — Embedded Firmware / Hardware Test Engineer
- **Mindset:** C/C++/Rust, vendor SDKs, strict air-gapped lab requirements.
- **Week Log:**
  - *Day 1:* Enabled **Air-Gap Mode** (`setAirGapMode(true)` in `SettingsScreen.tsx` / `airGap.ts`) and added vendor SDK directories to `.ergoignore`.
  - *Day 2–3:* `astChunker.ts` (`BRACE_LANG_RE`) indexed C/C++/Rust functions cleanly, and `commandTimeoutMs` (clamped 5s–600s in `toolExecutor.ts:841-848`) handled long firmware builds.
  - *Day 4–5:* Audited Air-Gap Mode network isolation: `llmClient.ts` and `providerLoop.ts` blocked cloud LLM calls, **but** `localModel/client.ts:128` (`installLocalModel`), `aiProviders.ts:382` (`executeCliHeadless`), `cliRunClient.ts:149` (`/api/pty/spawn`), and `mcpClient.ts` / `/api/mcp/tools/call` (`mcp-fetch`) **did NOT check `isAirGapMode()`**! Worse, `memoryStore.ts:139` sets `env.allowLocalModels = false`, breaking offline embedding loads if uncached.
  - *Day 6–7:* Cannot certify Ergo for an air-gapped lab until all outbound paths are gated.
- **Final Score:** **5 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `src/lib/airGap.ts` (`assertNetworkAllowed`) is not enforced in `src/lib/localModel/client.ts` (`L128`), `src/lib/aiProviders.ts` (`L382`), `src/lib/cliRunClient.ts` (`L149`), `src/lib/mcpClient.ts` (`L19`), or `bridge/plugins.ts` (`/api/mcp/tools/call`, `/api/cli/execute`, `/api/pty/spawn`).
  2. `src/lib/memory/memoryStore.ts` (`L139`) hardcodes `env.allowLocalModels = false`, preventing offline local-disk `all-MiniLM-L6-v2` loading in air-gapped environments.
  3. `src/lib/codeIndex/codeIndex.ts` (`L158`) skips `!` negation rules in `.ergoignore`.
- **What Must Be Resolved for 10/10:**
  - Strict process-wide Air-Gap Mode enforcement (blocking `mcp-fetch`, CLI/PTY, and remote model downloads) + bundled offline embedding weights.

### 15. Liam O'Connor — Staff QA / SDET Automation Lead
- **Mindset:** Determinism, CI/CD, and artifact verification stickler.
- **Week Log:**
  - *Day 1–3:* Used `BatchRunModal.tsx` with `estimateBatchCost`, worktree isolation, and `evaluateCommandPolicy` to run Playwright test generation in parallel.
  - *Day 4–5:* Exported test run costs/outcomes via `buildTasksCsv` (`ProjectUsagePanel.tsx`).
  - *Day 6–7:* Caught `verifier.ts:51` + `manager.ts:1100` passing `readOnly: false, allowedWritePaths: []` to `toolExecutor.ts` (`L686-690`), meaning the Verifier phase isn't actually blocked from mutating source files! Also wanted visual screenshot diffing for failed Playwright snapshots.
- **Final Score:** **7 / 10** | **Pay Monthly?** **Yes (Team)**
- **Exact Friction Points:**
  1. `src/lib/agentPipeline/toolExecutor.ts` (`L686-690`) fails to block writes when `verifier.ts` (`L51`) / `manager.ts` (`L1100`) pass `readOnly: false, allowedWritePaths: []`.
  2. `VisualDiffModal.tsx` (`L581-582`) lacks visual screenshot diffing for test failure artifacts.
  3. No CI webhook/headless trigger (`bridge/scheduler.ts` is timer-only and requires UI reconnect).
- **What Must Be Resolved for 10/10:**
  - Enforce strict read-only write-blocking in `verifier.ts` / `toolExecutor.ts`, add screenshot diffing, and expose a headless CLI/CI trigger.

### 16. Sofia Mendoza — Technical Documentation & DevRel Lead
- **Mindset:** Docs-as-code perfectionist; lives in MDX, OpenAPI YAML, and Mermaid diagrams.
- **Week Log:**
  - *Day 1–3:* `MarkdownRenderer.tsx` rendered Mermaid diagrams and GFM tables cleanly; `astChunker.ts` (`splitMarkdownBlocks`) chunked MDX/Markdown by `#{1,4}` headings instead of 30-line cuts.
  - *Day 4–5:* Used `LivePreviewPane.tsx` Markdown view and `VisualDiffModal.tsx` Unified hunk revert to polish API guides.
  - *Day 6–7:* Tried syncing release notes to Notion (`mcp-notion`)—hit the stubbed execution fallback in `bridge/plugins.ts:4402-4412`.
- **Final Score:** **8 / 10** | **Pay Monthly?** **Yes**
- **Exact Friction Points:**
  1. `mcp-notion` and `mcp-slack` tool calls are stubbed in `bridge/plugins.ts` (`L4402-4412`).
  2. `VisualDiffModal.tsx` (`L629-635`) lacks Split-view hunk revert for side-by-side doc editing.
  3. No multi-author review/commenting workflow on `BriefPane.tsx` / `TODO.md`.
- **What Must Be Resolved for 10/10:**
  - Real `mcp-notion` / `mcp-slack` execution handlers and Split-view hunk revert.

### 17. Andre Baptiste — RevOps & CRM Operations Manager
- **Mindset:** Semi-technical ops skeptic; compares against Zapier, n8n, and ChatGPT.
- **Week Log:**
  - *Day 1–2:* Connected Google Sheets (`mcp-gsheets` works in `bridge/externalMcp.ts`) and parsed CSV exports via `docParser.ts`.
  - *Day 3–5:* Tried connecting Salesforce (`mcp-salesforce`), Slack (`mcp-slack`), and Zapier (`mcp-zapier`): `mcp-salesforce` accepted any dummy token (`externalMcp.ts:267`) and then returned stub responses (`bridge/plugins.ts:4402-4412`), `mcp-slack` was also stubbed, and `mcp-zapier` wasn't even listed in `OAuthConnectModal.tsx`!
  - *Day 6–7:* Scheduled daily CRM hygiene in `ScheduleTaskModal.tsx`, but closed-tab non-execution killed his ops use case.
- **Final Score:** **5 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `mcp-salesforce` and `mcp-slack` have no tool execution handlers (`bridge/plugins.ts:4402-4412`), and `mcp-zapier` is missing from `OAuthConnectModal.tsx` `PROVIDER_METADATA`.
  2. `bridge/scheduler.ts` cannot execute recurring ops jobs without an open browser/Electron window.
  3. No inbound webhook trigger endpoint on Bridge to react to CRM events.
- **What Must Be Resolved for 10/10:**
  - Real Salesforce/Slack/Zapier MCP execution, headless Bridge cron execution, and inbound webhook triggers.

### 18. Maya Lin — Solo Bootstrap SaaS Founder
- **Mindset:** Unit-economics & speed obsessed; runs overnight batches and ships PRs solo.
- **Week Log:**
  - *Day 1–3:* Loved `estimateTaskCost` in `RunTaskDialog.tsx`, `activeCostCapUsd` mid-run pause, worktree isolation, and `commitAndCreatePr` from `VisualDiffModal.tsx`.
  - *Day 4–5:* Ran a parallel batch via `BatchRunModal.tsx` (`parallel` mode) with a batch budget—discovered `src/App.tsx` (`L3555-3566`) completely ignores `batchBudgetRef` in parallel mode, and `manager.ts` (`L974-981`) drops worker `costUsd`!
  - *Day 6–7:* Also noticed Pause (`SteeringQueue`) didn't stop Solo mode between LLM rounds because `managerProviderBase.beforeRound` (`manager.ts:412`) omits `waitIfPaused`.
- **Final Score:** **7 / 10** | **Pay Monthly?** **Yes**
- **Exact Friction Points:**
  1. `src/App.tsx` (`L3555-3566`) skips `batchBudgetRef` enforcement in `parallel` batch mode, and `manager.ts` (`L974-981`) drops worker `costUsd`.
  2. `src/lib/agentPipeline/manager.ts` (`L412`) omits `await ctx.steering.waitIfPaused(ctx.signal)` in `managerProviderBase.beforeRound`.
  3. No mobile/Slack push alerts when a run pauses on spend cap or completes.
- **What Must Be Resolved for 10/10:**
  - Enforce `batchBudgetRef` + worker `costUsd` across parallel runs, fix Solo-mode Pause at round boundaries, and add Slack/mobile webhook alerts.

### 19. Greg Holloway — AppSec / Security Auditor
- **Mindset:** Adversarial security skeptic; audits auth, IPC, shell parsing, and secret exposure.
- **Week Log:**
  - *Day 1–2:* Praised `secretsVault.ts` (AES-256-GCM / `safeStorage` + v1 migration), `parseSimpleShell` fail-closed POSIX parser, `isLoopbackAddress` + `sec-fetch-site` checks in `bridge/plugins.ts`, and `preview.ts` opaque-origin CSP sandbox.
  - *Day 3–5:* Found 4 concrete security gaps:
    1. `guardBridgeRequest` (`bridge/plugins.ts:1400-1478`) has **no Bearer token**—any local process on the machine can read `/api/secrets` or execute `/api/cli/execute` / `/api/pty`.
    2. `toolExecutor.ts` (`L72, 300, 484`) puts `cat`/`grep`/`printenv` in `ARGS_SAFE_COMMANDS` without `isBlockedSecretPath`, so `run_command("cat .env")` auto-approves without prompting.
    3. `/api/preview/proxy/<port>` (`bridge/plugins.ts:1415-1420`, `bridge/preview.ts:128-130`) proxies any `1024..65535` localhost port (except `bridgePort`) with `POST`/`PUT`/`DELETE` passthrough.
    4. `verifier.ts` write-block bug (`toolExecutor.ts:686-690`) lets verifier runs mutate files.
- **Final Score:** **4 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. Missing per-session Bearer token authentication in `bridge/plugins.ts` (`checkBridgeAccess` / `guardBridgeRequest`).
  2. `toolExecutor.ts` (`L72, 300, 484`) auto-approves `cat`/`head`/`tail`/`grep`/`printenv` without `isBlockedSecretPath` checks, and `bridge/plugins.ts` doesn't enforce `evaluateCommandPolicy` on `/api/mcp/tools/call` or `/api/cli/execute`.
  3. `bridge/preview.ts` (`L128-130`) allows `POST`/`PUT`/`DELETE` through `/api/preview/proxy/<port>` to any non-bridge localhost port `1024..65535`.
  4. `toolExecutor.ts` (`L686-690`) allows writes when `readOnly: false, allowedWritePaths: []`.
- **What Must Be Resolved for 10/10:**
  - Mandatory per-session Bridge Bearer token, `isBlockedSecretPath` + `evaluateCommandPolicy` unified in `bridge/plugins.ts` and `toolExecutor.ts`, read-only `GET`/`HEAD` restriction (or explicit port allowlist) on dev-server proxy, and fixed `allowedWritePaths: []` write-blocking.

### 20. Danielle Brooks — Online Course Creator & Educator
- **Mindset:** Non-dev creator, budget-conscious; builds interactive lessons and exports course packs.
- **Week Log:**
  - *Day 1:* Used `Docs & Research` (`writing_docs`) role in `OnboardingScreen.tsx`—much cleaner than before, though still needed an API key.
  - *Day 2–4:* Built interactive HTML/Markdown lessons in `LivePreviewPane.tsx` and exported the full course bundle via `ExportProjectModal.tsx` (`buildProjectZipBlob`).
  - *Day 5–7:* Wanted a direct PDF handout export (no direct PDF in `ExportProjectModal.tsx`), Split-view hunk revert in `VisualDiffModal.tsx`, and working Notion/GCal sync (`mcp-notion`/`mcp-gcal` still stubbed).
- **Final Score:** **6 / 10** | **Pay Monthly?** **Maybe**
- **Exact Friction Points:**
  1. `ExportProjectModal.tsx` / `projectExport.ts` lacks direct PDF export or an in-app Print/Save-as-PDF button.
  2. `mcp-notion` and `mcp-gcal` are stubbed at execution (`bridge/plugins.ts:4402-4412`).
  3. `VisualDiffModal.tsx` (`L629-635`) lacks Split-view hunk revert.
- **What Must Be Resolved for 10/10:**
  - 1-click PDF export, working Notion/GCal sync, and Split-view hunk revert.

---

## 3. Actionable Implementation Plan (Prioritized P0 → P3)

### Priority P0 — Fix Bridge Auth, Secret-Path & Verifier Write-Scope Security Holes
- **Customers Unblocked:** Elena (`4→6`), Claire (`3→5`), Greg (`4→8`), Liam (`7→8`), Keiko (`5→6`)
- **Current Defect:**
  - `bridge/plugins.ts` (`checkBridgeAccess`, `L1400-1478`) has no per-session Bearer token, leaving `/api/secrets`, `/api/cli/execute`, `/api/mcp/tools/call`, and `/api/pty` open to any local process.
  - `toolExecutor.ts` (`L72, 300, 484`) auto-approves `cat`/`head`/`tail`/`grep`/`printenv` without `isBlockedSecretPath`, and `L686-690` allows writes when `readOnly: false, allowedWritePaths: []` (affecting `verifier.ts:51` and `manager.ts:1100`).
  - `bridge/preview.ts` (`L128-130`) forwards `POST`/`PUT`/`DELETE` to arbitrary localhost ports `1024..65535`.
- **Implementation Spec:**
  1. Generate a per-session cryptographic Bearer token on Bridge startup (passed to Electron via IPC and printed/exchanged via loopback handshake for browser clients) and require `Authorization: Bearer <token>` on all `/api/*` and `/api/pty` routes (except `/api/health`, `/api/mcp/oauth/pkce/callback`, and signed `/api/preview/s/<token>/*`).
  2. Import `isBlockedSecretPath` into `toolExecutor.ts`, scan `run_command` arguments for blocked secret paths (and remove `printenv`/`env` from auto-approved `ARGS_SAFE_COMMANDS`), and enforce `evaluateCommandPolicy` + `isBlockedSecretPath` inside `bridge/plugins.ts` `/api/mcp/tools/call` and `/api/cli/execute`.
  3. Fix `toolExecutor.ts:686-690` so `scope.allowedWritePaths !== undefined && scope.allowedWritePaths.length === 0` always denies file writes regardless of `scope.readOnly`.
  4. Restrict `handleDevServerProxy` (`bridge/preview.ts`) to `GET`/`HEAD` (or require explicit user-approved port registration via `listDevServers`).
- **Target Files:** `bridge/plugins.ts`, `bridge/preview.ts`, `src/lib/agentPipeline/toolExecutor.ts`, `src/lib/bridgeClient.ts`, `desktop/src/main.ts`

### Priority P0 — Fix Worker `costUsd` Aggregation, Parallel Batch Caps & Continuation Caps
- **Customers Unblocked:** Marcus (`6→7`), Devon (`8→9`), Gabriel (`6→7`), Victor (`6→7`), Maya (`7→8.5`)
- **Current Defect:**
  - `manager.ts:974-981` and `1187-1193` omit `costUsd` when adding `workerUsage` into `ctx.usage`.
  - `continuation.ts:185-204` omits `activeCostCapUsd` and `checkSpendCap`.
  - `index.ts:280` ignores prior `baseUsage.costUsd` on resumed runs; `App.tsx:3555-3566` skips `batchBudgetRef` in `parallel` mode; `RunTaskDialog.tsx` (`RunScreen`) lacks cap/worktree inputs.
- **Implementation Spec:**
  1. Include `costUsd: workerUsage.costUsd` in `pieceUsage` at `manager.ts:974-981` and `1187-1193`.
  2. Thread `maxTaskCostUsd`, `activeCostCapUsd`, and `checkSpendCap` into `continuation.ts`, and read `runningTaskUsage(ctx).costUsd` in `index.ts:280`.
  3. Wire `batchBudgetRef` into `App.tsx:3555-3566` (`parallel` mode) and expose `maxTaskCostUsd` / `useWorktree` in `RunScreen` (`RunTaskDialog.tsx`).
- **Target Files:** `src/lib/agentPipeline/manager.ts`, `src/lib/agentPipeline/continuation.ts`, `src/lib/agentPipeline/index.ts`, `src/App.tsx`, `src/components/RunTaskDialog.tsx`

### Priority P0 — Implement Real Handlers for Stubbed SaaS MCPs & True 1-Click OAuth
- **Customers Unblocked:** Nadia (`4→7`), Rachel (`5→7.5`), Sofia (`8→9`), Andre (`5→7.5`), Hannah (`5→6.5`), Danielle (`6→7`)
- **Current Defect:**
  - `mcp-slack`, `mcp-notion`, `mcp-gcal`, and `mcp-salesforce` have no execution handlers in `bridge/externalMcp.ts` / `bridge/plugins.ts` (falling through to stub `L4402-4412`); `mcp-zapier` is missing from `OAuthConnectModal.tsx`.
  - `OAuthConnectModal.tsx` requires manual user-supplied OAuth `Client ID`s for Linear, Jira, Figma, GCal, and GSheets.
- **Implementation Spec:**
  1. Implement REST/stdio execution handlers in `bridge/externalMcp.ts` (`executeBuiltinExternalTool`) for `mcp-slack` (post/read/list channels), `mcp-notion` (search/read/create/append pages), `mcp-gcal` (list/create/update events), and `mcp-salesforce` (SOQL query/describe/create), or disable unconfigured tools from `tools/list` until wired.
  2. Add `mcp-zapier` to `OAuthConnectModal.tsx` `PROVIDER_METADATA` and support bundled/build-time public PKCE `clientId` defaults (with optional user override) for Linear, Figma, Google, and Jira.
- **Target Files:** `bridge/externalMcp.ts`, `bridge/plugins.ts`, `src/components/OAuthConnectModal.tsx`, `src/components/McpHubModal.tsx`

### Priority P1 — Headless Bridge Execution for Scheduled Tasks
- **Customers Unblocked:** Elena (`6→7`), Samir (`4→6`), Andre (`7.5→8.5`), Liam (`8→8.5`)
- **Current Defect:** `bridge/scheduler.ts` (`L229-259`) only marks jobs `'due'` on a 30s ticker and waits for `src/App.tsx` (`L4176-4261`) to poll `/api/schedules` in an open window.
- **Implementation Spec:**
  1. Add a headless task-runner hook in `bridge/scheduler.ts` + `bridge/plugins.ts` that spawns the configured CLI/API runner directly in the Bridge process when a job becomes `'due'` (using encrypted `secretsVault.ts` credentials), recording full run logs and status in `schedule-history.json`.
  2. Keep catch-up execution on reconnect only as a fallback when Bridge was powered off.
- **Target Files:** `bridge/scheduler.ts`, `bridge/plugins.ts`, `src/App.tsx`

### Priority P1 — Close Air-Gap Mode Bypass Paths & Solo-Mode Pause Gap
- **Customers Unblocked:** Keiko (`6→8.5`), Maya (`8.5→9`), Greg (`8→8.5`)
- **Current Defect:**
  - `isAirGapMode()` / `assertNetworkAllowed()` is skipped in `localModel/client.ts:128`, `aiProviders.ts:382`, `cliRunClient.ts:149`, `mcpClient.ts:19`, and `bridge/plugins.ts` (`/api/mcp/tools/call`, `/api/cli/execute`, `/api/pty/spawn`). `memoryStore.ts:139` hardcodes `env.allowLocalModels = false`.
  - `manager.ts:412` (`managerProviderBase.beforeRound`) omits `await ctx.steering.waitIfPaused(ctx.signal)`.
- **Implementation Spec:**
  1. Sync `airGapMode` flag to Bridge config and enforce `assertNetworkAllowed` in `mcpClient.ts`, `localModel/client.ts`, `aiProviders.ts`, `cliRunClient.ts`, and Bridge `/api/mcp/tools/call` (`mcp-fetch` + external SaaS MCPs).
  2. Allow `env.allowLocalModels = true` in `memoryStore.ts` when local cached weights exist.
  3. Add `await ctx.steering.waitIfPaused(ctx.signal)` to `managerProviderBase.beforeRound` (`manager.ts:412`) and expose Pause/Steer controls in `RunTimelineView.tsx`.
- **Target Files:** `src/lib/airGap.ts`, `src/lib/localModel/client.ts`, `src/lib/aiProviders.ts`, `src/lib/cliRunClient.ts`, `src/lib/mcpClient.ts`, `bridge/plugins.ts`, `src/lib/memory/memoryStore.ts`, `src/lib/agentPipeline/manager.ts`, `src/components/RunTimelineView.tsx`

### Priority P2 — Split-View Hunk Revert, Visual Screenshot Diffing & Direct PDF Export
- **Customers Unblocked:** Priya (`8→9.5`), Hannah (`6.5→7.5`), Samir (`6→7.5`), Danielle (`7→8.5`), Sofia (`9→9.5`), Claire (`5→6`)
- **Current Defect:**
  - `VisualDiffModal.tsx` (`L629-635`) lacks hunk revert in Split view and shows `"Binary file"` for images (`L581-582`).
  - `ExportProjectModal.tsx` / `projectExport.ts` lacks direct PDF export and an in-app Print button.
- **Implementation Spec:**
  1. Render `handleDiscardHunk` action button on hunk headers in Split view (`VisualDiffModal.tsx:629-635`).
  2. Add side-by-side / opacity-slider image diff viewer in `VisualDiffModal.tsx` when `isBinary` is an image extension (`.png`, `.jpg`, `.webp`, `.svg`).
  3. Add `"Print / Save as PDF"` (`window.print()` via hidden iframe or Electron `webContents.printToPDF`) in `ExportProjectModal.tsx`.
- **Target Files:** `src/components/VisualDiffModal.tsx`, `src/components/ExportProjectModal.tsx`, `src/lib/projectExport.ts`, `desktop/src/main.ts`

### Priority P2 — Test Runner DX, `codeIndex.ts` Context Budget & Auto-Presets
- **Customers Unblocked:** Toby (`5→6.5`), Marcus (`7→8`), Devon (`9→9.5`), Gabriel (`7→7.5`), Owen (`6→7`)
- **Current Defect:** `package.json` has no `"test"` script (`npx tsx --test tests/*.test.ts` fails without `raw-loader.mjs`); `codeIndex.ts:682` uses `CHUNK_LINES = 30` for search context and skips `!` negations; `DEFAULT_INDEX_PRESETS` excludes `gamedev`/`notebooks`/`research`.
- **Implementation Spec:**
  1. Add `"test": "tsx --import ./scripts/compaction-bench/raw-loader.mjs --test tests/*.test.ts"` to `package.json`.
  2. Update `codeIndex.ts` context extraction to respect AST section bounds, fix the dead ternary (`L171`) and `!` negation rules, and auto-enable `gamedev`/`notebooks`/`research` presets when marker files (`.godot`, `.ipynb`, `.tex`) exist in the root.
- **Target Files:** `package.json`, `src/lib/codeIndex/codeIndex.ts`

### Priority P3 — Team Sync, Remote SSH Workspaces, Hosted Trial Credits & Agency Rollups
- **Customers Unblocked:** Nadia (`7→8.5`), Victor (`7→9`), Owen (`7→8.5`), Toby (`6.5→8`), Rachel (`7.5→9`)
- **Current Defect:** Local-only single-user storage (`memoryStore.ts`), no remote SSH Bridge tunnel, no hosted trial credits, and single-project cost reporting (`ProjectUsagePanel.tsx`).
- **Implementation Spec:**
  1. Add multi-project spend aggregation in `ProjectUsagePanel.tsx` + `ExportProjectModal.tsx`.
  2. Add Bridge SSH-tunnel / remote-host workspace mounting and an optional team-sync backend for shared boards and read-only preview links.
  3. Offer a modest hosted trial credit tier for Day-1 onboarding without BYOK keys.
- **Target Files:** `src/components/ProjectUsagePanel.tsx`, `src/components/OnboardingScreen.tsx`, `src/lib/memory/memoryStore.ts`, `bridge/plugins.ts`

---

## 4. Projected Score Impact Summary

| Milestone | Projected Mean Score | Projected Median | Projected Paid Conversion (`Yes`) | Key Unlocks |
|:---|:---:|:---:|:---:|:---|
| **Earlier Baseline (`docs/CUSTOMER_SIMULATION_ACTION_PLAN.md`)** | **4.95 / 10** | **5.0 / 10** | **20% (4 / 20)** | Initial codebase before v0.11+ hardening |
| **Current Baseline (2026-11-29)** | **5.60 / 10** | **5.5 / 10** | **25% (5 / 20)** | Vault encryption, `docParser`, `astChunker`, worktrees, dev-server proxy, cost estimates |
| **After P0** (Bridge token + secret/verifier fix + `costUsd`/caps + real Slack/Notion/GCal/SFDC) | **7.10 / 10** | **7.0 / 10** | **50% (10 / 20)** | Unblocks Marcus, Nadia, Rachel, Greg, Gabriel, Maya, Andre, Danielle |
| **After P0 + P1** (+ Headless scheduler + Air-Gap closure + Solo Pause) | **7.65 / 10** | **7.5 / 10** | **65% (13 / 20)** | Unblocks Elena, Samir, Keiko, Liam |
| **After P0–P3** (+ Split hunk revert, image diff, PDF export, test script, Team/SSH/Trial) | **8.55 / 10** | **8.5 / 10** | **80% (16 / 20)** | Unblocks Priya, Hannah, Victor, Owen, Toby, Claire to near-10 |
