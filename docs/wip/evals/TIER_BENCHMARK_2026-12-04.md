# Hardware-Matched Local Model Benchmark (2026-12-04)

**Runtime:** `llama.cpp` `b13002` (`llama-server` CPU, `-c 4096 -t 4 --reasoning off --no-webui --no-slots`, `nice -n 10`)  
**Benchmark Script:** `scripts/bench-local-models.py` using tasks from `docs/wip/evals/data.py`, prompts from `docs/wip/evals/qeval2.py`, FIM evals (`ac.py`), 12 Task Rating cases, 12 Steering Calibration cases, and 6 Summary JSON cases.

> **Important Scope Boundary:** Ergo's managed local model is used **exclusively for tertiary background jobs** (inline autocomplete, run-shape planning, task-kind gating, and steering signal classification). Main task execution (Manager, Worker, Verifier, or Summary Brief writing) is **never** offloaded to Ergo's managed helper model — those always use the user's connected AI subscription, API key, or self-selected Ollama models.

---

## 1. Raw Benchmark Results

| Candidate Model (Q4_K_M GGUF) | Size | Tasks (`n`) | Single Deliverable | Needs Verifier (QA) | Task Kind | Shape Latency | Rating Kind (`Comp / Reas MAE`) | Steering Check | Summary Valid (`Kind / Ver`) | FIM Usable (Mode) | FIM Median |
|---|---:|---:|---:|---:|---:|---:|---|---:|---|---|---:|
| **Qwen2.5-Coder-0.5B-Instruct** | 491 MB | 40 | **90.0%** | **83.3%** | 40.0% | **176 ms** | 66.7% (`0.50 / 0.67`) | 58.3% | 0.0% | **8/8** (`/infill`) | **151 ms** |
| **Qwen3.5-0.8B** (`unsloth`) | 533 MB | 16 | 31.2% | 40.0% | 81.2% | 276 ms | 50.0% (`1.00 / 0.83`) | 75.0% | 66.7% (`33% / 0%`) | 2/8 (`qwen35`) | 331 ms |
| **Qwen2.5-Coder-1.5B-Instruct** | 1.12 GB | 16 | 81.2% | **100.0%** | 87.5% | 394 ms | 50.0% (`1.08 / 1.17`) | 66.7% | 16.7% | **8/8** (`/infill`) | 318 ms |
| **Qwen3.5-2B** (`unsloth`) | 1.28 GB | 16 | 68.8% | 60.0% | 81.2% | 560 ms | 75.0% (`0.75 / 0.75`) | 75.0% | 83.3% (`50% / 33%`) | 0/8 (`qwen35`) | 624 ms |
| **Qwen2.5-Coder-3B-Instruct** | 2.10 GB | 16 | **87.5%** | 60.0% | **93.8%** | **768 ms** | 58.3% (`0.50 / 0.67`) | **100.0%** | 83.3% (`50% / 17%`) | **8/8** (`/infill`) | **660 ms** |
| **Qwen3.5-4B** (`unsloth`) | 2.74 GB | 16 | 81.2% | 80.0% | **93.8%** | 1425 ms | **75.0%** (`0.17 / 0.42`) | **100.0%** | 100.0% (`67% / 33%`) | 6/8 (`qwen35`) | 2543 ms |
| **Qwen2.5-Coder-7B-Instruct** | 4.68 GB | 16 | 81.2% | **80.0%** | **93.8%** | 1752 ms | 66.7% (`0.17 / 0.58`) | **100.0%** | 100.0% (`83% / 33%`) | **8/8** (`/infill`) | 1686 ms |

*(Note: `Qwen3.5-9B` was skipped after all three `Qwen3.5` sizes (`0.8B`, `2B`, `4B`) showed broken or bullet-hallucinating mid-sentence FIM (`2/8`, `0/8`, `6/8`) and `2x–4x` slower latencies than `Qwen2.5-Coder`.)*

---

## 2. Why Coding Models (`Qwen2.5-Coder`) Won Every Tier

1. **Native Fill-in-the-Middle (`/infill`) Reliability:** All tested `Qwen2.5-Coder` sizes (`0.5B`, `1.5B`, `3B`, `7B`) achieved **8/8 usable FIM completions** via `llama-server` `/infill` tokens, extending mid-sentence task text smoothly without bullet prefixes or repetitive loops. By contrast, `Qwen3.5-0.8B`, `2B`, and `4B` either repeated prefixes, returned empty text (`0/8` at 2B), or hallucinated new `- ...` list items at `2543 ms` (`4B`).
2. **Speed on Tertiary Tasks:** `Qwen2.5-Coder-3B` completed shape triage in `768 ms` and FIM in `660 ms` on 4 CPU threads (nearly `4x` faster than `Qwen3.5-4B`'s `2543 ms` FIM), while achieving **93.8% Task Kind** and **100.0% Steering Check** (`979 ms`).
3. **7B Precision Without Exceeding Strict Thresholds:** `Qwen2.5-Coder-7B-Instruct` improved **Needs Verifier (`80.0%`)**, maintained **93.8% Task Kind** and **100.0% Steering Check**, and generated rich multi-clause FIM completions, alongside stronger complexity accuracy (`0.17` MAE). However, zero-shot `rating_kind_acc` (`66.7% < 75%`) and `summary_ver_acc` (`33.3% < 75%`) stayed below the threshold required to replace the user's AI account on Task Rating and Working Brief Summary, so those remain on the connected AI account.

---

## 3. Final Tier & Earned Capability Matrix

| Tier | Label | Model (Pinned Q4_K_M) | Hardware Threshold | Earned Local Capabilities | Stays on AI Account / Heuristics |
|---:|---|---|---|---|---|
| **0** | Skip (Browser mode) | *None downloaded (`0 MB`)* | Mobile / tablet, `< 8 GB` RAM, or `< 3 GB` free disk | *(None — automatic skip)* | All tertiary & main tasks |
| **1** | Light (`491 MB`) | `Qwen2.5-Coder-0.5B-Instruct` | `8–15 GB` RAM (CPU or low VRAM), `>= 3 GB` free disk | `autocomplete`, `runShape` | `taskKind`, `steeringCheck`, `taskRating`, `taskSummary`, main execution |
| **2** | Balanced (`2.10 GB`) | `Qwen2.5-Coder-3B-Instruct` | `16 GB+` Apple Silicon, `>= 4 GB` Vulkan VRAM + `12 GB` RAM, or `>= 16 GB` RAM + `8+` cores (`>= 6 GB` free disk) | `autocomplete`, `runShape`, `taskKind`, `steeringCheck` | `taskRating`, `taskSummary`, main execution |
| **3** | Power (`4.68 GB`) | `Qwen2.5-Coder-7B-Instruct` | `24 GB+` Apple Silicon (Metal) or `>= 8 GB` Vulkan VRAM + `16 GB` RAM (`>= 12 GB` free disk; GPU required) | `autocomplete`, `runShape`, `taskKind`, `steeringCheck` *(high-precision `qa` + rich FIM)* | `taskRating`, `taskSummary`, main execution |

### Pinned HuggingFace Revision & SHA-256 Checksums

- **Tier 1 (`Qwen2.5-Coder-0.5B-Instruct-Q4_K_M`):** `491,400,064` bytes · `sha256: 1d9614638d18024d0fbb36575a15f1302a3adf044df10345688ec4f6e1c4ff32`
- **Tier 2 (`Qwen2.5-Coder-3B-Instruct-Q4_K_M`):** `2,104,932,800` bytes · `sha256: 724fb256bec1ff062b2f65e4569e871ad2e95ab2a3989723d1769c54294730b7`
- **Tier 3 (`Qwen2.5-Coder-7B-Instruct-Q4_K_M`):** `4,683,073,536` bytes · `sha256: 509287f78cb4d4cf6b3843734733b914b2c158e43e22a7f4bf5e963800894d3c`
- **Runtime:** `ggml-org/llama.cpp` **`b13002`** (Metal on macOS arm64, Vulkan GPU on x64/arm64 Windows & Linux with `-ngl 99 -fa on` and automatic `-ngl 0` CPU fallback).
