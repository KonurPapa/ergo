# Ergo Critical Customer Simulation & Action Plan (Post-Onboarding & Dynamic Tier Release)

**Date:** 2026-12-04  
**Mode:** Re-evaluation (`2026-12-03` baseline follow-up — excluding Teams/multi-device sync per scope decision)  
**Verified Check Baseline:** `npm test` (`53/53` passing, `0` skipped), `npm run build` (`tsc -b && vite build`), `npm run lint` (`oxlint`, `0` errors, `14` pre-existing warnings), `npm --prefix desktop run typecheck` (`0` errors)

---

## 1. Executive Summary & Scoreboard

- **Overall 20-Persona Mean Score:** **6.63 / 10** *(up +0.75 from 5.88 on 2026-12-03; 4.95 on 2026-11-28)*
- **20-Persona Median Score:** **6.55 / 10** *(up +0.80 from 5.75 on 2026-12-03)*
- **Willingness to Pay (Strict `Yes`):** **35% (7 / 20)** *(up from 20%)* · **Conditional:** **20% (4 / 20)** · **No:** **45% (9 / 20)**
- **6-User Low-Tech Onboarding Panel Mean:** **8.33 / 10** *(up +5.58 from 2.75 / 10; `6 / 6` complete onboarding solo)*

Between 2026-12-03 and 2026-12-04, Ergo closed the biggest non-team trust, onboarding, local-model, offline, and workflow gaps:
1. **Transparent Desktop Helper Onboarding (`src/components/OnboardingScreen.tsx`, `src/styles/onboarding.css`):** Renamed user-facing `"Ergo Bridge"` → `"Ergo Desktop Helper"`; removed the `ROLE_OPTIONS` role wall; added a mobile Tier 0 single-screen Browser mode fast path (`detectBrowserDeviceHint()`); added an upfront 3-node privacy strip (`Files stay on disk` · `Helper runs locally` · `Only prompts go out`), proactive Safari localhost warning, guided 3-micro-step tray SVG + `"Allow"` browser prompt preview + `permission-denied` recovery; defaulted Step 2 to **My subscription** with an alternate **API key** explainer; and added hardware specs transparency + 5-minute idle pause in Step 3.
2. **Hardware-Matched Tiered Local Models (`src/lib/localModel/tiers.ts`, `bridge/plugins.ts`, `docs/wip/evals/TIER_BENCHMARK_2026-12-04.md`, `docs/SMALL_MODELS.md`):** Upgraded `llama.cpp` to `b13002` with Metal (`darwin-arm64`) and Vulkan GPU acceleration (plus automatic `-ngl 0` CPU fallback), `GET /api/system/specs`, and 4 benchmark-grounded tiers (`0: Skip`, `1: Qwen 2.5 Coder 0.5B`, `2: Qwen 2.5 Coder 3B`, `3: Qwen 2.5 Coder 7B`). Tiers 2–3 earn `taskKind` (`93.8%`) and mid-run `steeringCheck` (`100.0%` via `/api/local-model/steering-check`), while main tasks strictly remain on the user's connected AI account or user-configured Ollama.
3. **Resilience, Security, Kanban, Batching & Alerts:** `bridge/secretsVault.ts` wraps vault keys via OS `safeStorage` / OS keychain CLI before `.vault-key`; `src/lib/memory/memoryStore.ts` adds automatic `bm25ScoreIndices` / `stemBm25Token` offline fallback when ONNX weights are absent; `BatchRunModal.tsx` & `src/App.tsx` enforce `stopOnFailure` in both sequential and parallel modes; `KanbanBoard.tsx` + `src/lib/kanbanFilters.ts` add instant search, metadata filter chips, `⌥←`/`⌥→` cross-lane moves, card `"Move to list"` menu, and `ShortcutsDialog.tsx` (`Cmd+/` / `?`); `bridge/scheduler.ts` dispatches Slack & webhook failure alerts (`dispatchScheduleAlert`, respecting Air-Gap); and `bridge/externalMcp.ts` + `OAuthConnectModal.tsx` support build-time `oauth-clients.json` plus a guided 3-step Token workflow.

The remaining score ceiling (~6.63 / 10) reflects **intentionally deferred Teams/multi-device collaboration** (`6/20` enterprise/team personas), **unregistered consumer OAuth Client IDs** (build-time config exists, no bundled OAuth apps shipped yet), and **domain-specific parser gaps** (`.parquet`/DuckDB, `.docx` Track Changes, Excel formula write-back, OCR, prose word-diff).

### 20-Persona Scoreboard (Before vs. After)

| # | Persona | Archetype | Dec 3 | Dec 4 | Δ | Pay? | Remaining Top Blocker |
|---|---------|-----------|---:|---:|---:|---|---|
| 1 | Maya Lin | Senior Staff Engineer | 7.5 | **8.1** | +0.6 | **Yes** (\$20/mo) | No SSH/DevContainer remote Bridge; Vite chunk `1,834 kB` |
| 2 | Marcus Vance | Principal AppSec Engineer | 7.2 | **7.8** | +0.6 | **Conditional** (\$25/mo) | Bridge token still stored in web storage; no SIEM audit export |
| 3 | Devon Reyes | Indie Solo Founder | 6.5 | **6.8** | +0.3 | **Yes** (\$15/mo) | Still BYOK (no starter inference); preview lacks DOM click-to-edit |
| 4 | Chloe Morales | Junior Developer | 5.5 | **7.0** | +1.5 | **Yes** (\$10/mo) | No guided starter tutorial repo |
| 5 | Tariq Al-Mansoor | DevOps / SRE Engineer | 6.4 | **7.3** | +0.9 | **Yes** (\$15/mo) | No official Dockerfile/systemd packaging or K8s/Datadog MCPs |
| 6 | Priya Nair | ML / Data Engineer | 5.6 | **6.0** | +0.4 | No | `.parquet`/DuckDB unsupported in `bridge/docParser.ts`; no GPU SSH |
| 7 | Liam O'Connor | Game Developer (Godot) | 6.7 | **7.0** | +0.3 | **Yes** (\$15/mo) | Lacks `.glb`/audio preview & GDScript symbol AST |
| 8 | Hannah Cho | Product Manager | 5.8 | **6.7** | +0.9 | **Conditional** (\$15/mo) | Teams/shared boards deferred; unpopulated Google/Linear OAuth Client IDs |
| 9 | David Kim | Engineering Manager | 6.1 | **6.6** | +0.5 | No *(team)* | Rollup is single-workstation (`ProjectUsagePanel.tsx`); Teams deferred |
| 10 | Rachel Torres | Executive Assistant / Ops | 4.6 | **6.3** | +1.7 | No | Still pastes tokens without consumer OAuth; raw cron strings; no M365 |
| 11 | Elena Rostova | Technical Writer | 5.2 | **5.7** | +0.5 | No | `VisualDiffModal.tsx` lacks word-level prose diff; no Ghost/WP MCP |
| 12 | Dr. Aris Thorne | Academic Researcher | 5.7 | **6.3** | +0.6 | **Conditional** (\$10/mo) | `DEFAULT_MAX_CHARS = 30_000` clips PDFs; no Zotero/arXiv MCP |
| 13 | Victoria Sterling | Legal / Compliance Analyst | 4.5 | **5.3** | +0.8 | No | `mammoth.extractRawText` strips Track Changes/comments; no OCR |
| 14 | Raj Patel | Financial Analyst | 5.1 | **5.5** | +0.4 | No | Read-only Excel (cannot inspect formulas or write `.xlsx` tabs) |
| 15 | Sora Takahashi | UX / UI Designer | 6.2 | **6.5** | +0.3 | **Conditional** (\$15/mo) | Preview iframe lacks DOM selector picker; Figma OAuth IDs not bundled |
| 16 | Jordan Blake | Sales / Account Executive | 4.4 | **5.6** | +1.2 | No | Mobile Tier 0 allows quick brief checks, but no cloud sync/HubSpot/Gmail |
| 17 | Samir Haddad | IT Admin / Helpdesk Lead | 5.4 | **5.9** | +0.5 | No | No immutable MDM policy lock (`/etc/ergo/policy.json`) or MSI/PKG |
| 18 | Gideon Brooks | Enterprise CISO Evaluator | 5.5 | **6.1** | +0.6 | No | Teams/SSO/SAML/RBAC deferred; no SOC 2 or SIEM forwarding |
| 19 | Nora Lindqvist | Accessibility Power User | 5.8 | **7.4** | +1.6 | **Yes** (\$15/mo) | No automated `axe-core` WCAG tests in `tests/` |
| 20 | Kieran Wolfe | Air-Gapped / Privacy Purist | 7.8 | **8.6** | +0.8 | **Yes** (\$20/mo) | Lacks 1-click "Verify Zero-Network Air-Gap Self-Test" diagnostics view |

---

## 2. Low-Tech Onboarding Panel Results (6 Non-Developer Users)

| Panelist & Environment | Old Onboarding (`2026-12-03`) | New Desktop Helper + Hardware Tiering (`2026-12-04`) | Primary Unblocker |
|---|---|---|---|
| **Diane** · MacBook Air M2 · 16 GB · Safari | 1.5 / 10 | **8.2 / 10** | Proactive Safari localhost `Banner` prevents dead-end `.dmg` download |
| **Greg** · Office Win 11 · 8 GB · Edge | 3.0 / 10 | **8.4 / 10** | Quiet tray icon expectation + 491 MB Tier 1 recommendation + subscription default |
| **Jordan** · iPad / Phone · Safari Mobile | 2.0 / 10 | **8.1 / 10** | Immediate single-screen Tier 0 Browser mode fast path (0 MB download) |
| **Victoria** · Privacy-skeptical · 16 GB Linux | 3.5 / 10 | **8.3 / 10** | Upfront 3-node privacy map (`Files stay on disk`) + `"What can Helper access?"` |
| **Elena** · Win 11 · Chrome `"Allow"` blocked | 3.0 / 10 | **8.5 / 10** | Inline `"Allow"` preview + dedicated `permission-denied` recovery `Banner` |
| **Marcus** · Creator PC · 24 GB / GPU | 3.5 / 10 | **8.5 / 10** | Hardware specs card matches Tier 3 `7B` GPU acceleration cleanly + honest job split |
| **Panel Mean** | **2.75 / 10** (`0/6` solo) | **8.33 / 10** (`6/6` solo) | — |

---

## 3. Highlights of Verified Changes Across Simulated Trials

### Engineering, SRE, Privacy & Accessibility Converters (+0.6 to +1.6)
- **Maya Lin (7.5 → 8.1) & David Kim (6.1 → 6.6):** Verified `stopOnFailure` in [BatchRunModal.tsx](file:///home/konur/Documents/Ergo/src/components/BatchRunModal.tsx) and parallel abort propagation in [App.tsx](file:///home/konur/Documents/Ergo/src/App.tsx) halt sibling parallel runs cleanly on first failure or budget overrun.
- **Tariq Al-Mansoor (6.4 → 7.3, `Conditional → Yes`):** Configured failure-only webhooks and Slack channel alerts in [ScheduleTaskModal.tsx](file:///home/konur/Documents/Ergo/src/components/ScheduleTaskModal.tsx) backed by `dispatchScheduleAlert` in [scheduler.ts](file:///home/konur/Documents/Ergo/bridge/scheduler.ts) and Air-Gap guardrails in [plugins.ts](file:///home/konur/Documents/Ergo/bridge/plugins.ts).
- **Nora Lindqvist (5.8 → 7.4, `Conditional → Yes`):** Navigated full Kanban boards hands-free using `⌥←`/`⌥→` (`moveToLane`) and the card `"Move to list"` menu in [KanbanBoard.tsx](file:///home/konur/Documents/Ergo/src/components/KanbanBoard.tsx), filtered lanes via [kanbanFilters.ts](file:///home/konur/Documents/Ergo/src/lib/kanbanFilters.ts), and checked keybindings via [ShortcutsDialog.tsx](file:///home/konur/Documents/Ergo/src/components/ShortcutsDialog.tsx) (`Mod+/` or `?`).
- **Kieran Wolfe (7.8 → 8.6) & Dr. Aris Thorne (5.7 → 6.3):** Verified [memoryStore.ts](file:///home/konur/Documents/Ergo/src/lib/memory/memoryStore.ts) (`bm25ScoreIndices`, `stemBm25Token`, `embedSafe`) continues accurate recall across `search`, `relatedTasks`, and `insights` even with zero cached ONNX weights offline, while hardware-matched `Qwen2.5-Coder` (`0.5B`/`3B`/`7B`) + Metal/Vulkan (`b13002`) handles local autocomplete and 100%-accurate Tier 2–3 steering checks off-grid.
- **Marcus Vance (7.2 → 7.8):** Audited [secretsVault.ts](file:///home/konur/Documents/Ergo/bridge/secretsVault.ts) OS Keychain (`safeStorage` + `security`/`secret-tool`) master key wrapping.
- **Chloe Morales (5.5 → 7.0, `No → Yes`), Rachel Torres (4.6 → 6.3), Jordan Blake (4.4 → 5.6), Hannah Cho (5.8 → 6.7):** Eliminated Day 1 abandon through [OnboardingScreen.tsx](file:///home/konur/Documents/Ergo/src/components/OnboardingScreen.tsx), [LocalModelSetup.tsx](file:///home/konur/Documents/Ergo/src/components/LocalModelSetup.tsx), [StatusBar.tsx](file:///home/konur/Documents/Ergo/src/components/StatusBar.tsx), and [OAuthConnectModal.tsx](file:///home/konur/Documents/Ergo/src/components/OAuthConnectModal.tsx).

---

## 4. Prioritized Remaining Engineering Roadmap (Non-Team + Deferred Teams)

### P0 — Production Polish & Turnkey Consumer Auth
1. **Populate Verified Consumer OAuth Apps (`bridge/oauth-clients.json`):** Register public PKCE client IDs for Google Calendar, Linear, Figma, and Jira in packaged Desktop Helper releases so `hasBundledOAuth` unlocks 1-click browser sign-in without pasting tokens. *(Unblocks Hannah `6.7→7.5`, Rachel `6.3→7.1`, Sora `6.5→7.1`)*
2. **Memory/IPC-Only Desktop Token Flow (`desktop/src/main.ts`, `src/lib/bridgeClient.ts`):** Pass the Desktop Helper session token strictly via Electron preload IPC / `HttpOnly` cookie so XSS in preview/markdown can never read `localStorage`. *(Unblocks Marcus `7.8→8.6`)*

### P1 — Developer Power & Workflow Unlockers
3. **SSH / DevContainer Remote Helper + Docker/systemd Packaging (`bridge/`, `desktop/`):** Publish an official headless `Dockerfile` / systemd unit and SSH-forwarded workspace mode for GPU clusters. *(Unblocks Maya `8.1→9.0`, Tariq `7.3→8.5`, Priya `6.0→7.2`)*
4. **Automated Accessibility Regression Suite + Air-Gap Self-Test (`tests/`, `SettingsModal.tsx`):** Add `axe-core` contrast/focus checks and a 1-click offline probe test in Settings. *(Unblocks Nora `7.4→8.8`, Kieran `8.6→9.4`)*

### P2 — Domain Parsers & Rich Editors
5. **`.parquet`/DuckDB, `.docx` Track Changes & Formula-Safe `.xlsx` Write-Back (`bridge/docParser.ts`):** Add `.parquet` / SQLite inspection, OOXML `<w:ins>`/`<w:del>` redlines + local OCR fallback, paged PDF `startPage`/`endPage` (`30_000` char cap relief), and formula-preserving Excel updates. *(Unblocks Priya `6.0→7.8`, Victoria `5.3→7.6`, Raj `5.5→7.6`, Aris `6.3→7.8`)*
6. **Word-Level Prose Diff & Preview Selector Relay (`VisualDiffModal.tsx`, `bridge/preview.ts`):** Add inline prose word diffs and click-to-inspect DOM element selection in the sandboxed preview. *(Unblocks Elena `5.7→7.2`, Sora `6.5→7.8`, Devon `6.8→7.8`)*

### P3 — Deferred Scope (Separate Track)
7. **Multi-Device / Team Workspace Sync, MDM Policy Locks & Enterprise SSO/SIEM:** Explicitly excluded from the 2026-12-04 milestone and tracked separately (`David`, `Hannah`, `Jordan`, `Samir`, `Gideon`).

---

## 5. Trajectory Comparison

| Milestone | 20-Persona Mean | Median | Strict WTP (`Yes`) | Low-Tech Onboarding Panel | Key Inflection |
|---|---:|---:|---:|---:|---|
| **2026-11-28 Baseline** | 4.95 / 10 | — | 15% (3/20) | — | Initial critical simulation |
| **2026-11-29 Follow-Up** | 5.60 / 10 | — | 15% (3/20) | — | First-pass security & parsers |
| **2026-12-03 Hardening** | 5.88 / 10 | 5.75 / 10 | 20% (4/20) | 2.75 / 10 *(0/6 solo)* | Bridge auth, shared policy, headless cron, SaaS MCPs |
| **2026-12-04 Onboarding & Tiers** *(Current)* | **6.63 / 10** | **6.55 / 10** | **35% (7/20)** | **8.33 / 10 *(6/6 solo)*** | Desktop Helper onboarding redesign, Tier 0–3 `Qwen2.5-Coder` + GPU/CPU `b13002`, offline BM25, parallel `stopOnFailure`, Kanban filter/a11y + `Cmd+/`, scheduler alerts |
| **Projected After P0–P2** *(Solo/Pro Complete)* | **~7.90 / 10** | **~7.85 / 10** | **~60% (12/20)** | **~8.80 / 10** | Bundled OAuth Client IDs, SSH remote helper, domain parsers (`.parquet`, `.docx` redlines, `.xlsx` write) |
