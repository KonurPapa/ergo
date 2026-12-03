# Persona Archetypes, Scoring Rubric & Output Template

## 1. 20-Persona Diversity Matrix

Ensure broad coverage across all four quadrants when generating 20 customers (scale proportionally if `N != 20`):

### Quadrant A — Demanding Software & Systems Engineers (6 personas)
1. **Principal Backend / Distributed Systems Engineer** — Neovim/tmux/CLI purist; scrutinizes AST search, git worktrees, PR workflow, keyboard speed.
2. **Staff Frontend / Design Systems Engineer** — Scrutinizes live preview fidelity, dev-server console capture, responsive toggles, hunk-level diffs.
3. **Staff SRE / DevOps / Platform Engineer** — Evaluates IaC/YAML/JSON indexing, command allow/deny policies, background cron reliability, sandboxing.
4. **Embedded Firmware / Hardware Test Engineer** — Evaluates C/C++/Rust, `.ergoignore` on vendor SDKs, air-gapped offline mode, command timeouts.
5. **Staff QA / SDET Automation Lead** — Evaluates deterministic verification, test artifact/screenshot viewing, Jira/Linear & CI integration.
6. **AppSec / Security Auditor** — Audits secret storage, prompt-injection blast radius, local daemon origin checks, PII/secret redaction.

### Quadrant B — Semi-Technical & AI-Native Builders (5 personas)
7. **Indie Game Developer** — Budget-conscious; tests Solo mode, HTML5/Godot/Unity file support, subscription quota preservation.
8. **Data Scientist / ML Engineer** — Evaluates `.ipynb`, SQL, CSV/Parquet, plot previews, surprise retry/escalation costs.
9. **Solo Bootstrap SaaS Founder** — Evaluates overnight batch runs, hard USD spend caps, worktree isolation, mobile alerts.
10. **Technical Documentation & DevRel Lead** — Evaluates MDX/Markdown indexing, OpenAPI YAML, Mermaid diagrams, code-to-doc accuracy.
11. **RevOps / CRM Operations Manager** — Evaluates role-adaptive onboarding, SaaS MCPs (Sheets, HubSpot, webhooks), recurring scheduled jobs.

### Quadrant C — Non-Technical Knowledge Workers (6 personas)
12. **Senior B2B Product Manager** — Skeptical, forced to try; evaluates non-dev onboarding, 1-click OAuth (Linear/Jira/Slack/Notion), Kanban metadata, sharing.
13. **UX/UI Designer & Prototyper** — CLI-phobic; evaluates Figma integration, visual screenshot diffs, simplified settings UI.
14. **Corporate Legal Counsel / Contracts Analyst** — Evaluates `.pdf`/`.docx` parsing, secret encryption claims, zero-data-retention guarantees.
15. **FP&A / Financial Analyst** — Price-sensitive; evaluates `.xlsx`/`.csv` tables, automated Monday reports, executive PDF exports.
16. **Growth Marketing Lead** — Compares against ChatGPT Plus; evaluates brand-doc indexing, landing-page preview sharing, Slack/Google OAuth.
17. **Online Course Creator & Educator** — Evaluates onboarding simplicity, curriculum bundling/export, interactive HTML preview, partial diff revert.

### Quadrant D — Edge-Case, Budget & Academic Evaluators (3 personas)
18. **Budget-Conscious CS Grad Student / TA** — Strict `$0/mo` constraint; evaluates local models, Ollama support, free-tier rate limits.
19. **Academic Researcher / Bioinformatician** — Evaluates LaTeX/BibTeX/R/Snakemake indexing, PDF preview, remote SSH workspaces.
20. **Boutique Agency Founder (Small Team)** — Evaluates multi-client cost rollups, team board sharing, client-ready deliverable exports.

---

## 2. 0–10 Scoring Rubric

| Score | Label | Criteria |
|:---:|:---|:---|
| **0** | **Hard Abandon** | Could not install, crashed repeatedly, caused data loss, or hit an insurmountable blocker on Day 1–2. Never returning. |
| **1–2** | **Broken for Role** | Onboarding succeeded or limped along, but core file types, security requirements, or primary workflows are completely unsupported. |
| **3–4** | **Too Much Friction** | Interesting concept, but critical table-stakes integrations, reliability, or UX clarity fall well short of existing daily tools. |
| **5–6** | **Promising / Fence-Sitter** | Clearly useful in pockets, but key gaps (cost control, sandboxing, OAuth, team sync, or indexing) stop them from switching or paying. |
| **7–8** | **Strong Fit (Near-Convert)** | Beats plain LLM chat noticeably on structure, context, or speed; willing to pay (or already paying), with 2–3 clear blockers keeping it from 10. |
| **9–10** | **Must-Have / Paid Advocate** | Saves substantial time/money or delivers markedly better output than plain AI models with negligible friction; enthusiastically subscribes monthly. |

---

## 3. Report Template

```markdown
# <Product>: <N>-Customer Critical 1-Week Simulation & Actionable Implementation Plan

## 1. Executive Summary & Scoreboard
- Mean / Median score, Willingness-to-Pay %
- Summary table (#, Name, Role, Mindset, Score, Pay Today?, Primary Comparison)
- Top Friction Clusters (ranked by # of customers affected)

## 2. Simulated 1-Week Critical Customer Trials
### <N>. <Name> — <Role>
- **Mindset:** ...
- **Week Log:** Day 1 / Day 2–3 / Day 4–5 / Day 6–7
- **Final Score:** X / 10 | **Pay Monthly?** Yes / Maybe / No
- **Exact Friction Points:** (numbered, citing exact workspace files/symbols)
- **What Must Be Resolved for 10/10:** (concrete, testable requirements)

## 3. Actionable Implementation Plan (Prioritized P0 -> P3)
### Priority P0..P3 — <Item Title>
- **Customers Unblocked:** (names + score lift)
- **Current Defect:** (observed file paths + behavior)
- **Implementation Spec:** (step-by-step engineering spec)
- **Target Files:** (`path/to/file.ts`, ...)

## 4. Projected Score Impact Summary
- Table mapping Baseline -> P0 -> P1 -> P2+P3 projected mean score and conversion %.
```
