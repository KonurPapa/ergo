# Ergo Critical Customer Simulation & Action Plan (Post-Hardening Re-Evaluation)

**Date:** 2026-12-03  
**Mode:** Re-evaluation (`2026-11-29` baseline follow-up after Steps 1–8 engineering hardening)  
**Verified Check Baseline:** `npm test` (`43/43` passing, `0` skipped), `npm run build` (`tsc -b && vite build`), `npm run lint` (`oxlint`, `0` errors, `14` pre-existing warnings), `npm --prefix desktop run typecheck` (`tsc -p tsconfig.json`, `0` errors)

---

## 1. Executive Summary & Scoreboard

- **Overall Mean Score:** **5.88 / 10** *(up from 4.95 on 2026-11-28 and 5.60 on 2026-11-29)*
- **Median Score:** **5.75 / 10**
- **Willingness to Pay (Strict `Yes`):** **20% (4 / 20)** · **Conditional:** **30% (6 / 20)** · **No:** **50% (10 / 20)**

Between 2026-11-29 and 2026-12-03, Ergo closed almost every high-severity **engineering, security, cost-control, and offline-reliability** defect uncovered in prior audits: Bridge endpoints and WebSocket `/api/pty` are now protected by constant-time Bearer token auth (`bridge/plugins.ts`, `src/lib/bridgeClient.ts`, `desktop/src/main.ts`); secret paths and deny policies share one zero-Node source of truth (`src/lib/secretPaths.ts`, `src/lib/commandPolicy.ts`) enforced across both agent tool execution and MCP `run_command`; Air-Gap mode synchronizes directly to the Bridge (`POST /api/config/air-gap`) and disables remote embedding downloads and external CDN imports; scheduled jobs run headlessly even with zero open browser tabs (`bridge/scheduler.ts`); Split-view supports per-hunk revert alongside a new Visual Image Diff (`VisualDiffModal.tsx`); and five core SaaS MCP connectors (`mcp-slack`, `mcp-notion`, `mcp-gcal`, `mcp-salesforce`, `mcp-zapier`) now run real REST operations instead of placeholders.

However, Ergo's overall score remains bounded near **5.88 / 10** by **structural product ceilings** that cannot be patched cleanly in single-turn utility PRs: a single-player local-first architecture (zero team/cloud sync, RBAC, or SSO), developer-centric onboarding and OAuth configuration (`ERGO_OAUTH_CLIENT_ID_*` / API key pasting), and missing domain-native workflows for legal redlining, `.parquet`/DuckDB analytics, and cross-lane keyboard Kanban workflows.

### Cohort Scoreboard

| # | Persona | Archetype | Tech Level | Top Use Case | Score (0–10) | Willing to Pay? | Biggest Blocker / Friction |
|---|---------|-----------|------------|--------------|--------------|-----------------|----------------------------|
| 1 | Maya Lin | Senior Staff Engineer | Expert | Multi-worktree agent coding & hunk review | 7.5 | Yes (\$20/mo) | Parallel batches lack `stopOnFailure`; no remote SSH Bridge |
| 2 | Marcus Vance | Principal AppSec Engineer | Expert | Audited local automation & policy-gated shells | 7.2 | Conditional (\$25/mo) | Bridge token can hit `sessionStorage`/`localStorage`; `.vault-key` instead of OS keychain/macOS Keychain `safeStorage` |
| 3 | Devon Reyes | Indie Solo Founder | High | Vibe-coding MVP + console/fetch preview | 6.5 | Yes (\$15/mo) | Still BYOK/Bridge setup with no hosted trial credits or 1-click cloud deploy |
| 4 | Chloe Morales | Junior Developer | Novice | Guided bug fixes with spend & undo safety | 5.5 | No | Onboarding still surfaces CLI/port `5174` concepts; 0.5B helper model weak on real code |
| 5 | Tariq Al-Mansoor | DevOps / SRE Engineer | Expert | Headless cron health checks & incident triage | 6.4 | Conditional (\$15/mo) | No Docker/systemd server packaging; lacks K8s/Terraform/Datadog MCPs |
| 6 | Priya Nair | ML / Data Engineer | High | Notebook indexing & local CSV/Ollama analysis | 5.6 | No | No `.parquet`/Arrow/DuckDB parser; table preview capped at 100 default rows (`1_000` max) |
| 7 | Liam O'Connor | Game Developer (Godot) | High | GDScript indexing + sprite/texture diffing | 6.7 | Yes (\$15/mo) | Lacks 3D/audio preview and built-in Godot MCP preset |
| 8 | Hannah Cho | Product Manager | Moderate | Cross-project briefs, Slack/Notion/GCal & PDF export | 5.8 | Conditional (\$15/mo) | Single-player only; 1-click Google/Linear OAuth requires custom client IDs; no Kanban search/filter |
| 9 | David Kim | Engineering Manager | Moderate | All-projects spend rollup & batch oversight | 6.1 | No *(personal \$20/mo Yes)* | Spend rollup only tracks one workstation; zero multi-dev telemetry or cycle metrics |
| 10 | Rachel Torres | Executive Assistant / Ops | Low | Morning GCal/Slack/Notion digests & PDF packets | 4.6 | No | Must paste tokens/OAuth IDs; local Bridge & cron/markdown metaphors intimidate non-coders |
| 11 | Elena Rostova | Technical Writer | Moderate | Markdown/PDF/DOCX drafting & HTML/PDF export | 5.2 | No | Lacks word-level prose redlines & CMS (Ghost/WordPress) connectors |
| 12 | Dr. Aris Thorne | Academic Researcher | Moderate | Paper extraction, `.ipynb`, Air-Gapped Ollama notes | 5.7 | Conditional (\$10/mo) | `docParser.ts` truncates long PDFs (`DEFAULT_MAX_CHARS = 30_000`); no Zotero/arXiv MCP |
| 13 | Victoria Sterling | Legal / Compliance Analyst | Low | Air-gapped contract review & `.docx`/`.pdf` parsing | 4.5 | No | `mammoth.extractRawText` strips Track Changes/comments/redlines; no OCR on scanned PDFs |
| 14 | Raj Patel | Financial / Business Analyst | Moderate | Multi-sheet `.xlsx` tables & Salesforce SOQL reports | 5.1 | No | Read-only Excel extraction (cannot write/update formulas/workbooks); Salesforce requires manual endpoint+token |
| 15 | Sora Takahashi | UX / UI Designer | Moderate | Visual Image Diff + responsive device preview | 6.2 | Conditional (\$15/mo) | Sandboxed preview iframe blocks click-to-inspect DOM editing; Figma requires custom PKCE client ID |
| 16 | Jordan Blake | Sales / Account Executive | Low | Salesforce + Slack + Zapier pipeline prep | 4.4 | No | Desktop Bridge + developer OAuth modal too heavy; no HubSpot/Gmail Chrome sidebar |
| 17 | Samir Haddad | IT Admin / Helpdesk Lead | High | Policy-locked `run_command`, Jira/Slack & CSV logs | 5.4 | No | `.ergo/config/settings.json` is user-editable (no MDM/GPO policy lock or Okta SCIM) |
| 18 | Gideon Brooks | Enterprise CISO Evaluator | High | Air-gap guarantees, auth boundary & compliance check | 5.5 | No | No SSO/SAML/RBAC, no SOC 2 Type II, no centralized SIEM forwarding |
| 19 | Nora Lindqvist | Accessibility Power User | High | Keyboard-driven board, timeline pause & dialogs | 5.8 | Conditional (\$15/mo) | `⌥↑`/`⌥↓` moves cards within lane only (no keyboard cross-lane move); no shortcut palette or axe E2E suite |
| 20 | Kieran Wolfe | Air-Gapped / Privacy Purist | Expert | Zero-egress local execution + encrypted local storage | 7.8 | Yes (\$20/mo) | Offline semantic embeddings assume pre-cached HF ONNX weights; default 0.5B model requires separate 14B+ Ollama setup |

### Top 5 Systemic Friction Clusters Across the Cohort

1. **Single-Player Local-First Ceiling (Affects PM, EM, CISO, IT Admin, EA, Sales — 6/20 personas):** Ergo stores state locally in Markdown and `<storageDir>` files with zero team sync, shared boards, RBAC, SSO/SAML, or centrally managed MDM settings lock. Even with accurate cross-project spend rollups (`ProjectUsagePanel.tsx`), managers cannot aggregate spend or progress across a team.
2. **Non-Developer Onboarding & OAuth Credential Wall (Affects EA, Sales, Legal, Junior Dev, Designer, PM — 6/20 personas):** While `OAuthConnectModal.tsx` now honestly hides fake 1-click claims when `pkceCapabilities` lacks a bundled client ID, business users still hit a wall needing custom OAuth app credentials (`ERGO_OAUTH_CLIENT_ID_*`), API keys, or Salesforce instance URLs plus Bridge installation before doing basic SaaS work.
3. **Domain File & Workflow Gaps Beyond Software/Web (Affects ML, Legal, Finance, Writer, Academic — 5/20 personas):** `bridge/docParser.ts` handles `.pdf`, `.docx`, `.xlsx`, `.xls`, `.csv`, and `.tsv`, but throws on `.parquet`, truncates PDFs at `DEFAULT_MAX_CHARS = 30_000` (max `200_000`), caps default table rows at `100` (`1_000` max), extracts `.docx` via `mammoth.extractRawText` (losing Track Changes/redlines), and offers no write-back to `.xlsx`/`.docx`.
4. **No Native Cloud Sandbox / Remote Host Execution (Affects Vibe Coder, Staff Eng, SRE, ML Eng — 4/20 personas):** Power engineers want SSH/DevContainer remote Bridge execution for beefy cloud/GPU boxes; solo builders and juniors want zero-setup hosted trials without installing a Bridge or managing CLI logins.
5. **Discoverability & Keyboard Completeness in Kanban / Shortcuts (Affects A11y, PM, Junior Dev — 3/20 personas):** `parseInlineTaskMetadata` parses priority, owner, due date, and tags, yet `KanbanBoard.tsx` still lacks board filtering/search chips, a global shortcut modal, and keyboard cross-lane transfer (`⌥↑`/`⌥↓` only reorders within a column).

---

## 2. Simulated 1-Week Customer Trials

### 1. Maya Lin — Senior Staff Engineer (`codebase`)
- **Day 1–2:** Connects local Claude subscription and tests `codeIndex.ts` on a monorepo with generated protobufs and `.ergoignore` `!` negation rules; `createIgnoreMatcher` cleanly re-includes selected generated interfaces while ignoring `dist/`. Checks `npm test` (`43/43` pass) directly in the repo.
- **Day 3–4:** Launches a 4-task parallel refactor via `BatchRunModal.tsx`; appreciates that `All at once` automatically checks `Isolated worktrees` (`setUseWorktree(true)`) and sets a hard `$12` batch spend cap (`batchBudgetRef`). Pauses an errant solo run directly from `RunTimelineView.tsx` to redirect it.
- **Day 5–7:** Reviews diffs in `VisualDiffModal.tsx` Split mode and discards one noisy logging hunk cleanly via the new Split-mode hunk revert (`buildSplitRows` + `handleDiscardHunk`). Hits two real limits: parallel batches cannot toggle `Halt on failure` (`{!parallel && ...}` in `BatchRunModal.tsx`), and she cannot target her remote Linux build box over SSH. Also notes the `1,803.74 kB` Vite JS chunk during production builds.
- **Score:** **7.5 / 10** · **Willingness to Pay:** **Yes (\$20/mo)**
- **Top 3 Friction Points:**
  1. `BatchRunModal.tsx` disables `stopOnFailure` in `parallel` mode instead of cancelling sibling queued/active runs on first failure.
  2. No remote SSH / DevContainer Bridge mode for cloud workstations.
  3. Frontend tests are pure Node `node:test` modules — zero browser/Playwright E2E tests covering React + live Bridge flows.
- **Path to 10/10:** Add `stopOnFailure` support for parallel batches, ship SSH-tunneled Bridge auto-forwarding, and add Playwright smoke tests + Vite code-splitting.

### 2. Marcus Vance — Principal Security / AppSec Engineer (`security`)
- **Day 1–2:** Audits `bridge/plugins.ts`, `src/lib/secretPaths.ts`, and `src/lib/commandPolicy.ts`. Verifies `guardBridgeRequest` rejects unauthenticated `/api/*` calls and WebSocket `/api/pty` upgrades using constant-time `timingSafeEqual` (`validateBridgeToken`), `.bridge-token` is written `0o600`, and `/api/storage/config` returns `requiresAuth: true` without leaking the token.
- **Day 3–4:** Tests prompt-injection resistance: tries `printenv`, reading `.bridge-token`, `.vault-key`, and `.env.production` inside both `toolExecutor.ts` and `/api/mcp/tools/call` `run_command`. All are blocked by `commandTouchesBlockedSecretPath` and shared `evaluateCommandPolicy`. Confirms verifier empty `allowedWritePaths` (`[]`) blocks file mutations regardless of `scope.readOnly`. Tests dev-server proxy and confirms `POST`/`DELETE` return HTTP `405`.
- **Day 5–7:** Reviews browser/desktop storage boundaries: notes `bridgeClient.ts` can read/store the session token via `sessionStorage`/`localStorage` (exposed if any XSS ever landed in rendered markdown/preview), `.bridge/secretsVault.ts` still uses a local `.vault-key` file rather than Electron OS `safeStorage` / macOS Keychain, and there is no downloadable tamper-evident JSON audit bundle.
- **Score:** **7.2 / 10** · **Willingness to Pay:** **Conditional (\$25/mo with OS Keychain + immutable audit export)**
- **Top 3 Friction Points:**
  1. Vault master key rests in filesystem `.vault-key` instead of OS keychain (`safeStorage` / `libsecret` / Keychain).
  2. Bridge token persistence in web storage (`sessionStorage`/`localStorage`) weakens defense-in-depth vs `HttpOnly` cookie or memory-only Electron IPC.
  3. No structured SIEM/compliance audit log export view.
- **Path to 10/10:** Move `.vault-key` wrapping to Electron `safeStorage` / OS keyring, keep tokens strictly in memory + `HttpOnly` cookie for local web, and ship signed JSONL run audit exports.

### 3. Devon Reyes — Indie Solo Founder / Vibe Coder (`product/web`)
- **Day 1–2:** Spins up a landing page + Express dev server, opens `LivePreviewPane.tsx` across Mobile (`390px`), Tablet (`768px`), and Desktop viewports. Deliberately breaks an API call (`500`) and immediately sees the `window.fetch` failure logged cleanly in the Console drawer thanks to `CONSOLE_BRIDGE_SCRIPT` upgrades in `bridge/preview.ts`.
- **Day 3–4:** Uses `RunTaskDialog.tsx` `Max spend ($)` (`\$2.00`) and `Isolated worktree` toggles for risky UI rewrites; catches an agent drifting into a weird layout mid-run and uses Pause/Resume in `RunTimelineView.tsx` to steer it back. Uses Image Diff slider in `VisualDiffModal.tsx` to compare updated hero icons.
- **Day 5–7:** Still wishes Ergo included \$5 of hosted starter inference so he didn't have to paste an Anthropic/OpenAI key upfront during onboarding, and wants 1-click deploy MCP integration (Vercel/Cloudflare/Netlify).
- **Score:** **6.5 / 10** · **Willingness to Pay:** **Yes (\$15/mo)**
- **Top 3 Friction Points:**
  1. Zero hosted starter trial or WebContainer browser sandbox — still requires local Bridge + BYOK API key or existing CLI plan.
  2. No one-click Vercel/Cloudflare/Supabase MCP preset out of the box.
  3. Live preview cannot click an element in the sandboxed iframe to feed DOM selectors back into the prompt.
- **Path to 10/10:** Add optional managed starter credits, ship Supabase/Vercel/Cloudflare MCP presets, and support safe `postMessage` element selection in preview frames.

### 4. Chloe Morales — Junior Developer / Bootcamp Grad (`learning`)
- **Day 1–2:** Opens `OnboardingScreen.tsx` and appreciates role selection (`Engineering`), but immediately gets stalled on Bridge detection (`localhost:5174`), terminal launch commands, and `claude`/`codex`/`agy` CLI installation requirements when selecting subscription mode.
- **Day 3–4:** Switches to API key mode and tests the `509 MB` local helper model (`LocalModelSetup.tsx` -> Qwen 2.5 Coder 0.5B). Tries asking it to refactor an async React hook and gets incoherent tool output; learns only in Settings/Air-Gap docs that <7B local models are "Light" and real coding needs 14B+ Ollama or cloud models.
- **Day 5–7:** Once connected to Sonnet with a `$1.50` `Max spend ($)` cap and `Isolated worktree`, loves Split-view hunk undo (`VisualDiffModal.tsx`) so she can revert mistakes line-by-line without panicking about `git reset`.
- **Score:** **5.5 / 10** · **Willingness to Pay:** **No**
- **Top 3 Friction Points:**
  1. `OnboardingScreen.tsx` step 3 installs a `0.5B` model without strongly warning beginners that it cannot replace cloud/14B models for multi-file coding.
  2. CLI subscription setup still involves external terminal auth/npm install edge cases vs Cursor's unified sign-in.
  3. No interactive tutorial project with "Explain this diff for me" beginner prompts.
- **Path to 10/10:** Clarify model capability upfront during Local Helper setup, bundle Electron + zero-terminal one-click bridge setup everywhere, and include an interactive starter repo tutorial.

### 5. Tariq Al-Mansoor — DevOps / SRE Engineer (`infra/ops`)
- **Day 1–2:** Opens `ScheduleTaskModal.tsx`, toggles **Run headlessly on Bridge** (default `true`), sets a cron expression (`*/15 * * * *`), and closes all browser tabs. Inspects `<storageDir>/runs/scheduled/` later and sees `SchedulerService` (`bridge/scheduler.ts`) actually executed the due job via CLI (`executeScheduledJobHeadlessly`) and recorded history (`lastLogPath`).
- **Day 3–4:** Configures `commandDenyPatterns` in `.ergo/config/settings.json` to block `terraform destroy` and `kubectl delete namespace`, verifying both the agent pipeline and MCP `run_command` reject them uniformly (`src/lib/commandPolicy.ts`).
- **Day 5–7:** Wants to deploy Ergo Bridge headless inside an internal Linux container/VM (`ergo-bridge`), but finds no official `Dockerfile`, systemd unit generator, or webhook/PagerDuty/Datadog/Kubernetes MCP tools built in; scheduled failures only update local history instead of notifying Slack automatically.
- **Score:** **6.4 / 10** · **Willingness to Pay:** **Conditional (\$15/mo with headless daemon packaging & failure webhooks)**
- **Top 3 Friction Points:**
  1. No official headless Docker image / systemd unit / CLI daemon wrapper (`ergo-bridge start`) for always-on servers.
  2. Scheduled job failures aren't automatically routed to Slack/webhooks without prompt engineering inside every task.
  3. Missing native Infrastructure MCP presets (AWS/GCP/Kubernetes/Datadog/PagerDuty).
- **Path to 10/10:** Publish a slim `ergo-bridge` headless container + systemd installer, add post-run webhook/Slack notification hooks in `SchedulerService`, and bundle SRE MCP tools.

### 6. Priya Nair — ML / Data Engineer (`data/ml`)
- **Day 1–2:** Opens her ML repo; `codeIndex.ts` (`detectAutoPresets`) detects `.ipynb` notebooks automatically (`notebooks` preset), extracts markdown and code cells via `extractNotebookText` while stripping huge base64 plot blobs cleanly.
- **Day 3–4:** Tries inspecting training metrics stored in `.parquet` and a 50,000-row `.csv`. `bridge/docParser.ts` rejects `.parquet` (`Unsupported document extension ".parquet"`) and limits `.csv` inspection (`DEFAULT_MAX_ROWS = 100`, capped at `1_000` max rows), so `LivePreviewPane.tsx` only previews a small slice.
- **Day 5–7:** Tests local inference via `localhost:11434` Ollama + `Air-Gap` mode; appreciates local model flexibility (`14B+` tier classification), but needs remote SSH execution on her GPU box rather than running locally on her laptop.
- **Score:** **5.6 / 10** · **Willingness to Pay:** **No**
- **Top 3 Friction Points:**
  1. Zero native `.parquet` / Arrow / DuckDB / SQLite schema & sample query inspection in `bridge/docParser.ts`.
  2. Table previews capped at 1,000 rows without summary statistics (min/max/null counts).
  3. No remote SSH Bridge execution on GPU clusters.
- **Path to 10/10:** Add DuckDB/Parquet read-only summary + query tools to `bridge/docParser.ts` and support SSH-forwarded remote Bridge workspaces.

### 7. Liam O'Connor — Game Developer (`gamedev`)
- **Day 1–2:** Points Ergo at a Godot 4 project (`project.godot`). `codeIndex.ts` auto-enables the `gamedev` preset (`detectAutoPresets`), indexing `.gd` scripts cleanly while ignoring imported asset caches via `.ergoignore`.
- **Day 3–4:** Regenerates pixel-art sprites and UI icons in a task, opens `VisualDiffModal.tsx`, and discovers the new **Image Diff (`Side-by-Side` & `Opacity Slider`)** view wired to `/api/git/run-image-diff` (`bridge/ideGit.ts`). Compares pre/post PNG sprites pixel-for-pixel before accepting.
- **Day 5–7:** Looks for built-in Godot scene hierarchy / audio `.wav`/`.ogg` / `.glb` 3D preview inside `LivePreviewPane.tsx` and built-in Godot MCP controls, finding none shipped natively inside Ergo's external MCP catalog.
- **Score:** **6.7 / 10** · **Willingness to Pay:** **Yes (\$15/mo)**
- **Top 3 Friction Points:**
  1. `LivePreviewPane.tsx` handles HTML/Markdown/CSV/XLSX/Images (in Diff) but lacks `.glb`/3D and audio waveform preview.
  2. `buildAstSections` lacks dedicated GDScript/C#/HLSL symbol boundary heuristics compared to JS/TS/Python.
  3. No pre-wired Godot/Unity Bridge preset in `externalMcp.ts`.
- **Path to 10/10:** Add GDScript/C# AST chunking in `codeIndex.ts`, add audio + Three.js `.glb` preview in `LivePreviewPane.tsx`, and surface Godot MCP auto-discovery.

### 8. Hannah Cho — Product Manager (`pm`)
- **Day 1–2:** Selects `Product & Ops` in `OnboardingScreen.tsx` and avoids CLI clutter initially. Opens `OAuthConnectModal.tsx` to connect Slack, Notion, and Google Calendar: glad it no longer claims fake `"1-Click Sign In"` when no bundled client ID exists, and pastes workspace/integration tokens cleanly (`mcp-slack`, `mcp-notion`, `mcp-gcal` execute real API calls!).
- **Day 3–4:** Uses `All projects` view in `ProjectUsagePanel.tsx` to check monthly AI spend across three product folders and exports a crisp stakeholder PDF packet via `"Print / Save as PDF"` (`printExecutiveReport` in `ExportProjectModal.tsx`).
- **Day 5–7:** Tries collaborating with two designers and an engineer: realizes Ergo has **zero shared cloud workspaces, comments, permissions, or live sync**—everyone has separate local Markdown folders. Also tries filtering her 45-card `KanbanBoard.tsx` by `@high` priority or `#q4` tag (even though `parseInlineTaskMetadata` extracts them onto cards) and finds no filter/search bar.
- **Score:** **5.8 / 10** · **Willingness to Pay:** **Conditional (\$15/mo with bundled Google/Linear OAuth + Kanban filtering & shared workspace)**
- **Top 3 Friction Points:**
  1. Strictly single-player local-first — no shared board/brief collaboration or cloud sync.
  2. `OAuthConnectModal.tsx` still requires pasting API tokens or creating custom OAuth apps for Google/Linear/Figma unless `ERGO_OAUTH_CLIENT_ID_*` env vars are provided in a packaged build.
  3. `KanbanBoard.tsx` renders tags/priority/owner badges but lacks search, filter, or sort controls.
- **Path to 10/10:** Add Kanban filter/search bar + hosted OAuth client IDs in official builds, and offer optional encrypted team workspace sync.

### 9. David Kim — Engineering Manager / Tech Lead (`em`)
- **Day 1–2:** Uses `"All projects"` toggle in `ProjectUsagePanel.tsx` (`allProjectsUsage`) to see combined spend and per-workspace costs across 6 repositories, then downloads the aggregated CSV export.
- **Day 3–4:** Sets project budget ceilings cleanly and appreciates strict verifier scope blocking unapproved file changes plus default worktree isolation on parallel batches (`BatchRunModal.tsx`).
- **Day 5–7:** Realizes the `"All projects"` rollup only covers runs executed on *his* laptop—cannot pull sprint burn-down, failure rates, or token spend across his 8-person team. Also misses GitHub PR cycle-time dashboards and parallel `stopOnFailure`.
- **Score:** **6.1 / 10** · **Willingness to Pay:** **No** *(for team license; **\$20/mo** personal Yes)*
- **Top 3 Friction Points:**
  1. Cross-project rollup is machine-local; zero team-wide spend or reliability aggregation.
  2. Missing sprint velocity / pass-fail / verifier rejection analytics over time.
  3. Parallel runs don't support automatic sibling halt on failure.
- **Path to 10/10:** Add optional team telemetry sync (opt-in JSON/S3/Git ledger), run pass/fail outcome analytics in `ProjectUsagePanel.tsx`, and parallel `stopOnFailure`.

### 10. Rachel Torres — Executive Assistant / Operations Lead (`ops`)
- **Day 1–2:** Picks `Product & Ops` onboarding, immediately hits `"Looking for Ergo Bridge..."` / port `5174` / `"Paste your API key"`—needs IT help just to obtain an Anthropic API key and start Bridge.
- **Day 3–4:** Once configured, connects `mcp-gcal` + `mcp-slack` tokens and schedules a daily 7:30 AM headless executive brief (`ScheduleTaskModal.tsx` with `headless: true`). Exports board status to PDF via `ExportProjectModal.tsx`.
- **Day 5–7:** Struggles whenever needing to tweak cron schedules, understand why an agent paused awaiting approval, or integrate Microsoft Outlook / Teams / SharePoint (completely missing). Markdown lane files still feel foreign vs Notion/Asana.
- **Score:** **4.6 / 10** · **Willingness to Pay:** **No**
- **Top 3 Friction Points:**
  1. No Microsoft 365 (Outlook Calendar, Mail, Teams, OneDrive) connectors.
  2. First-run onboarding requires Bridge + external API key/token setup without 1-click consumer OAuth or managed billing.
  3. Technical idioms (`cron`, `Markdown`, `worktree`, `Bridge`) surface throughout modals and settings.
- **Path to 10/10:** Ship Microsoft 365 MCP connectors, friendly natural-language schedule presets (`Every weekday at 8:00 AM` default without raw cron), and managed consumer sign-in.

### 11. Elena Rostova — Technical Writer / Content Marketer (`writing`)
- **Day 1–2:** Chooses `Docs & Research` role; opens `codeIndex.ts` across product docs + markdown guides and renders rich drafts inside `LivePreviewPane.tsx`. Uses `"Print / Save as PDF"` (`ExportProjectModal.tsx`) cleanly for review copies.
- **Day 3–4:** Imports `.docx` SME drafts via `bridge/docParser.ts`, asks an agent to rewrite a guide, and opens `VisualDiffModal.tsx`. Code-oriented line diffs highlight whole paragraphs rather than word-level additions/deletions, making editorial review tedious.
- **Day 5–7:** Looks for CMS publishing MCPs (WordPress, Ghost, Webflow, Contentful) and custom style-guide linting rules (Vale integration) and finds none built in.
- **Score:** **5.2 / 10** · **Willingness to Pay:** **No**
- **Top 3 Friction Points:**
  1. `VisualDiffModal.tsx` lacks a word-level prose diff toggle for long-form markdown/docs.
  2. Zero headless CMS publishing MCPs (Ghost/WordPress/Contentful/Webflow).
  3. UI copy and workspace still orient around code runs, git commits, and branches.
- **Path to 10/10:** Add word-level prose diff view in `VisualDiffModal.tsx`, CMS publishing MCP presets, and native Vale/brand-voice linting workflows.

### 12. Dr. Aris Thorne — Academic Researcher / PhD Student (`research`)
- **Day 1–2:** Enables Air-Gap + local Ollama (`qwen2.5:14b`) and sees `codeIndex.ts` auto-detect research/notebook assets cleanly.
- **Day 3–4:** Runs `docParser.ts` on 6 research PDFs and notices two issues: long appendices get clipped at `DEFAULT_MAX_CHARS = 30_000` (needs manual `maxChars` up to `200_000`), and mathematical equations/tables inside two-column LaTeX PDFs extract with jumbled reading order via `pdf-parse` raw text.
- **Day 5–7:** Searches for Zotero, BibTeX manager, or arXiv/Semantic Scholar MCP connectors; has to script manual `curl` calls when not air-gapped.
- **Score:** **5.7 / 10** · **Willingness to Pay:** **Conditional (\$10/mo academic tier with Zotero/arXiv + paged PDF reader)**
- **Top 3 Friction Points:**
  1. `docParser.ts` truncates at 30k chars by default and lacks page-range extraction (`startPage`/`endPage`) or layout-aware math/table PDF parsing.
  2. Zero Zotero / BibTeX / arXiv / PubMed MCP presets.
  3. No citation-verified grounding check in `verifier.ts` for academic synthesis.
- **Path to 10/10:** Add paged/chunked PDF reading (`startPage`/`endPage`) to `bridge/docParser.ts`, bundle Zotero + arXiv MCP presets, and offer verified academic pricing.

### 13. Victoria Sterling — Legal / Compliance Analyst (`legal`)
- **Day 1–2:** Enables **Air-Gap Mode** (`airGap.ts` + `POST /api/config/air-gap`). Audits network behavior and confirms Bridge strictly refuses external MCPs, remote model catalogs, CLI cloud agents, and even Mermaid CDN dynamic loads (`MarkdownRenderer.tsx`). Huge relief compared to unsealed setups.
- **Day 3–4:** Feeds MSA contracts (`.docx` and `.pdf`) into `bridge/docParser.ts`. Immediately hits a wall: `mammoth.extractRawText` drops **Track Changes, margin comments, headers/footers, and table cell borders**, and scanned exhibit PDFs yield empty text because there is no local OCR fallback (`tesseract`).
- **Day 5–7:** Cannot ask Ergo to produce a clean redlined `.docx` back to opposing counsel (`docParser.ts` is read-only text extraction). Stops using it for contract negotiation by Day 5.
- **Score:** **4.5 / 10** · **Willingness to Pay:** **No**
- **Top 3 Friction Points:**
  1. `mammoth.extractRawText` silently strips `.docx` Track Changes, comments, and formatting; zero `.docx` redline generation.
  2. No local OCR (`tesseract.js` / native CLI) for scanned PDF exhibits.
  3. Diff UI compares raw text/code lines, not legal blacklines.
- **Path to 10/10:** Parse OOXML `<w:ins>`/`<w:del>` revisions and comments natively, support `.docx` redline output, and integrate local OCR fallback for image PDFs.

### 14. Raj Patel — Financial / Business Analyst (`finance`)
- **Day 1–2:** Connects **`mcp-salesforce`** in `OAuthConnectModal.tsx` (appreciating the explicit instance URL + userinfo check in `verifyExternalProviderToken`) and pulls pipeline records via SOQL.
- **Day 3–4:** Opens quarterly `.xlsx` models in `LivePreviewPane.tsx` table preview; multi-sheet switching works nicely, though `docParser.ts` limits previews (`DEFAULT_MAX_ROWS = 100`, max `1_000`) and surfaces cached cell strings rather than live Excel formulas.
- **Day 5–7:** Needs the agent to update budget variance assumptions inside an `.xlsx` workbook and add formatted summary tabs; `docParser.ts` is strictly read-only, so the agent falls back to emitting `.csv` files (`projectExport.ts`), breaking executive formatting. Also misses QuickBooks/NetSuite/Snowflake MCPs.
- **Score:** **5.1 / 10** · **Willingness to Pay:** **No**
- **Top 3 Friction Points:**
  1. Read-only Excel support—no formula-preserving `.xlsx` write/update tool.
  2. `docParser.ts` extracts evaluated values rather than inspecting cell formulas (`sheet[cell].f`), making formula auditing blind.
  3. Missing finance/warehouse MCPs (Snowflake, BigQuery, QuickBooks, Stripe read-only).
- **Path to 10/10:** Expose Excel formula inspection + safe `.xlsx` workbook writer tool (e.g., via `exceljs`) and ship SQL/warehouse MCP connectors.

### 15. Sora Takahashi — UX / UI Designer (`design`)
- **Day 1–2:** Previews a Vite frontend inside `LivePreviewPane.tsx`, toggling Mobile (`390px`), Tablet (`768px`), and Desktop widths and watching console + `fetch` errors live.
- **Day 3–4:** Reviews generated asset and CSS changes in `VisualDiffModal.tsx` using the **Image Diff (`Opacity Slider` & `Side-by-Side`)** view (`fetchRunImageDiff`)—immediately validates SVG/PNG raster updates.
- **Day 5–7:** Wants to click a misaligned button in `LivePreviewPane.tsx` to send its DOM/CSS context straight to the agent ("nudge padding +4px"), which the strict sandboxed iframe blocks without a controlled `postMessage` inspector. Also needs custom Figma OAuth credentials (`ERGO_OAUTH_CLIENT_ID_FIGMA` unset locally) to use 1-click PKCE instead of pasting a Personal Access Token.
- **Score:** **6.2 / 10** · **Willingness to Pay:** **Conditional (\$15/mo with click-to-inspect preview & turnkey Figma OAuth)**
- **Top 3 Friction Points:**
  1. Sandboxed preview iframe lacks a safe click-to-select element relay (`CONSOLE_BRIDGE_SCRIPT` logs console/fetch only).
  2. No side-by-side Figma frame vs live URL visual overlay diff.
  3. Figma 1-click OAuth depends on manually configuring a custom app Client ID locally.
- **Path to 10/10:** Add opt-in click-to-inspect selector telemetry in `CONSOLE_BRIDGE_SCRIPT`, ship default PKCE Client IDs in desktop releases, and allow Figma PNG vs live screenshot overlay diff.

### 16. Jordan Blake — Sales / Account Executive (`sales`)
- **Day 1–2:** Tries onboarding quickly before customer calls; hits developer setup friction (Bridge, API key, folder selection, Salesforce Connected App URL + token paste).
- **Day 3–4:** With an SE's help configuring `mcp-salesforce`, `mcp-slack`, `mcp-gcal`, and `mcp-zapier`, runs an automated morning call-prep workflow headlessly (`ScheduleTaskModal.tsx`) that pulls calendar meetings and account opportunities.
- **Day 5–7:** Never opens Ergo on the road because it is desktop/localhost-bound with no mobile app, no Gmail/HubSpot Chrome extension, and no instant email-thread drafting inside Gmail/Outlook.
- **Score:** **4.4 / 10** · **Willingness to Pay:** **No**
- **Top 3 Friction Points:**
  1. Heavy desktop/Bridge/token onboarding unusable by self-serve AEs.
  2. Zero Gmail/Outlook/HubSpot native workflow or browser sidebar.
  3. Desktop-only with no mobile companion for reviewing pre-call briefs in transit.
- **Path to 10/10:** Build a lightweight cloud-synced web/mobile view, ship managed 1-click Google/Salesforce/HubSpot OAuth, and create a Chrome/Gmail companion.

### 17. Samir Haddad — IT Admin / Helpdesk Lead (`it`)
- **Day 1–2:** Deploys Ergo on two test support laptops. Pleased that `.bridge-token` enforces Bearer auth across HTTP and WebSocket `/api/pty`, shared `commandDenyPatterns` block destructive shell commands inside both agent and MCP `run_command`, and `mcp-jira` + `mcp-slack` execute cleanly.
- **Day 3–4:** Pulls `All projects` usage CSV (`ProjectUsagePanel.tsx`) to verify per-machine token costs.
- **Day 5–7:** Discovers an end-user can edit `.ergo/config/settings.json` locally to wipe `commandDenyPatterns` or disable Air-Gap (`POST /api/config/air-gap`), because there is no read-only OS-level MDM/GPO/root-owned policy override file, nor Okta SCIM/SSO provisioning.
- **Score:** **5.4 / 10** · **Willingness to Pay:** **No**
- **Top 3 Friction Points:**
  1. No immutable system/MDM policy override path (`/etc/ergo/policy.json` / Registry/PLIST) that supersedes user settings.
  2. No MSI/PKG silent enterprise installer or auto-update channel controls.
  3. Zero SSO/SCIM integration or Jamf/Intune/Okta device-trust hooks.
- **Path to 10/10:** Honor a root/MDM-locked policy file overriding `commandDenyPatterns`, `airGap`, and approved providers, plus signed MSI/PKG/DEB enterprise packages.

### 18. Gideon Brooks — Enterprise Procurement / CISO Evaluator (`enterprise`)
- **Day 1–2:** Reviews the post-2026-12-03 security architecture: Bridge Bearer authentication with `timingSafeEqual` (`bridge/plugins.ts`), shared zero-Node secret path & policy engine (`src/lib/secretPaths.ts`, `src/lib/commandPolicy.ts`), read-only verifier enforcement (`toolExecutor.ts` `checkScope`), encrypted `secretsVault.ts`, and `43/43` passing tests + clean `tsc`/`vite`/`oxlint` + desktop `typecheck`.
- **Day 3–4:** Evaluates governance requirements for a 200-seat enterprise rollout. Confirms Air-Gap mode seals off all cloud calls (`airGap.ts` + `/api/config/air-gap` + `memoryStore.ts` `allowRemoteModels: false`), preventing accidental IP leakage cleanly in isolated labs.
- **Day 5–7:** Stops procurement approval cleanly on standard enterprise gates: no SSO/SAML/RBAC, no SOC 2 Type II attestation, no centralized DLP/audit SIEM sink, and Desktop Electron bundle (`desktop/src/main.ts`) does not yet wrap vault keys in OS `safeStorage` or enforce signed binary verification.
- **Score:** **5.5 / 10** · **Willingness to Pay:** **No**
- **Top 3 Friction Points:**
  1. Zero Enterprise Identity & Access Control (SAML/OIDC SSO, SCIM, RBAC).
  2. Vault encryption relies on local `.vault-key` rather than OS keychain/`safeStorage`, and there is no signed/notarized release attestation or SBOM.
  3. No central immutable SIEM audit export or MDM-locked policy enforcement.
- **Path to 10/10:** Add SSO/SCIM + MDM policy locks, switch vault wrapping to OS `safeStorage` + signed Electron releases with SBOMs, and publish SOC 2 Type II readiness.

### 19. Nora Lindqvist — Accessibility-Focused / Keyboard-Only Power User (`a11y`)
- **Day 1–2:** Navigates dialogs (`RunTaskDialog.tsx`, `BatchRunModal.tsx`, `OAuthConnectModal.tsx`) via keyboard; confirms semantic `role="dialog"`, `role="radiogroup"`, and Pause/Resume accessibility in `RunTimelineView.tsx`.
- **Day 3–4:** Organizes tasks in `KanbanBoard.tsx` using `⌥↑`/`⌥↓` (`moveByKey`) and observes focus cleanly follows moved cards (`data-card-anchor`).
- **Day 5–7:** Hits an accessibility dead-end moving cards *between* lanes without a mouse: `KanbanBoard.tsx` uses HTML5 drag-and-drop for cross-lane drops (`onMoveTaskToLane`), with no `⌥←`/`⌥→` or card-menu `"Move to lane..."` keyboard action. Also misses a `Cmd+?` shortcut cheatsheet, and finds no automated `axe-core` WCAG tests in `tests/`.
- **Score:** **5.8 / 10** · **Willingness to Pay:** **Conditional (\$15/mo with keyboard cross-lane moves & shortcut cheatsheet)**
- **Top 3 Friction Points:**
  1. `KanbanBoard.tsx` lacks keyboard cross-lane movement (`⌥←`/`⌥→` or context-menu `"Move to column"`).
  2. No discoverable keyboard shortcut palette (`Cmd+?` / help modal).
  3. Zero automated WCAG AA / `axe-core` contrast and focus-order regression tests.
- **Path to 10/10:** Add `⌥←`/`⌥→` + menu-driven cross-lane card transfer, build a searchable shortcut cheatsheet, and enforce `axe-core` checks in CI.

### 20. Kieran Wolfe — Offline / Air-Gapped / Privacy Purist (`privacy`)
- **Day 1–2:** Enables **Air-Gap Mode** in Settings; watches `registerAirGapBridgeSync` synchronize to `/api/config/air-gap`. Tests every leak path: tries enabling external MCP, launching `claude` CLI, fetching `MERMAID_CDN_URL` diagrams in `MarkdownRenderer.tsx`, and refreshing the remote model catalog—everything fails cleanly offline with zero outbound DNS/HTTP requests!
- **Day 3–4:** Verifies `secretsVault.ts` v2 AES-GCM encryption at rest and `0o600` `.bridge-token` protection on localhost. Sets up local `qwen2.5-coder:14b` on `localhost:11434` Ollama (`All local`), running multi-step codebase tasks and headless scheduled digests (`executeScheduledJobHeadlessly` Ollama path) without touching the internet.
- **Day 5–7:** Runs into two sharp edges when setting up a brand-new air-gapped laptop from scratch: `memoryStore.ts` (`env.allowRemoteModels = false` when `ERGO_AIR_GAP_MODE === 'true'`) fails semantic recall if the local Transformers.js ONNX model wasn't pre-cached online first, and the built-in `509 MB` default helper (`Qwen 2.5 Coder 0.5B`) isn't strong enough unless he separately installs Ollama + a `14B+` GGUF.
- **Score:** **7.8 / 10** · **Willingness to Pay:** **Yes (\$20/mo or one-time offline license)**
- **Top 3 Friction Points:**
  1. Semantic memory (`memoryStore.ts`) requires pre-cached ONNX weights rather than bundling or gracefully falling back to BM25/FTS5 keyword search offline.
  2. Built-in `0.5B` GGUF is too small for standalone air-gapped agentic work (must install external Ollama + 14B+ weights).
  3. Lacks a 1-click "Verify Zero-Network Air-Gap Self-Test" diagnostics panel in Settings.
- **Path to 10/10:** Fall back seamlessly to local SQLite FTS5/BM25 when offline ONNX cache is absent, bundle an optional `7B` Q4 offline installer profile, and add an Air-Gap self-test diagnostic button.

---

## 3. Actionable Engineering & Product Action Plan

### P0 — Critical Blockers (Unlock Security Sign-Off, Air-Gap Out-of-Box & Non-Coder Onboarding)

1. **OS Keychain (`safeStorage`) Vault Wrapping + Memory-Only Desktop Token Flow (`bridge/secretsVault.ts`, `desktop/src/main.ts`, `src/lib/bridgeClient.ts`)**
   - Wrap the vault master key via Electron `safeStorage.encryptString` / OS keyring (`libsecret` on Linux, Keychain on macOS, DPAPI on Windows) when running inside Desktop instead of relying on plaintext `.vault-key`.
   - Pass `bridgeSessionToken` to Electron renderer via context-isolated preload IPC rather than `sessionStorage`/`localStorage` persistence where feasible.
2. **Offline Semantic Search Fallback (`src/lib/memory/memoryStore.ts`)**
   - When `env.allowRemoteModels = false` and cached ONNX embedding weights are missing on disk, automatically fall back to pure local BM25/keyword scoring without throwing or degrading memory recall silently.
3. **Turnkey Managed Trial / Default Desktop PKCE Client IDs (`src/components/OnboardingScreen.tsx`, `bridge/externalMcp.ts`)**
   - Configure verified public Desktop PKCE Client IDs (Google, Linear, Figma, Jira) in packaged desktop releases so `OAuthConnectModal.tsx` offers true 1-click sign-in without requiring users to register developer apps.
   - Add an explicit capability note in `LocalModelSetup.tsx` & `OnboardingScreen.tsx` Step 3 clarifying that the `509 MB` `0.5B` helper is strictly for lightweight summaries/autocomplete—prompting users who want offline coding to connect a `14B+` Ollama model.

### P1 — High-Impact Friction (Unlock Engineering, SRE, PM & Accessibility Conversion)

4. **Parallel `stopOnFailure` + Remote SSH Bridge Forwarding (`src/components/BatchRunModal.tsx`, `src/App.tsx`, `bridge/`)**
   - Enable `Halt on failure` for `parallel` multi-task runs so first failed task aborts queued/running siblings and preserves worktrees.
   - Ship a documented `--headless` CLI/Docker setup + SSH tunnel preset so engineers & SREs can bind Ergo to remote Linux/GPU workstations.
5. **Kanban Search, Metadata Filters & Keyboard Cross-Lane Transfer (`src/components/KanbanBoard.tsx`)**
   - Expose filter chips for `priority`, `owner`, `dueDate`, and `tag` (already extracted by `parseInlineTaskMetadata`) plus instant text search above columns.
   - Add `⌥←`/`⌥→` keyboard shortcuts and a card-menu `"Move to lane..."` option using `onMoveTaskToLane`, plus a global `Cmd+?` shortcut cheatsheet modal.
6. **Headless Scheduler Failure Alerts & Daemon Packaging (`bridge/scheduler.ts`, `bridge/plugins.ts`)**
   - Allow scheduled jobs to dispatch summary/failure alerts automatically to connected `mcp-slack` channels or signed outbound webhooks, and ship an official `Dockerfile` + systemd template.

### P2 — Persona Unlockers (Data, Legal, Finance, Design, Writing, Research)

7. **Domain File Upgrades (`bridge/docParser.ts`, `src/components/VisualDiffModal.tsx`)**
   - **Data/ML:** Add `.parquet` / SQLite inspection (bounded schema, row count, null stats, top-N query preview) and raise spreadsheet summary visibility cleanly.
   - **Finance:** Expose formula strings (`cell.f`) alongside cached values in `parseDocumentBuffer` and add a safe workbook update/write tool.
   - **Legal / Research:** Parse `.docx` OOXML `<w:ins>`/`<w:del>` Track Changes & comments natively; add paged PDF reading (`startPage`/`endPage`) + optional local OCR fallback (`tesseract`) for scanned PDFs.
   - **Writing:** Add a word-level inline prose diff toggle inside `VisualDiffModal.tsx`.
8. **Preview Element Picker & Rich Asset Previews (`bridge/preview.ts`, `src/components/LivePreviewPane.tsx`)**
   - Add an opt-in hover/click selector inspector relay inside `CONSOLE_BRIDGE_SCRIPT` so designers/vibe coders can send UI element paths directly into task prompts, plus `.wav`/`.ogg`/`.glb` asset previewers.

### P3 — Enterprise & Team Scale (Unlock 200-Seat Procurement & Ops Teams)

9. **Immutable MDM/System Policy Override & Signed Audit Export (`bridge/plugins.ts`, `src/lib/commandPolicy.ts`)**
   - Load an optional OS-admin read-only policy file (`/etc/ergo/policy.json` on Linux/macOS, ProgramData on Windows) overriding `commandDenyPatterns`, `airGap`, and approved LLM providers cleanly so local users cannot weaken admin guardrails.
   - Export signed JSONL audit trails of prompt runs, verifier outcomes, commands evaluated, and spend rollups.
10. **Optional Team Sync, Microsoft 365 & Enterprise SSO (`desktop/`, `bridge/externalMcp.ts`)**
    - Add Microsoft 365 (Outlook/Teams) & Zotero/arXiv MCP presets, signed/notarized desktop installers (`.msi`/`.pkg`/`.deb`) with SBOM generation, and opt-in encrypted team workspace sync / SAML/OIDC + RBAC for multi-seat rollouts.

---

## 4. Projected Score Impact Summary

| Milestone / Evaluation | Mean Score | Median Score | Strict Willing to Pay (`Yes`) | Conditional WTP | Key Inflection Drivers |
|------------------------|------------|--------------|-------------------------------|-----------------|------------------------|
| **2026-11-28 Baseline** (`CUSTOMER_SIMULATION_ACTION_PLAN.md`) | **4.95 / 10** | — | **15% (3 / 20)** | — | Unauthenticated Bridge, fake SaaS MCP stubs, browser-only cron, leaking air-gap, uncapped batch runs |
| **2026-11-29 Follow-Up** (`CUSTOMER_SIMULATION_ACTION_PLAN_2026-11-29.md`) | **5.60 / 10** | — | **15% (3 / 20)** | **40% (8 / 20)** | First-pass security hardening, `.xlsx`/`.pdf` parsing, CSV/ZIP export, Pause/Resume queue, Image/Code indexing foundation |
| **2026-12-03 Re-Evaluation** *(Current Report)* | **5.88 / 10** | **5.75 / 10** | **20% (4 / 20)** | **30% (6 / 20)** | Constant-time Bridge Bearer + PTY auth, shared `secretPaths`/`commandPolicy`, Air-Gap Bridge lock + offline `memoryStore`, Split hunk revert + Image Diff, Headless scheduler, Real Slack/Notion/GCal/Salesforce/Zapier REST tools, All-projects rollup, Direct Print/PDF, `43/43` unit tests |
| **Projected After P0 + P1** | **~6.90 / 10** | **~6.80 / 10** | **~45% (9 / 20)** | **~25%** | OS Keychain (`safeStorage`), bundled OAuth client IDs, offline BM25 fallback, SSH remote Bridge, Kanban filters + full keyboard nav, parallel `stopOnFailure` |
| **Projected After P0–P3** | **~8.10 / 10** | **~8.05 / 10** | **~65% (13 / 20)** | **~20%** | Domain parsers (`.parquet`, `.docx` Track Changes, `.xlsx` write), MDM policy lock + SIEM/SSO, optional encrypted team sync |
