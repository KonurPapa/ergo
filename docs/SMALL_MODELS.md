# Small background jobs: which model does what

Besides the agents that do the actual work, Ergo runs several small background jobs: suggestions while you type, quick decisions before a run, steering signal checks, and searching for the files a task needs. They use fast local models or cheap small cloud models so they stay responsive and cost almost nothing:

- **Local helper model (hardware-matched Tier 0–3)** — A `Qwen2.5-Coder` model run locally via `llama.cpp` (`b13002`, Metal/Vulkan GPU accelerated when available, with automatic CPU fallback) managed by Ergo Desktop Helper. Free. Recommended dynamically during onboarding based on your computer's RAM, GPU/VRAM, and free disk space:
  - **Tier 0 (Skip, 0 MB)** — Mobile devices, `< 8 GB` RAM, or `< 3 GB` free disk automatically skip any download and use your AI account or built-in rules.
  - **Tier 1 (Light, 491 MB)** — `Qwen2.5-Coder-0.5B-Instruct`: inline autocomplete and run-shape planning.
  - **Tier 2 (Balanced, 2.10 GB)** — `Qwen2.5-Coder-3B-Instruct`: adds task-kind detection (`93.8%`) and mid-run steering classification (`100.0%`).
  - **Tier 3 (Power, 4.68 GB, GPU required)** — `Qwen2.5-Coder-7B-Instruct`: higher-accuracy verifier gating (`80.0%` vs `60.0%` at 3B) and multi-phrase autocomplete on Apple Silicon `24 GB+` or `8 GB+` Vulkan GPUs.
- **The small cloud model** — the cheapest capable model of your AI profile's provider (Claude Haiku, GPT Luna, Gemini Flash-Lite or Grok), used for anything your active local tier hasn't earned or when local mode is skipped.
- **MiniLM** — a small embedding model inside Ergo Desktop Helper that turns text into vectors for searching (with pure-TypeScript BM25 lexical fallback offline).

> **Main task work stays on your AI account (or Ollama):** Ergo never offloads main task execution (Manager, Worker, Verifier, or Working Brief generation) to its managed local helper model. If you want full local execution, connect your own 7B+ or 14B+ model via Ollama.

## The jobs

| Job | When it runs | Model | If that isn't available |
|---|---|---|---|
| **Autocomplete** | While you type a task | Local helper (Tier 1–3, if local mode is on) | Small cloud model, then no suggestion |
| **Run plan** — split the work across workers? run the verifier checker? | Just before a CLI task run starts | Local helper (Tier 1–3, with Tier 2–3 `taskKind` check) | Small cloud model, then built-in rules |
| **Steering check** — does your mid-run message say the model is too weak/strong? | When you message a running task | Local helper (Tier 2–3, `100.0%` benchmark accuracy) | Small cloud model, then built-in rules |
| **Task overview + rating** | Before a run (Auto model selection) | Small cloud model (or your Summary model) | Built-in heuristics / offline brief |
| **Related tasks** — first pass | Before a run | MiniLM vector search (or BM25 offline) | — |
| **Related tasks** — final pick | Before a run | Same call as the overview | Built-in cut-off on the vector scores |
| **File scout** — which files the task needs | Start of a CLI task run, if indexed | Small cloud model | The run starts without a list |
| **Code index** for `code_search` | On Allowed Folders + file edits | MiniLM (or BM25 offline) | Keyword search only |

Two details:

- **A pinned autocomplete model.** If you set an autocomplete model in your AI profile, cloud autocomplete and the file scout use it instead of the default small cloud model.
- **Subscription profiles.** Small cloud jobs run through the CLI (for example Claude Code with `--model haiku`), unless the profile also holds an API key, which answers faster. The file scout runs on Claude Code subscriptions only: Codex and Antigravity have no small model with tools, so their runs start without a file list.

## Why models only get jobs they pass benchmarks for

Every candidate tier was evaluated on real Ergo task sets in `docs/wip/evals/TIER_BENCHMARK_2026-12-04.md` (and earlier `docs/wip/evals/README.md`). A local model only earns a background job when its accuracy meets the bar set by the small cloud model.

| Job | Tier 1 (`0.5B`) | Tier 2 (`3B`) | Tier 3 (`7B`) | Earned by |
|---|---|---|---|---|
| **Single deliverable (`runShape`)** | **90.0%** | **87.5%** | 81.2% | Tiers 1–3 |
| **Verifier check (`runShape`)** | **83.3%** | 60.0% | **80.0%** | Tiers 1–3 (strongest at Tier 1 & Tier 3) |
| **Autocomplete (native `/infill` FIM)** | **8/8** (`151 ms`) | **8/8** (`660 ms`) | **8/8** (`1686 ms` CPU; faster on GPU) | Tiers 1–3 |
| **Task kind (coding, writing…)** | 40.0% | **93.8%** | **93.8%** | Tiers 2–3 |
| **Steering check (`too_weak`/`too_strong`/`none`)** | 58.3% | **100.0%** (`979 ms`) | **100.0%** (`2097 ms`) | Tiers 2–3 |
| **Task rating (zero-shot kind + complexity)** | 66.7% | 58.3% | 66.7% | Cloud / heuristics (`<75%` kind bar) |
| **Summary working brief + verifier** | 0% | 17% ver | 33% ver | Cloud Summary model (`<75%` verifier bar) |
| **File scout & MCP picking** | — | — | — | Small cloud model |

Note also why `Qwen3.5` (`0.8B`, `2B`, `4B`) was **not** selected for local background jobs: `Qwen3.5` either lacked reliable native `/infill` completions (`2/8` at `0.8B`, `0/8` at `2B`), hallucinated list bullets (`6/8` at `4B`), or ran `2x–4x` slower than `Qwen2.5-Coder` at matching parameter counts.

## Settings

- **Local mode & tier selection:** Settings → Local model, or onboarding. Skip it, and the small cloud model does autocomplete, run plan, and steering checks instead.
- **Small cloud model:** Follows your active AI profile.
- **Code index:** Settings → Folders shows each folder's indexing progress.
