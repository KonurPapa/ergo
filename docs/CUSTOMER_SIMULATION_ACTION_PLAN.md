# Ergo: 20-Customer Critical 1-Week Simulation & Actionable Implementation Plan

> **Methodology:** Twenty highly critical prospective customers across software engineering, infrastructure, data/ML, design, product, legal, finance, marketing, academia, hardware, security, operations, and education trialed Ergo for a simulated 7-day workweek. Every friction point and strength below is grounded directly in Ergo's current codebase (`src/`, `bridge/`, `desktop/`, `docs/`).
>
> **Scoring Scale (`0–10`):**
> - **0:** Blocking failures they could not get past; uninstalled and will never return.
> - **1–3:** Severe friction or missing table-stakes workflows; cannot justify adopting over existing tools.
> - **4–6:** Intriguing core concept, but notable rough edges, missing integrations, or cost/trust gaps block paid conversion.
> - **7–8:** Strong daily driver for specific workflows; beats plain AI chat on structure/context, but specific gaps keep it from a 10.
> - **9–10:** Essential productivity multiplier; unequivocally worth a monthly subscription because it saves substantial time/money or outperforms plain models.

---

## 1. Executive Summary & Scoreboard

- **Sample Size:** 20 critical prospective customers
- **Mean Score:** **4.95 / 10** | **Median Score:** **5.0 / 10**
- **Willingness to Pay Today:** **4 / 20 (20%)** would pay monthly today (`7–8/10` cohort, mostly contingent on modest pricing or team seats); **4 / 20 (20%)** are borderline (`Maybe` / `Not yet`) pending 1–2 missing integrations or cost rollups; **12 / 20 (60%)** currently reject Ergo due to onboarding, non-code file blindspots, security/sandboxing, or missing team/office workflows.

| # | Customer | Field / Role | Mindset | Score | Pay Today? | Primary Comparison |
|:-:|:---|:---|:---|:---:|:---:|:---|
| 1 | **Marcus Vance** | Principal Backend Engineer | Performance/CLI purist | **5/10** | No | Neovim + Claude Code CLI |
| 2 | **Priya Nair** | Staff Frontend & Design Systems | DX & visual polish critic | **7/10** | Maybe | Cursor + Vite DevTools |
| 3 | **Devon Kowalski** | Indie Game Dev (Godot / HTML5) | Solo creator, budget-conscious | **8/10** | Yes (if \$10–15) | Plain Claude + Godot |
| 4 | **Elena Rostova** | Staff SRE / DevOps Engineer | Skeptical evaluator (VP mandate) | **3/10** | No | Terminal + Git + Terraform |
| 5 | **Toby Chen** | CS Grad Student & TA | Zero-budget / anti-subscription | **4/10** | No (\$0 max) | Free Gemini/Ollama + VS Code |
| 6 | **Nadia Al-Mansoor** | Senior B2B Product Manager | Skeptical non-dev (forced trial) | **3/10** | No | Notion AI + Linear + ChatGPT |
| 7 | **Gabriel Morales** | Data Scientist / ML Engineer | Notebook & data skeptic | **5/10** | No | VS Code + Jupyter + Claude |
| 8 | **Hannah Lindqvist** | UX/UI Designer & Prototyper | Visual non-coder, CLI-phobic | **4/10** | No | Figma Make + v0 + ChatGPT |
| 9 | **Victor Okafor** | Boutique Web Agency Founder | ROI & client-margin focused | **6/10** | Not yet | Linear + Cursor + Slack |
| 10 | **Claire Beaumont** | Corporate Legal Counsel | Non-tech, strict privacy/compliance | **1/10** | No | Word + Harvey / CoCounsel |
| 11 | **Samir Patel** | FP&A / Financial Analyst | Spreadsheet purist, stingy | **2/10** | No | Excel + Copilot / Claude |
| 12 | **Rachel Kim** | Growth Marketing Lead | Time-crunched, non-dev | **6/10** | Maybe | ChatGPT Plus + Notion |
| 13 | **Dr. Owen Gallagher** | Computational Biologist | Academic skeptic, mixed R/Python/LaTeX | **5/10** | No | RStudio + Overleaf + Claude |
| 14 | **Keiko Takahashi** | Embedded Firmware Engineer | Air-gapped / C++ / hardware critic | **4/10** | No | CLion + Local LLM + GDB |
| 15 | **Liam O'Connor** | Staff QA / SDET Lead | Determinism & CI/CD stickler | **7/10** | Yes (Team) | Playwright + GitHub Copilot |
| 16 | **Sofia Mendoza** | Technical Docs & DevRel Lead | Docs-as-code perfectionist | **8/10** | Yes | VS Code + Mintlify + Claude |
| 17 | **Andre Baptiste** | RevOps & CRM Ops Manager | Semi-technical ops skeptic | **5/10** | No | Zapier + n8n + ChatGPT |
| 18 | **Maya Lin** | Solo Bootstrap SaaS Founder | Unit-economics & speed obsessed | **7/10** | Yes | Cursor + Claude Code |
| 19 | **Greg Holloway** | AppSec Auditor | Adversarial security skeptic | **3/10** | No | Semgrep + CLI + Manual Audit |
| 20 | **Danielle Brooks** | Online Course Creator & Educator | Non-dev creator, budget-conscious | **6/10** | Not yet | Notion + ChatGPT + Loom |

### Top Friction Clusters (Frequency Across 20 Customers)

1. **Cold-Start Setup, Bridge Friction & No Hosted/Free Trial Credits (13/20 customers):** Installing Ergo Bridge (`OnboardingScreen.tsx`), approving Chrome/Firefox local-network permissions, configuring BYOK keys or external CLIs, and understanding the 509 MB Qwen 0.5B download wall off non-developers and impatient skeptics.
2. **Code Index Excludes Docs/Data & Uses 30-Line Chunks (11/20 customers):** `src/lib/codeIndex/codeIndex.ts` uses `CHUNK_LINES = 30` (splitting functions/classes mid-body) and explicitly ignores `.md`, `.json`, `.yaml`, `.csv`, `.pdf`, `.docx`, `.xlsx`, `.ipynb`.
3. **No Git Worktree Isolation or In-App Commit/PR Flow (10/20 customers):** `bridge/ideGit.ts` snapshots `git-base.json` and reverts, but agents still mutate the live working directory directly (`manager.ts`), risking dirty state, parallel task collisions, and zero in-app "Commit & Open PR" workflow.
4. **Shallow External Integrations & Non-Functioning "1-Click OAuth" (10/20 customers):** Only GitHub has Device OAuth (`OAuthConnectModal.tsx`). Slack/Notion require manual developer bot tokens; Google Calendar stores a placeholder token if left blank (`bridge/plugins.ts:3118`); Linear, Jira, Figma, Excel/Sheets, HubSpot, and Confluence are absent.
5. **No Pre-Run Cost Estimates or Hard Spend Caps (9/20 customers):** `BvTokenCounterCard.tsx` shows spend *after/during* execution, with no pre-run USD estimate and no hard stop before multi-agent fan-out + verifier retries burn budget.
6. **Client-Side-Only Task Scheduler (7/20 customers):** `src/lib/taskScheduler.ts` + `src/App.tsx:4112-4180` only triggers scheduled tasks while the browser tab stays open; closed tabs miss jobs and mark >1h overdue one-offs completed without running.
7. **Plaintext `secrets.json` & Weak Trust Guarantees (6/20 customers):** `OAuthConnectModal.tsx:945` claims secrets are `"Stored encrypted"`, while `bridge/plugins.ts` and `storageManager.ts` write plaintext JSON to `config/secrets.json` readable via `mcp-filesystem`.
8. **Zero Collaboration, Cloud Sync, or Mobile Companion (8/20 customers):** Single-user local-disk state prevents team boards, multi-machine sync, Slack approvals, or checking runs on mobile.
9. **No Mermaid Diagrams / Limited Non-Web Previews & Bulk Export (8/20 customers):** `MarkdownRenderer.tsx` lacks Mermaid rendering; `LivePreviewPane.tsx` doesn't proxy dev-server console logs or preview PDF/CSV/Markdown/slides; `handleExportProject` triggers raw sequential `.md` downloads.
10. **Passive Mid-Run Steering & UI/Settings Sprawl (7/20 customers):** `SteeringQueue.ts` queues messages until round boundaries without an explicit hard **Pause & Edit Plan** gate; `SettingsScreen.tsx` spans 13 pages and `App.tsx`/`TaskPane.tsx`/`McpHubModal.tsx` carry heavy modal density.

---

## 2. Simulated 1-Week Critical Customer Trials

### 1. Marcus Vance — Principal Backend & Distributed Systems Engineer
- **Mindset:** Skeptical developer; lives in Neovim, tmux, and `claude` CLI; despises sluggish Electron/React wrappers that hide git state or mangle code context.
- **Week Log:**
  - *Day 1:* Installed Bridge from source (`npm run bridge`), linked his Go + Rust monorepo, connected Anthropic API key + Claude Code CLI. Liked that tasks stay in plain `TODO.md` so he can still edit in Neovim.
  - *Day 2–3:* Ran a multi-package gRPC refactor using Multi-Agent Fan-Out. Caught `codeIndex.ts` returning awkward 30-line slices that cut a Go struct definition from its methods, forcing extra `read_file` tool turns.
  - *Day 4–5:* Ran two tasks in parallel (`BatchRunModal.tsx` "All at once"). Both agents edited `go.mod` and shared test fixtures in his live working directory simultaneously because there is no Git worktree isolation! Had to manually `git checkout` and inspect `VisualDiffModal.tsx`.
  - *Day 6–7:* Appreciated `BvTokenCounterCard.tsx` showing prompt-cache reads vs fresh tokens and `VisualDiffModal.tsx` per-file discard, but still felt faster in tmux with two git worktrees + `claude`.
- **Final Score:** **5 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `src/lib/codeIndex/codeIndex.ts` (`CHUNK_LINES = 30`) fragments functions/structs and lacks AST/LSP symbol call-graph awareness (`web-tree-sitter` is unimplemented).
  2. Direct live-tree mutation (`bridge/ideGit.ts` only takes a `git-base.json` snapshot) causes parallel task collisions and risks clobbering uncommitted local edits.
  3. No in-app **Create Branch / Commit / Open PR** workflow from `VisualDiffModal.tsx`, and Kanban/list keyboard navigation lacks full Vim bindings (`j/k`, `Enter`, `Space`, `:w`).
  4. Cannot drag running/queued cards in `KanbanBoard.tsx` (`pinned: true`).
- **What Must Be Resolved for 10/10:**
  - Ephemeral Git worktrees per run (`git worktree add`) with conflict-free parallel execution and 1-click "Merge to Branch / Open GitHub PR" inside `VisualDiffModal.tsx`.
  - `web-tree-sitter` AST-aware chunking + cross-file caller/callee lookup in `codeIndex.ts`.
  - Full Vim/keyboard-first navigation across lanes, tasks, diffs, and terminals.

---

### 2. Priya Nair — Staff Frontend & Design Systems Engineer
- **Mindset:** High-performing React/TypeScript/CSS architect; demands crisp UI, zero console errors, responsive dev-server integration, and clean diffs.
- **Week Log:**
  - *Day 1:* Loved the clean ShadCN/linear-inspired dark UI (`src/styles/`), Tiptap checklist, and `@file` autocomplete (`TaskCommandMenu.tsx`).
  - *Day 2–3:* Built a new data-table component in her Vite React repo. Opened `LivePreviewPane.tsx` ("Preview" tab): detected her Vite server on `:5173`, loved the Desktop/Tablet/Mobile toggles (`390px` / `768px`), **but** the console drawer was empty because dev servers are external origins (`LivePreviewPane.tsx:7-8`: console relay only injects into bridge-served static HTML!).
  - *Day 4–5:* Tested `VisualDiffModal.tsx` split view on a CSS token refactor. Wanted hunk-level accept/reject (e.g., accept lines 12–30, discard lines 45–60) rather than whole-file discard only.
  - *Day 6–7:* Used mid-run steering (`SteeringQueue.ts`) to tell a worker "Use CSS variables from `tokens.css`, not Tailwind classes," which worked at the next round boundary—though she wished for an instant **Pause** button before the worker wrote 3 more files.
- **Final Score:** **7 / 10** | **Pay Monthly?** **Maybe (borderline)**
- **Exact Friction Points:**
  1. `LivePreviewPane.tsx` + `bridge/preview.ts` cannot capture console errors, React runtime exceptions, or network failures from Vite/Next.js dev servers.
  2. `VisualDiffModal.tsx` only supports whole-file discard (`revertRunFile`) or whole-run rollback (`revertRunChanges`), lacking **hunk/line-level partial revert**.
  3. No visual screenshot/DOM assertion in `verifier.ts` or `smokeTest.ts` for React/Vite components (only static HTML module skipping in `smokeTest.ts:250`).
- **What Must Be Resolved for 10/10:**
  - Localhost dev-server reverse proxy in `bridge/preview.ts` injecting console/error/DOM telemetry into `LivePreviewPane.tsx`.
  - Hunk-level staging/discard inside `VisualDiffModal.tsx`.
  - Automated headless browser screenshot + console-zero verification for dev-server routes.

---

### 3. Devon Kowalski — Indie Game Developer (Godot & HTML5 Prototypes)
- **Mindset:** Solo developer; hates paying multiple SaaS subscriptions; already stretches a Claude Pro plan and wants maximum mileage without burning weekly limits.
- **Week Log:**
  - *Day 1–2:* Prototyped an HTML5 canvas mini-game (`Direct (Solo) Mode` kicked in automatically via `isStraightforwardTask`). Zero sub-agent bloat; `LivePreviewPane.tsx` auto-reloaded his canvas game with live console errors!
  - *Day 3–4:* Connected a Godot 4 project folder. `codeIndex.ts` indexed `.ts`/`.py` nicely, **but `.gd`, `.tscn`, and `.tres` are missing from `CODE_EXT` in `src/lib/codeIndex/codeIndex.ts:55`**! Even though `manager.ts:153` recognizes `.gd/.tscn/.tres` paths, `code_search` couldn't find his GDScript functions!
  - *Day 5–7:* Loved `BvTokenCounterCard.tsx` showing `"% of weekly limit used"` for Claude Code (`usePlanUsage`) and `Direct Mode` saving ~90% tokens. Hit a snag when he wanted a hard token/call budget cap on fan-out runs so a runaway bug fix wouldn't eat his weekly Claude quota.
- **Final Score:** **8 / 10** | **Pay Monthly?** **Yes (if priced ≤ \$15/mo or one-time + updates)**
- **Exact Friction Points:**
  1. `src/lib/codeIndex/codeIndex.ts:55` omits Godot (`.gd`, `.gdshader`, `.tscn`, `.tres`), Unity (`.shader`, `.hlsl`, `.asmdef`), and C#/.NET project configs from `CODE_EXT`.
  2. No hard per-run quota/token guardrail to abort or downgrade before hitting subscription weekly limits.
  3. `smokeTest.ts` only checks static JS syntax/HTML; cannot launch headless Godot/CLI test commands automatically unless manually scripted in task brief.
- **What Must Be Resolved for 10/10:**
  - Add game-engine extensions (`.gd`, `.gdshader`, `.tscn`, `.tres`, `.hlsl`, `.glsl`) to `codeIndex.ts` and support custom project-level indexed extensions in Settings → Folders.
  - Configurable **Run Budget / Quota Guardrail** (pause and ask before exceeding N tokens or \$X).
  - First-class asset/sprite preview alongside HTML in `LivePreviewPane.tsx`.

---

### 4. Elena Rostova — Skeptical Staff SRE / DevOps Engineer
- **Mindset:** Asked by VP Engineering to evaluate Ergo; actively hostile toward AI tools that touch Terraform, Kubernetes manifests, or production scripts without airtight isolation and auditability.
- **Week Log:**
  - *Day 1:* Immediately tripped over `codeIndex.ts:54` explicitly skipping `.yaml`, `.yml`, `.json`, `.toml`, `.md`, and Helm charts! Her entire Kubernetes/Ansible/GitHub Actions repo was invisible to `code_search` (only `.tf` and `.sh` were in `CODE_EXT`).
  - *Day 2–3:* Tested an agent run editing Terraform modules. Saw `manager.ts` executing directly in her live repo folder without a sandboxed worktree or dry-run `terraform plan` gate.
  - *Day 4:* Tested `ScheduleTaskModal.tsx` to run a nightly drift-check script at 02:00 AM. Next morning, nothing ran—discovered `taskScheduler.ts` only polls inside an open browser tab (`App.tsx:4112`) and skips jobs if the browser wasn't open!
  - *Day 5–7:* Checked `SettingsModal` and Bridge security (`bridge/plugins.ts`). Disliked that `secrets.json` is unencrypted on disk and Bridge lacks RBAC/command allowlists beyond coarse `autoApprove` booleans.
- **Final Score:** **3 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `codeIndex.ts:54` excludes YAML, JSON, TOML, Helm, Dockerfile, and Markdown—fatal for DevOps/Infra repos.
  2. `taskScheduler.ts` is browser-tab-bound instead of daemon-backed (`bridge/`), making scheduled ops tasks unreliable.
  3. No Git worktree / container sandboxing, and `run_command` lacks regex command allow/deny policies (e.g., block `terraform apply` or `rm -rf`, auto-allow `terraform plan`).
- **What Must Be Resolved for 10/10:**
  - Toggleable indexing for infra/config files (`.yaml`, `.yml`, `.json`, `.toml`, `Dockerfile`, `.hcl`) in `codeIndex.ts` + Settings.
  - Move cron execution into the persistent **Ergo Bridge daemon** with run logs and failure alerts.
  - Ephemeral Git worktrees + granular command-pattern allow/deny rules in `Permissions`.

---

### 5. Toby Chen — Budget-Conscious CS Grad Student & TA
- **Mindset:** Refuses any monthly SaaS fee; wants to run completely free with local models or free API tiers while grading assignments and building research prototypes.
- **Week Log:**
  - *Day 1:* Excited by `OnboardingScreen.tsx` Step 3 ("Local model — zero cloud cost"). Downloaded the ~509 MB `Qwen 2.5 Coder 0.5B` (`LocalModelSetup.tsx`).
  - *Day 2:* Reality check: `Qwen 2.5 Coder 0.5B` only handles `autocomplete` and `decideRunShape` (`decisions.ts`); it cannot execute tasks! Switched to Ollama (`llama3.2` / `qwen2.5-coder`), which wasn't highlighted cleanly during onboarding without digging into "Other" → Ollama.
  - *Day 3–4:* Tried running Ergo's full Manager → Worker → Verifier pipeline on local Ollama `qwen2.5-coder:7b`. Hit repeated JSON-parse failures on decomposition/verifier outputs and context truncation (`DEFAULT_OLLAMA_CONTEXT = 16_384` in `compaction.ts:30`) because prompts + `TASK_CONTEXT` bible + tool schemas overwhelmed a 7B local model.
  - *Day 5–7:* Ended up using `Direct (Solo) Mode` + Gemini free tier (`aistudio` key), where Ergo worked well—until he realized there's no pre-run cost/rate-limit estimator and no clear pricing breakdown when using free-tier rate limits.
- **Final Score:** **4 / 10** | **Pay Monthly?** **No (must stay free/local-capable)**
- **Exact Friction Points:**
  1. Onboarding misleads budget users into thinking the 509 MB local model runs tasks, when it's strictly a 0.5B triage/autocomplete helper (`LocalModelSetup.tsx`).
  2. Multi-agent JSON contracts (`manager.ts`, `verifier.ts`) are brittle on 7B–14B local Ollama models; `autoRouter.ts` doesn't gracefully auto-simplify prompts/schemas for local models.
  3. No first-class Ollama/LM Studio setup wizard with model size recommendations (e.g., "Use 14B+ for coding, 7B for Solo mode only").
- **What Must Be Resolved for 10/10:**
  - Honest onboarding copy distinguishing "Tiny Helper (0.5B)" vs "Local Coding Engine (Ollama 7B–32B)" with 1-click Ollama model detection/pull.
  - Local-model-friendly Single-Loop prompt mode (no multi-agent JSON overhead, compact tool schemas, automatic retry on malformed tool JSON).
  - Real-time rate-limit / token-budget indicator for free-tier keys.

---

### 6. Nadia Al-Mansoor — Senior Product Manager at a B2B SaaS
- **Mindset:** Asked by her engineering lead to try Ergo; zero interest in terminals, git, or JSON tokens; lives in Linear, Notion, Slack, Google Docs, and Figma.
- **Week Log:**
  - *Day 1:* Blocked for 25 minutes on `OnboardingScreen.tsx`: didn't know what "Ergo Bridge", `npm`, `Claude Code`, or `OpenRouter` meant, and got scared by Chrome's *"access other apps and services on this device"* permission dialog.
  - *Day 2–3:* Tried connecting Slack and Notion in `McpHubModal.tsx` / `OAuthConnectModal.tsx`. Hit a brick wall: Slack demanded she create a Slack App and paste an `xoxb-` Bot User OAuth Token; Notion demanded an Internal Integration Secret (`ntn_...`). Worse: Google Calendar had an "Optional: leave blank for 1-click account access" field that silently saved a fake `'oauth_connected'` string (`bridge/plugins.ts:3118`) without actually authenticating Google!
  - *Day 4–5:* Used `HumanAiAssistantModal.tsx` ("Draft tasks" → "Several tasks") to break a PRD into a Kanban board (`KanbanBoard.tsx`). Loved the clean task checklist review UI (`buildDraft` checkboxes!), **but** couldn't share the board with her engineering team, assign owners, set due dates/priorities, or sync cards to Linear/Jira.
  - *Day 6–7:* Exported the project (`App.tsx:4868`) to send a status summary to leadership—got raw `.md` file downloads blocked by Chrome's multi-download popup instead of a clean PDF/Notion/Slack brief.
- **Final Score:** **3 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. Developer-centric onboarding (`Bridge`, `CLI`, `API keys`, local-network browser prompt) with no zero-install hosted starter workspace.
  2. Broken/high-friction OAuth UX (`OAuthConnectModal.tsx`): Slack/Notion require developer bot tokens; Google Calendar fakes connection (`oauth_connected` in `bridge/plugins.ts:3118`); zero Linear/Jira/Asana/Confluence integrations.
  3. Kanban cards (`KanbanBoard.tsx`) lack PM essentials: assignees, priorities, due dates, tags/labels, comments, and team sharing.
  4. `MarkdownRenderer.tsx` lacks Mermaid diagram rendering for architecture/user flows (`docs/COMPETITIVE_AUDIT_AND_ROADMAP.md` Phase 5 is unbuilt).
- **What Must Be Resolved for 10/10:**
  - True hosted 1-click OAuth flows for Google Workspace, Slack, Notion, Linear, and Jira (plus hosted cloud fallback when Bridge isn't installed).
  - Rich Kanban metadata (priority, assignee, due date, tags) + real-time shared team workspace links.
  - Mermaid flowcharts inside task briefs + 1-click Executive PDF/Slack status export.

---

### 7. Gabriel Morales — Data Scientist / ML Engineer
- **Mindset:** Works in Jupyter notebooks (`.ipynb`), Python, SQL, DuckDB, and 500 MB CSV/Parquet files; compares Ergo directly against VS Code + plain Claude.
- **Week Log:**
  - *Day 1–2:* Pointed Ergo at an analytics repo containing `.py`, `.sql`, `.ipynb`, and `.csv` data schemas. `codeIndex.ts` indexed `.py` and `.sql`, **but skipped `.ipynb` (raw JSON notebooks) and `.yaml`/`.json` pipeline configs**!
  - *Day 3–4:* Asked Ergo to build a churn-prediction EDA script and summary charts. Python script executed via `run_command`, outputting PNG plots and HTML Plotly charts. `LivePreviewPane.tsx` rendered the HTML Plotly dashboard nicely, **but** couldn't preview `.png` plots, `.csv` tables, or `.ipynb` notebooks inline (clicking them kicked out to OS viewer via `SYSTEM_ONLY_EXT_RE`).
  - *Day 5–7:* Tried `BvTokenCounterCard.tsx` after a 4-piece data-cleaning run; annoyed that failed Pandas runs retried with `verifier.ts` + `escalation.ts` (bumping from Sonnet to Opus) without asking him first, costing \$1.40 on a task plain Claude solved in one \$0.08 prompt.
- **Final Score:** **5 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `codeIndex.ts` ignores `.ipynb` notebooks, YAML feature configs, and data schemas (`csv`/`parquet` header inspection).
  2. `LivePreviewPane.tsx` only previews `.html`/`.htm` (`isPreviewableFile`), leaving CSV tables, PNG/SVG plots, Markdown reports, and notebooks unviewable in-app.
  3. `escalation.ts` automatically escalates model tiers on retries without user confirmation or a cost threshold, causing "surprise API spend" vs plain Claude.
- **What Must Be Resolved for 10/10:**
  - Cell-aware `.ipynb` parsing in `codeIndex.ts` + automatic CSV/Parquet schema summarization.
  - Multi-format Artifact Preview in `LivePreviewPane.tsx` (sortable CSV tables, PNG/SVG plot gallery, rendered notebooks).
  - Pre-escalation prompt or spend cap ("Retry with Opus? Est. +\$0.65").

---

### 8. Hannah Lindqvist — UX/UI Designer & Prototyper
- **Mindset:** Non-technical designer who builds interactive prototypes and design docs; intimidated by terminals and settings jargon; judges apps by craft, flow, and Figma connectivity.
- **Week Log:**
  - *Day 1:* Stumbled through `OnboardingScreen.tsx` and `SettingsScreen.tsx` (13 settings pages—felt like an IDE control panel). Didn't understand "Summary / Manager / Worker / Verifier" roles in Settings → Models.
  - *Day 2–3:* Built a multi-screen interactive onboarding prototype in HTML/CSS/JS using `TaskPane.tsx` + `LivePreviewPane.tsx`. Loved the Mobile (`390px`) / Tablet (`768px`) / Desktop toggle and instant reload while the agent coded!
  - *Day 4–5:* Wanted to pull design tokens and component specs from Figma and paste annotated screenshots into tasks. Task editor supports pasting images (`taskImages.ts`), **but there is no Figma MCP integration** in `INITIAL_MCP_SERVERS` (`demoData.ts`) despite `README.md` mentioning Figma!
  - *Day 6–7:* When the agent broke the CSS layout, `VisualDiffModal.tsx` showed raw code lines instead of a visual before/after screenshot comparison, which meant nothing to her.
- **Final Score:** **4 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `README.md` advertises Figma MCP support, yet `INITIAL_MCP_SERVERS` (`demoData.ts`) and `OAuthConnectModal.tsx` have no Figma connector.
  2. Settings and pipeline terminology (`Summary`, `Verifier`, `node-pty`, `MCP stdio`) overwhelm non-coders (`SettingsScreen.tsx`).
  3. `VisualDiffModal.tsx` is code-only—no side-by-side visual screenshot diff for UI/HTML changes.
- **What Must Be Resolved for 10/10:**
  - Built-in Figma MCP connector (read frames, tokens, SVG assets, component specs).
  - "Simple / Creator Mode" UI hiding pipeline internals (one "Quality vs Speed" toggle instead of 7 agent role settings).
  - Visual Before/After Screenshot Diff tab inside `VisualDiffModal.tsx` / `LivePreviewPane.tsx`.

---

### 9. Victor Okafor — Boutique Web Agency Founder (5-Person Shop)
- **Mindset:** Runs client WordPress/Next.js projects; cares about team handoff, tracking AI costs per client project for billing, and onboarding junior devs quickly.
- **Week Log:**
  - *Day 1–2:* Set up 4 separate projects in Ergo, each with its own Allowed Folders (`mcpClient.ts:99` per-project folders). Loved that `TODO.md` + `TASK_CONTEXT.md` made client scopes transparent.
  - *Day 3–4:* Tried aggregating total AI spend across all tasks in a client project at week's end for client invoicing. `BvTokenCounterCard.tsx` only shows per-task cost inside `BriefPane.tsx`—**there is no project-level or monthly cost dashboard or CSV invoice export**!
  - *Day 5–7:* Wanted his 2 junior devs and 1 PM to view the same Kanban board and review diffs asynchronously. Impossible—everything lives locally in `~/.ergo` on his laptop with zero team sync, user accounts, or shareable review links.
- **Final Score:** **6 / 10** | **Pay Monthly?** **Not yet (would buy 5 seats if team sync existed)**
- **Exact Friction Points:**
  1. No project-wide / date-range USD spend rollup or CSV export (`BvTokenCounterCard.tsx` is task-scoped only).
  2. Zero multiplayer/team sync—boards, briefs, run histories, and approvals cannot be shared across a 5-person team.
  3. `handleExportProject` (`App.tsx:4868`) exports raw markdown lanes individually rather than a polished client deliverable report (tasks done, files changed, hours/tokens saved).
- **What Must Be Resolved for 10/10:**
  - Shared Team Workspaces (cloud-synced `TODO.md` + `TASK_CONTEXT.md` + run logs via Git or hosted sync with role permissions).
  - Project & Client Billing Dashboard (total USD spent, model breakdown, CSV/PDF export).
  - Shareable "Client Review" snapshot URL showing completed checklist + Live Preview + summary.

---

### 10. Claire Beaumont — Corporate Legal Counsel / Contracts Analyst
- **Mindset:** Strictly non-technical; handles NDAs, MSAs, and compliance checklists; zero tolerance for unencrypted secrets, opaque cloud data flows, or developer jargon.
- **Week Log:**
  - *Day 1:* Failed to get past Bridge installation & API key setup without IT help. Asked a colleague to set up an Anthropic enterprise key locally.
  - *Day 2–3:* Pointed Allowed Folders at a folder of vendor NDAs (`.pdf` and `.docx`). Tried asking Ergo to compare indemnification clauses across 12 contracts. **Total failure:** `codeIndex.ts` skips `.pdf`, `.docx`, and `.md` completely, and `Filesystem MCP` has no PDF/DOCX text extractor—so the agent couldn't read `.docx` binaries and failed!
  - *Day 4:* Noticed `OAuthConnectModal.tsx` claimed credentials are `"Stored encrypted in your local config/secrets.json file"`, then found `config/secrets.json` sitting in plain JSON on disk. Trust destroyed immediately.
  - *Day 5:* Uninstalled Bridge. Went back to Word + specialized legal AI.
- **Final Score:** **1 / 10** | **Pay Monthly?** **No (hard blocker)**
- **Exact Friction Points:**
  1. Zero native parsing/indexing for `.pdf`, `.docx`, `.xlsx`, `.rtf` documents (`codeIndex.ts` + `mcp-filesystem`).
  2. Misleading security copy (`OAuthConnectModal.tsx:945`) vs plaintext `config/secrets.json` storage—instant compliance/DLP disqualifier.
  3. No "Zero-Data-Retention / Local-Only Privacy Lock" switch preventing accidental cloud LLM calls on confidential folders.
- **What Must Be Resolved for 10/10:**
  - Built-in local PDF/DOCX/TXT document parser & semantic index (`.ergo/memory/` indexing all workspace documents, not just code).
  - OS keychain encryption (`keytar`/libsecret/DPAPI/macOS Keychain) for all secrets + accurate security disclosures.
  - Per-project **Air-Gap / Local-Only Compliance Lock** + Tracked-Changes `.docx` export.

---

### 11. Samir Patel — FP&A / Financial Analyst
- **Mindset:** Pragmatic, cost-averse spreadsheet power user; compares everything to Excel + Copilot or pasting CSV snippets into Claude; won't pay unless it eliminates weekly reporting toil.
- **Week Log:**
  - *Day 1–2:* Tried importing Q3 actuals vs budget (`.xlsx` and `.csv` files) into a project folder. Ergo couldn't read `.xlsx` natively (`mcp-filesystem` only reads UTF-8 text), and `codeIndex.ts` ignored both `.csv` and `.xlsx`.
  - *Day 3–4:* Manually exported `.csv` and asked Ergo to write a Python variance script and generate a weekly executive table. The script worked, **but** viewing the output CSV in Ergo opened a raw text file or kicked out to LibreOffice (`SYSTEM_ONLY_EXT_RE`).
  - *Day 5–7:* Tried scheduling the variance report every Monday at 8:00 AM via `ScheduleTaskModal.tsx`. Missed Monday's run because his browser wasn't open to `localhost:5173` at 8:00 AM (`App.tsx:4112`).
- **Final Score:** **2 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. No native `.xlsx` / `.csv` reader, formula inspector, or interactive spreadsheet preview table.
  2. `ScheduleTaskModal.tsx` fails silently when the browser tab is closed (`taskScheduler.ts`).
  3. No email/Slack digest delivery tool out of the box when a scheduled financial report finishes.
- **What Must Be Resolved for 10/10:**
  - Native Excel/CSV MCP tools (read sheets, summarize columns, write formatted `.xlsx`) + interactive table/chart preview tab.
  - True background daemon cron in Ergo Bridge + Slack/Email completion webhook.
  - 1-click PDF / Executive Report export from completed task briefs.

---

### 12. Rachel Kim — Growth Marketing Lead
- **Mindset:** Fast-moving non-dev; builds landing pages, SEO briefs, and email sequences; loves anything that ships campaigns faster than ChatGPT Plus + copy-pasting.
- **Week Log:**
  - *Day 1–2:* Setup took 15 minutes (annoyed by Bridge download), **but** once running, using `HumanAiAssistantModal.tsx` ("Several tasks") to turn a Q4 campaign brief into a Kanban board felt awesome.
  - *Day 3–4:* Used Ergo to generate 3 landing page variations in HTML/CSS and previewed them in `LivePreviewPane.tsx` across Mobile (`390px`) and Desktop! Felt way better than ChatGPT Artifacts because files saved cleanly into her campaign folder and she could tweak copy in `VisualDiffModal.tsx` or revert easily.
  - *Day 5–7:* Hit a wall trying to pull campaign performance from Google Sheets/Analytics and push approved copy to Notion/Slack: `OAuthConnectModal.tsx` required bot tokens she didn't have admin rights to create in Slack/Notion, and `codeIndex.ts` didn't index her existing `.md` brand voice guidelines!
- **Final Score:** **6 / 10** | **Pay Monthly?** **Maybe (would pay \$20/mo if Notion/Slack/Google worked 1-click)**
- **Exact Friction Points:**
  1. Brand voice docs, personas, and copywriting guidelines in `.md` files are excluded from `codeIndex.ts:54` (must manually copy into `AGENTS.md` or task text).
  2. Slack/Notion/Google integrations require developer token creation (`OAuthConnectModal.tsx`) instead of 1-click OAuth.
  3. Cannot export finished campaign assets as a clean zip/PDF or publish preview HTML to a shareable URL for stakeholder review.
- **What Must Be Resolved for 10/10:**
  - Index `.md` / `.txt` / `.pdf` brand guidelines in workspace semantic search (`@brand-voice.md` auto-surfaced).
  - Real 1-click OAuth for Google Docs/Sheets, Slack, and Notion.
  - 1-click "Publish Preview Link" for landing page drafts so non-Ergo teammates can review.

---

### 13. Dr. Owen Gallagher — Academic Bioinformatician / Computational Biologist
- **Mindset:** Skeptical researcher; juggles Python/R scripts, Snakemake pipelines, LaTeX manuscripts (`.tex`), BibTeX, and remote HPC clusters over SSH.
- **Week Log:**
  - *Day 1–3:* Used Ergo on a local Python/R differential-expression repo. `codeIndex.ts` indexed `.py` and `.r` well, and `Dual-Layer Markdown` (`TODO.md` + `TASK_CONTEXT.md`) kept experiment hypotheses organized across 15 subtasks.
  - *Day 4–5:* Tried writing a LaTeX methods section (`.tex`, `.bib`) and reviewing PDF compilation output. `.tex` and `.bib` are missing from `CODE_EXT`, and Ergo has no PDF side-by-side preview (`LivePreviewPane.tsx` is HTML-only).
  - *Day 6–7:* Needed to run scripts on a university SLURM cluster via SSH; Bridge Allowed Folders only supports local filesystem paths, not SSH/Remote-FS workspaces.
- **Final Score:** **5 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. `codeIndex.ts:55` lacks `.tex`, `.bib`, `.rmd`, `.qmd`, `.smk` (Snakemake), `.nf` (Nextflow), and `.ipynb`.
  2. No side-by-side LaTeX/PDF or Markdown-to-PDF previewer in `LivePreviewPane.tsx`.
  3. No remote SSH workspace bridge mode (unlike VS Code Remote-SSH).
- **What Must Be Resolved for 10/10:**
  - Support `.tex`, `.bib`, `.rmd`, `.qmd`, `.smk`, `.nf` in `codeIndex.ts` + customizable extensions.
  - Embedded PDF viewer in `LivePreviewPane.tsx` + Zotero/DOI citation MCP connector.
  - Remote SSH Bridge tunneling so lab servers behave like local Allowed Folders.

---

### 14. Keiko Takahashi — Embedded Firmware & Hardware Test Engineer
- **Mindset:** Pragmatic C/C++/Rust firmware dev; works behind corporate firewalls with strict offline rules, serial UART debuggers, and multi-megabyte vendor SDKs.
- **Week Log:**
  - *Day 1–2:* Pointed Ergo at an STM32 C/C++ project containing a huge vendor HAL directory. `codeIndex.ts` (`MAX_FILES = 20_000`, `MAX_TOTAL_BYTES = 120MB`) choked/slowed down indexing vendor headers because there's no custom `.ergoignore` UI in Settings → Folders (only hardcoded `SKIP_DIR`).
  - *Day 3–4:* Tried running completely offline using local Ollama + Ergo's `all-MiniLM-L6-v2` embeddings. Semantic search worked offline once models were cached! **However**, `autoRouter.ts` and `modelCatalog` still assume cloud pricing/benchmarks, and `OnboardingScreen` lacks an explicit "100% Offline Air-Gap Mode" (no telemetry, no external fetch, no CDN).
  - *Day 5–7:* Embedded `xterm.js` terminal (`AgentTerminal.tsx`) worked fine for `make` / `cargo`, but running a task in `manager.ts` had no hardware-safe guardrails (would happily attempt flashing or long-running serial monitor commands that hang `run_command`).
- **Final Score:** **4 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. No `.ergoignore` or folder exclusion rules in `codeIndex.ts` / Settings → Folders for huge vendor SDKs (`Drivers/`, `CMSIS/`).
  2. `run_command` lacks configurable command timeouts / interactive-command hang detection for serial/hardware tools.
  3. No explicit "Air-Gapped / Offline Enterprise Mode" disabling all external catalog/update/OAuth network calls (`modelCatalog`, `selfUpdate.ts`).
- **What Must Be Resolved for 10/10:**
  - First-class `.ergoignore` support + per-folder exclude globs in Settings → Folders.
  - Explicit **Air-Gap Mode** toggle + local-only enterprise installer (no auto-update pings).
  - `run_command` timeout controls + interactive process/PTY handoff when a test command awaits hardware input.

---

### 15. Liam O'Connor — Staff QA / SDET Automation Lead
- **Mindset:** Obsessed with test determinism, regression coverage, CI failures, and clean Playwright/Vitest/Pytest runs; judges AI tools by whether `Verifier` actually runs tests vs hallucinating passes.
- **Week Log:**
  - *Day 1–3:* Impressed! Ergo's `Verifier Agent` (`src/lib/agentPipeline/verifier.ts`) actually ran `npx playwright test` via `run_command` and caught a failing assertion, spawning a remediation piece before marking the task done.
  - *Day 4–5:* Loved `RunTimelineView.tsx` + `RunChangedFiles.tsx` + `VisualDiffModal.tsx` checkpoints (`protocol 10`)—could trace exact step-by-step diffs when fixing flaky tests.
  - *Day 6–7:* Hit three sharp edges: (1) No native **Jira / Linear** MCP to pull bug tickets straight into `TODO.md` and post verified fix evidence back; (2) No visual trace/screenshot viewer inside `RunTimelineView.tsx` for Playwright failure artifacts (`test-results/*.png`); (3) No project-wide regression test button or CI webhook trigger.
- **Final Score:** **7 / 10** | **Pay Monthly?** **Yes (for QA/eng team if Jira/artifacts land)**
- **Exact Friction Points:**
  1. Missing native Jira & Linear two-way MCP connectors (pull issues → tasks, push run verification summary back).
  2. `RunTimelineView.tsx` doesn't render Playwright screenshots, HTML test reports, or JUnit XML summaries inline.
  3. No GitHub PR creation or CI status integration directly from Ergo after `Verifier` passes.
- **What Must Be Resolved for 10/10:**
  - Native Jira & Linear MCPs with bidirectional status sync.
  - Inline test artifact viewer (Playwright traces, failure screenshots, coverage badges) in `RunTimelineView.tsx` / `LivePreviewPane.tsx`.
  - 1-click "Commit, Push & Open PR with Verifier Report" inside `VisualDiffModal.tsx`.

---

### 16. Sofia Mendoza — Technical Documentation & DevRel Lead
- **Mindset:** Lives in MDX, Docusaurus/Mintlify, OpenAPI specs, and runnable code examples; wants AI that keeps docs synced with actual source code without inventing flags or APIs.
- **Week Log:**
  - *Day 1–3:* **Best-fit surprise of the week.** Used `TODO.md` to track 12 documentation updates linked via `@src/...` references (`taskReferences.ts`). Because `codeIndex.ts` indexed the TypeScript source code, Ergo's `Summary` + `Direct Mode` inspected the real function signatures before writing docs—dramatically fewer API hallucinations than plain ChatGPT!
  - *Day 4–5:* Hit a major irony: `codeIndex.ts:54` **excludes `.md`, `.mdx`, `.yaml`, and `.json`**! So Ergo could search the *code*, **but couldn't semantically search her existing 140 `.md`/`.mdx` documentation pages or OpenAPI `openapi.yaml` specs** to avoid duplicating or contradicting existing docs!
  - *Day 6–7:* `MarkdownRenderer.tsx` couldn't render Mermaid architecture diagrams she wanted embedded in docs and task briefs. Also had to manually copy-paste `git diff` into GitHub PRs.
- **Final Score:** **8 / 10** | **Pay Monthly?** **Yes**
- **Exact Friction Points:**
  1. `codeIndex.ts:54` excludes `.md`, `.mdx`, `.yaml`, `.json`—blinding documentation agents to existing docs and OpenAPI specs.
  2. `MarkdownRenderer.tsx` lacks Mermaid diagram rendering.
  3. No in-app Git commit/PR button (`VisualDiffModal.tsx` only inspects and reverts).
- **What Must Be Resolved for 10/10:**
  - Optional "Index Docs & Specs (`.md`, `.mdx`, `.yaml`, `.json`)" toggle per Allowed Folder in Settings → Folders.
  - Native Mermaid diagram rendering in `MarkdownRenderer.tsx` & `BriefPane.tsx`.
  - In-app Commit + PR creation with auto-generated changelog summary.

---

### 17. Andre Baptiste — RevOps & CRM Operations Manager
- **Mindset:** Semi-technical ops lead (writes occasional JS/SQL, lives in HubSpot, Salesforce, Stripe exports, Zapier/n8n); skeptical of "AI workspaces" that turn out to be IDE clones.
- **Week Log:**
  - *Day 1:* Confused by `OnboardingScreen.tsx` asking him to pick Claude Code / Codex / Antigravity CLI—thought Ergo only worked for coding. Almost quit until he spotted "Other" → OpenAI API key.
  - *Day 2–3:* Wanted Ergo to audit a HubSpot lead-routing webhook script and clean a 15,000-row exported CSV of duplicate accounts. Script generation worked well in `Direct Mode`, **but** there were zero native HubSpot, Salesforce, Stripe, or Google Sheets MCP presets in `McpHubModal.tsx`.
  - *Day 4–5:* Built a small n8n JSON workflow with Ergo, then tried `code_search` across his folder of saved JSON/YAML webhook configs—`code_search` returned zero hits because `.json`/`.yaml` are excluded (`codeIndex.ts:54`).
  - *Day 6–7:* Wanted a recurring weekly CRM hygiene check every Friday at 4:00 PM; hit the browser-tab-only `taskScheduler.ts` limitation.
- **Final Score:** **5 / 10** | **Pay Monthly?** **No**
- **Exact Friction Points:**
  1. Onboarding screams "developer CLI tool" (`OnboardingScreen.tsx` puts Claude Code / Codex / `agy` front and center).
  2. No RevOps/SaaS MCP presets (HubSpot, Salesforce, Google Sheets, Stripe, n8n/Zapier) and no `.json`/`.yaml`/`.csv` indexing.
  3. Browser-dependent scheduler (`taskScheduler.ts`) makes recurring ops automation untrustworthy.
- **What Must Be Resolved for 10/10:**
  - Role-adaptive onboarding ("Software Engineering" vs "Operations & Analytics" vs "Writing & Product") hiding CLI installs unless chosen.
  - Prebuilt MCP connectors for Google Sheets, HubSpot, Airtable, and n8n/webhooks.
  - Background Bridge cron runner with Slack/Email notification on job completion or failure.

---

### 18. Maya Lin — Solo Bootstrap SaaS Founder
- **Mindset:** Builds and ships an entire SaaS solo; wants maximum feature velocity per dollar; tracks every dollar of API spend; compares Ergo directly against Cursor + Claude Code.
- **Week Log:**
  - *Day 1–3:* Loved Ergo's core thesis! `Auto Model Routing` (`autoRouter.ts`) + `Direct Mode` vs `Multi-Agent Fan-Out` noticeably cut token waste on small UI/API tweaks compared to running Opus for everything in a single chat. `BatchRunModal.tsx` sequential queue ("Run 5 in order") was a killer feature for overnight feature sprints!
  - *Day 4–5:* Ran 6 tasks sequentially overnight. Woke up to two issues: (1) Task #3 broke `npm run build`, and because Tasks #4–#6 ran in the **same live working tree without git worktrees or per-task branches**, Tasks #4–#6 piled changes on top of a broken build (`bridge/ideGit.ts` didn't isolate them!); (2) No hard total batch spend cap—she woke up nervous checking her Anthropic console (\$9.80 spent).
  - *Day 6–7:* Tried checking task status from her phone over coffee—impossible because Ergo has no remote/mobile companion view or push/Slack notification when a batch finishes or `ask_human` pauses!
- **Final Score:** **7 / 10** | **Pay Monthly?** **Yes (paying ~\$20/mo if batch isolation & spend caps ship)**
- **Exact Friction Points:**
  1. `BatchRunModal.tsx` sequential runs share a single dirty working tree with no per-task Git branch/worktree or "stop batch on build/test failure" circuit breaker.
  2. No hard USD budget cap per task or per batch run (`BvTokenCounterCard.tsx` only counts after the fact).
  3. When `ask_human` triggers or a batch finishes while away from desk, there is no mobile/Slack/push notification or remote approval channel.
- **What Must Be Resolved for 10/10:**
  - **Safe Batch Mode:** Auto-branch or Git worktree per task + configurable "Halt batch if tests/build fail" circuit breaker.
  - **Hard Spend Caps:** Max \$X per task / \$Y per batch with graceful pause-and-ask before exceeding.
  - Mobile-friendly read/approve companion (or Slack/Telegram bot relay for `ask_human` & run completion alerts).

---

### 19. Greg Holloway — Application Security (AppSec) Auditor
- **Mindset:** Adversarial security researcher; reads source code, inspects network traffic, checks filesystem permissions, and actively tries to break tools before trusting them with proprietary repos or keys.
- **Week Log:**
  - *Day 1:* Immediately inspected `bridge/plugins.ts`, `bridge/preview.ts`, and `storageManager.ts`. Gave high marks to `bridge/preview.ts` (unguessable per-folder preview tokens, strict CSP `sandbox` *without* `allow-same-origin`) and loopback origin checks (`README.md:100`).
  - *Day 2–3:* **Red flags everywhere:**
    1. Found every API key and MCP OAuth token (`userApiKeys`, `mcpSecrets`) stored in **plaintext JSON** at `config/secrets.json`, directly contradicting `OAuthConnectModal.tsx:945` (`"Stored encrypted..."`).
    2. Found `src/lib/storageManager.ts:630` reading `config/secrets.json` via `callMcpTool('mcp-filesystem', 'read_file', ...)`—meaning if `mcp-filesystem` is inside default storage (`~/.ergo`), secrets live inside the same root boundary!
    3. Tested prompt injection via a malicious `README.md` / fetched webpage (`mcp-fetch`): when `run_command` or `write_file` has `autoApprove` toggled on, there's no taint-tracking or command-pattern guardrail.
  - *Day 4–7:* Useful for organizing pentest findings in `TODO.md` + `VisualDiffModal`, **but** refused to put any production client API keys or tokens into `config/secrets.json`.
- **Final Score:** **3 / 10** | **Pay Monthly?** **No (security blocker)**
- **Exact Friction Points:**
  1. Plaintext `config/secrets.json` (`bridge/plugins.ts`, `storageManager.ts`) despite UI claiming encryption (`OAuthConnectModal.tsx:945`).
  2. `config/secrets.json` is reachable via `mcp-filesystem` `read_file` when `~/.ergo` is an Allowed Root (`storageManager.ts:630`)—an AI agent could potentially read/exfiltrate user API keys if `~/.ergo` is scoped!
  3. No secret redaction/blocking filter on LLM outbound prompts or terminal/MCP tool outputs, and no command-pattern denylist for `run_command`.
- **What Must Be Resolved for 10/10:**
  - Move all secrets to **OS Keychain** (or AES-256-GCM encrypted vault with OS keychain master key) and **hard-block** `config/secrets.json` / `.env*` / `~/.ssh` from `mcp-filesystem` & `codeIndex` reads.
  - Fix misleading `"Stored encrypted"` UI copy immediately until real encryption ships.
  - Automatic secret/PII redaction scanner before sending tool output to cloud LLMs + granular `run_command` policy rules.

---

### 20. Danielle Brooks — Online Course Creator & Educator
- **Mindset:** Creates interactive coding/data literacy courses, Markdown lessons, quizzes, and starter repos; non-expert coder who hates wasting money on tools that duplicate ChatGPT.
- **Week Log:**
  - *Day 1:* Struggled with Bridge setup + choosing a provider (`OnboardingScreen.tsx`), nearly bounced when `node-pty` / CLI wording made it feel like a hardcore dev IDE.
  - *Day 2–4:* Once past setup, built 6 interactive HTML/JS lesson quizzes and student starter projects using `Direct Mode` + `LivePreviewPane.tsx`! Loved seeing the quiz render live inside the Preview tab and toggling Mobile view (`390px`) to check how students see it on phones.
  - *Day 5–7:* Tried organizing a 12-module curriculum in `TODO.md` + `KanbanBoard.tsx`, then wanted to export clean student-ready lesson packets (`.md` + `.html` bundle or `.pdf`) and index her existing 40 Markdown lesson scripts (`codeIndex.ts` skipped `.md`!). Also hit `VisualDiffModal.tsx` when an AI edit accidentally overwrote part of a lesson—whole-file discard meant losing the good paragraphs along with the bad ones!
- **Final Score:** **6 / 10** | **Pay Monthly?** **Not yet**
- **Exact Friction Points:**
  1. Steep non-developer onboarding (`Bridge`, `CLI`, `local model` technical jargon).
  2. Existing `.md` lesson library isn't searchable via `code_search` (`codeIndex.ts:54`), forcing manual `@file` tagging every time.
  3. `VisualDiffModal.tsx` lacks hunk/paragraph-level partial revert, and `handleExportProject` only dumps raw `TODO.md` files instead of clean HTML/PDF/Zip lesson bundles.
- **What Must Be Resolved for 10/10:**
  - Guided 2-minute "Creator Onboarding" with optional managed trial credits (no Bridge required for docs/web-preview tasks).
  - Semantic indexing of Markdown/text knowledge files per project.
  - Hunk-level diff accept/reject + 1-click "Export Bundle (ZIP / PDF / HTML)" for deliverables.

---

## 3. Actionable Implementation Plan (Prioritized Roadmap)

Every recommendation below maps directly to the customer blockers above and references exact target files in Ergo.

### Priority P0 — Trust, Security & First-5-Minutes Blockers (Lifts scores by +2.5 to +4.0 across 15/20 personas)

#### P0.1: Encrypt Secrets & Hard-Block Credential Paths from Agent Tools
- **Customers Unblocked:** Greg (#19: 3→7), Claire (#10: 1→4), Elena (#4: 3→5), All Enterprise/Security users
- **Current Defect:** `bridge/plugins.ts` & `src/lib/storageManager.ts` store API keys & MCP tokens in plaintext `config/secrets.json` while `OAuthConnectModal.tsx:945` falsely claims `"Stored encrypted"`. `storageManager.ts:630` even reads `secrets.json` through `mcp-filesystem`.
- **Implementation Spec:**
  1. Move secrets retrieval/persistence out of `mcp-filesystem` into dedicated Bridge-only authenticated endpoints (`/api/secrets/*` unavailable to AI tools).
  2. Encrypt `config/secrets.json` using OS keychain-backed AES-256-GCM (or native OS keychain via `desktop/` Electron `safeStorage` / `keytar`), with immediate accurate UI copy in `OAuthConnectModal.tsx`.
  3. Add a hard path denylist in `bridge/plugins.ts` (`read_file`, `search_files`, `write_file`, `edit_file`) and `src/lib/codeIndex/codeIndex.ts` blocking `config/secrets.json`, `.env*`, `*.pem`, `*.key`, and `~/.ssh`.
- **Target Files:** `bridge/plugins.ts`, `desktop/src/main.ts`, `src/lib/storageManager.ts`, `src/components/OAuthConnectModal.tsx`, `src/lib/codeIndex/codeIndex.ts`.

#### P0.2: Zero-Friction Onboarding + Role-Adaptive Setup + Honest Local Model UX
- **Customers Unblocked:** Nadia (#6: 3→5), Hannah (#8: 4→6), Rachel (#12: 6→8), Toby (#5: 4→6), Andre (#17: 5→7), Danielle (#20: 6→8)
- **Current Defect:** `OnboardingScreen.tsx` forces every user through `Bridge → CLI/API Key → 509MB Qwen 0.5B` with developer-only framing and no clear distinction between the 0.5B helper vs real coding models.
- **Implementation Spec:**
  1. Add a lightweight Step 0 Role Selector (`Engineering / Code`, `Product / Ops / Marketing`, `Docs / Research`) that adapts terminology and hides CLI agent installs (`claude`, `codex`, `agy`) unless selected.
  2. Clarify Local Model step (`LocalModelSetup.tsx`): rename to *"Local Fast Helper (Qwen 0.5B — autocomplete & task triage)"* and add a 1-click **Ollama Auto-Detect & Recommended Model Picker** (e.g., `qwen2.5-coder:7b` / `14b`) for true offline execution.
  3. Add a **Browser-Only Preview / Demo Sandbox Mode** (optional managed trial token or Web File System Access fallback) so skeptical non-coders can draft tasks, run a sample task, and preview output *before* installing the desktop Bridge binary.
- **Target Files:** `src/components/OnboardingScreen.tsx`, `src/components/LocalModelSetup.tsx`, `src/lib/localModel/decisions.ts`, `src/App.tsx`.

#### P0.3: Pre-Run Cost Estimates & Hard Spend Caps (Circuit Breakers)
- **Customers Unblocked:** Maya (#18: 7→9), Devon (#3: 8→9), Gabriel (#7: 5→7), Toby (#5: 4→6), Victor (#9: 6→7)
- **Current Defect:** `BvTokenCounterCard.tsx` only reports spend during/after execution; `escalation.ts` & `BatchRunModal.tsx` can burn unexpected API dollars or weekly subscription quota silently.
- **Implementation Spec:**
  1. Show an **Estimated Cost Range** in `RunTaskDialog.tsx` and `BatchRunModal.tsx` using `autoRouter.ts` (`blendedPrice`) + `taskRating` complexity before clicking Run.
  2. Add **Max Spend Cap per Task (`$`)** and **Max Batch Cap (`$`)** in Settings → Permissions / Models (`AgentPipelineOptions`), plus a **"Confirm before escalating tier"** toggle in `escalation.ts`.
  3. Pause execution cleanly (preserving state via `SteeringQueue` / continuation) when spend reaches 100% of cap, prompting the user to approve +\$X or stop.
- **Target Files:** `src/components/RunTaskDialog.tsx`, `src/components/BatchRunModal.tsx`, `src/components/BvTokenCounterCard.tsx`, `src/lib/agentPipeline/escalation.ts`, `src/lib/agentPipeline/index.ts`, `src/types/index.ts`.

---

### Priority P1 — Core Engineering & Agent Safety Upgrades (Lifts developer & power-user scores to 8–10)

#### P1.1: Ephemeral Git Worktrees & In-App "Commit + PR" Workflow
- **Customers Unblocked:** Marcus (#1: 5→8), Elena (#4: 3→6), Maya (#18: 7→9), Liam (#15: 7→9), Sofia (#16: 8→9)
- **Current Defect:** Agents edit the live working tree (`bridge/ideGit.ts` only saves `git-base.json` snapshots); parallel runs (`BatchRunModal.tsx`) collide; `VisualDiffModal.tsx` has revert but no commit/branch/PR flow.
- **Implementation Spec:**
  1. Implement Phase 6 from `docs/COMPETITIVE_AUDIT_AND_ROADMAP.md`: add `createWorktree`, `mergeWorktree`, and `cleanupWorktree` in `bridge/ideGit.ts` (`.ergo/worktrees/<runId>`), enabled by default for parallel runs and batch runs ("Safe Mode").
  2. Add **"Halt Batch on Test/Build Failure"** toggle in `BatchRunModal.tsx`.
  3. Add **Hunk-Level Discard** + **"Commit & Open GitHub PR"** right inside `VisualDiffModal.tsx` (using connected GitHub MCP / `gh` CLI).
- **Target Files:** `bridge/ideGit.ts`, `bridge/plugins.ts`, `src/lib/agentPipeline/manager.ts`, `src/components/VisualDiffModal.tsx`, `src/components/BatchRunModal.tsx`, `src/components/RunTaskDialog.tsx`.

#### P1.2: AST-Aware Semantic Code Index (`web-tree-sitter`) + Configurable Extensions & `.ergoignore`
- **Customers Unblocked:** Marcus (#1: 5→7), Devon (#3: 8→9), Elena (#4: 3→6), Sofia (#16: 8→10), Gabriel (#7: 5→7), Dr. Owen (#13: 5→7), Keiko (#14: 4→7)
- **Current Defect:** `src/lib/codeIndex/codeIndex.ts` slices rigidly at `CHUNK_LINES = 30`, skips `.md`/`.mdx`/`.yaml`/`.json`/`.ipynb`/`.gd`/`.tex`, and lacks `.ergoignore`.
- **Implementation Spec:**
  1. Replace fixed 30-line slicing with `web-tree-sitter` AST symbol boundaries (TS/JS, Python, Go, Rust, C/C++, HTML/CSS) keeping full function/class bodies intact with signature headers (Phase 3 of roadmap).
  2. Add per-folder **Index Presets & Custom Extensions** in Settings → Folders:
     - *Code + Configs* (`.yaml`, `.yml`, `.json`, `.toml`, `Dockerfile`, `.tf`)
     - *Docs & Knowledge* (`.md`, `.mdx`, `.txt`, `.tex`, `.bib`)
     - *Game Engines* (`.gd`, `.tscn`, `.tres`, `.hlsl`, `.glsl`)
     - *Notebooks* (cell-aware `.ipynb` extraction)
  3. Respect `.ergoignore` (and `.gitignore`) in `codeIndex.ts` so vendor HALs/SDKs don't blow the `20,000` file cap.
- **Target Files:** `src/lib/codeIndex/codeIndex.ts`, `bridge/plugins.ts`, `src/components/McpHubModal.tsx` (Folders section).

#### P1.3: Daemon-Backed Cron Scheduler & Granular `run_command` Policies
- **Customers Unblocked:** Elena (#4: 3→6), Samir (#11: 2→5), Andre (#17: 5→7), Maya (#18: 7→8), Keiko (#14: 4→6)
- **Current Defect:** `src/lib/taskScheduler.ts` only polls while the browser tab is open; `run_command` only has a binary `autoApprove` boolean.
- **Implementation Spec:**
  1. Persist scheduled jobs to `~/.ergo/config/schedules.json` and run a lightweight scheduler loop inside **Ergo Bridge** (`bridge/standalone.ts` / `bridge/plugins.ts`) so cron/one-off tasks fire even when the browser is closed, logging runs to `.ergo/runs/`.
  2. Add regex **Command Allow/Deny Rules** under Settings → Permissions (e.g., auto-allow `npm test`, `pytest`, `terraform plan`; always prompt/block `rm -rf`, `git push --force`, `terraform apply`) + configurable command timeout (`timeoutMs`).
- **Target Files:** `src/lib/taskScheduler.ts`, `bridge/plugins.ts`, `bridge/standalone.ts`, `src/lib/agentPipeline/toolExecutor.ts`, `src/components/SettingsScreen.tsx`.

#### P1.4: True Mid-Flight "Pause & Steer" Gate + Dev-Server Console Proxy
- **Customers Unblocked:** Priya (#2: 7→9), Liam (#15: 7→8), Marcus (#1: 5→6), Danielle (#20: 6→7)
- **Current Defect:** `SteeringQueue.ts` queues messages passively until round end; `LivePreviewPane.tsx` has zero console telemetry for Vite/Next.js dev servers.
- **Implementation Spec:**
  1. Add an explicit **Pause Run** button in `AgentLiveStatus.tsx` / `BriefPane.tsx` that sets `isPaused` in `SteeringQueue` / `manager.ts` before the next tool call executes, showing a steering/resume bar (`"Paused before edit_file — adjust instructions or Resume"`).
  2. Add an optional HTTP/WS dev-server proxy route in `bridge/preview.ts` (injecting the same console/error relay script into proxied HTML responses) so Vite/Next.js apps get live console + runtime error capture in `LivePreviewPane.tsx`.
  3. Surface Playwright/test screenshots and traces inline inside `RunTimelineView.tsx`.
- **Target Files:** `src/lib/agentPipeline/steeringQueue.ts`, `src/lib/agentPipeline/providerLoop.ts`, `src/components/AgentLiveStatus.tsx`, `bridge/preview.ts`, `src/components/LivePreviewPane.tsx`, `src/components/RunTimelineView.tsx`.

---

### Priority P2 — Knowledge Worker, Non-Coder & Ecosystem Unlocks (Converts 1–6 scores into 7–9)

#### P2.1: Real 1-Click OAuth & High-Demand MCP Connectors (Google, Slack, Notion, Linear, Jira, Figma, Sheets)
- **Customers Unblocked:** Nadia (#6: 3→7), Rachel (#12: 6→9), Hannah (#8: 4→7), Liam (#15: 7→9), Andre (#17: 5→8)
- **Current Defect:** `OAuthConnectModal.tsx` requires manual developer tokens for Slack/Notion, fakes Google Calendar OAuth (`oauth_connected` fallback), and lacks Linear, Jira, Figma, Google Sheets, and HubSpot.
- **Implementation Spec:**
  1. Remove the broken blank-token Google placeholder in `OAuthConnectModal.tsx` & `bridge/plugins.ts`; implement real PKCE/localhost-callback OAuth flows for **Google Workspace (Drive/Docs/Sheets/Calendar)**, **Slack**, **Notion**, **Linear**, **Jira**, and **Figma**.
  2. Add `mcp-linear`, `mcp-jira`, `mcp-figma`, and `mcp-gsheets` presets to `INITIAL_MCP_SERVERS` with bidirectional task sync ("Import Linear/Jira issue to `TODO.md`" + "Post completion summary back").
- **Target Files:** `src/components/OAuthConnectModal.tsx`, `bridge/plugins.ts`, `src/lib/mcpClient.ts`, `src/lib/demoData.ts`.

#### P2.2: Local Document Parsing (PDF, DOCX, XLSX, CSV) & Multi-Format Preview + Rich Export
- **Customers Unblocked:** Claire (#10: 1→6), Samir (#11: 2→7), Gabriel (#7: 5→8), Dr. Owen (#13: 5→8), Danielle (#20: 6→9)
- **Current Defect:** Non-text office formats (`.pdf`, `.docx`, `.xlsx`) cannot be read or indexed; `LivePreviewPane.tsx` only previews HTML; `handleExportProject` only triggers raw `.md` downloads.
- **Implementation Spec:**
  1. Add local Bridge extractors (`pdf-parse` / `mammoth` / `xlsx`) exposing read-only extraction + indexing in `.ergo/memory/` (`memoryStore.ts`), strictly opt-in per project.
  2. Extend `LivePreviewPane.tsx` into an **Artifact Previewer**: sortable CSV/XLSX tables, PNG/SVG image/plot gallery, embedded PDF viewer, and Mermaid diagrams (`mermaid` in `MarkdownRenderer.tsx` & `BriefPane.tsx` — Phase 5 of roadmap).
  3. Replace sequential `.md` download in `App.tsx:4868` with an **Export Wizard**: Markdown Bundle (`.zip`), Executive Summary (`.pdf` / `.html`), or Cost & Sprint CSV.
- **Target Files:** `bridge/plugins.ts`, `src/lib/memory/memoryStore.ts`, `src/components/LivePreviewPane.tsx`, `src/components/MarkdownRenderer.tsx`, `src/components/BriefPane.tsx`, `src/App.tsx`.

#### P2.3: Local Model Single-Loop Reliability + Project Cost Dashboard + Vim/Kanban Polish
- **Customers Unblocked:** Toby (#5: 4→8), Victor (#9: 6→8), Marcus (#1: 5→9), Keiko (#14: 4→7)
- **Implementation Spec:**
  1. Add a **Compact Single-Loop Adapter** in `providerLoop.ts` / `autoRouter.ts` for 7B–14B Ollama models (simpler JSON-free tool prompt, strict context cap, automatic format recovery).
  2. Add a **Project Usage & Spend Summary** view (total USD, cost per task/model, CSV export) powered by `BvTokenCounterCard` run logs.
  3. Add Kanban metadata badges (priority, due date, tags) + allow dragging queued cards + global Vim keymap preset.
- **Target Files:** `src/lib/agentPipeline/providerLoop.ts`, `src/lib/agentPipeline/autoRouter.ts`, `src/components/KanbanBoard.tsx`, `src/components/SettingsScreen.tsx`.

---

### Priority P3 — Team Collaboration, Sync & Mobile Companion (Unlocks SaaS Team Tier)

#### P3.1: Team Sync, Shareable Review Links & Mobile Approval Relay
- **Customers Unblocked:** Victor (#9: 6→9.5), Nadia (#6: 3→9), Maya (#18: 7→10), Rachel (#12: 6→9.5)
- **Implementation Spec:**
  1. Git-backed or encrypted cloud-synced Team Workspaces (`TODO.md`, `TASK_CONTEXT.md`, Kanban state, run timelines) with assignees, `@mentions`, and read/write/approve roles.
  2. Responsive mobile layout (`src/styles/views.css` & `detail.css`) + Slack/Push notifications when `ask_human`, budget caps, or `BatchRun` pipelines complete or fail.
  3. 1-click **"Share Read-Only Run / Preview Snapshot"** for clients and non-Ergo stakeholders.
- **Target Files:** `src/styles/views.css`, `src/styles/detail.css`, `src/lib/storageManager.ts`, `src/App.tsx`, `bridge/plugins.ts`.

---

## 4. Projected Score Impact Summary

| Milestone | Scope Included | Projected Mean Score | Projected Paid Conversion |
|:---|:---|:---:|:---:|
| **Baseline (Today)** | Current Ergo codebase | **4.95 / 10** | **20%** (4/20) |
| **After P0 (2–3 weeks)** | Encrypted secrets, role onboarding, spend caps | **6.25 / 10** | **30%** (6/20) |
| **After P1 (1–2 months)** | Git worktrees, `web-tree-sitter` + doc indexing, Bridge cron, Pause & dev-server proxy | **7.70 / 10** | **60%** (12/20) |
| **After P2 + P3 (3–4 months)** | Real 1-click OAuth (Linear/Jira/Slack/Notion/Figma/Google), PDF/DOCX/XLSX, Team sync & Mobile relay | **8.85 / 10** | **85%** (17/20) |
