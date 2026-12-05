#!/usr/bin/env python3
"""
Benchmark lightweight coding LLMs against Ergo's tertiary background tasks via llama-server.
Tests:
  1. Run Shape (single deliverable + needs_qa) — from docs/wip/evals/data.py & qeval2.py
  2. Task Kind (6 classes) — from docs/wip/evals/data.py & qeval2.py
  3. Task Rating (kind + complexity 1-5 + reasoning 1-5) — matches taskRating.ts
  4. Steering Classifier (too_weak | too_strong | none) — matches calibrationStore.ts
  5. Summary / Working Brief JSON (valid JSON + brief + taskKind + requiresVerifier) — matches summary.ts
  6. Autocomplete FIM (non-empty usable rate + latency) — matches ac.py & autocompleteService.ts
"""
import argparse
import json
import os
import re
import signal
import subprocess
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "docs", "wip", "evals"))
from data import T  # noqa: E402

KINDS = ["coding", "writing", "research", "ops", "data", "other"]

SIMPLE_SYS = "Decide if a to-do item is one small, self-contained job (single=true) or a bigger job with several distinct parts (single=false). Reply with JSON."
SIMPLE_EX = [
    ("Fix the typo in the footer", {"single": True}),
    ("Build user accounts | Subtasks: sign-up; login; password reset; profile page", {"single": False}),
    ("Write a short release announcement", {"single": True}),
    ("Migrate the app to the new payment provider | Subtasks: API client; webhooks; data migration; remove old SDK", {"single": False}),
]

QA_SYS = "Decide if a coding change is risky or broad enough that an independent reviewer should test it (needs_qa=true), or a small contained change (needs_qa=false). Reply with JSON."
QA_EX = [
    ("Change the button color on the settings page", {"needs_qa": False}),
    ("Rewrite the authentication system to use OAuth | Subtasks: providers; token storage; migrate sessions", {"needs_qa": True}),
    ("Add a tooltip to the export icon", {"needs_qa": False}),
    ("Move all data from SQLite to Postgres with a migration script", {"needs_qa": True}),
]

KIND_SYS = "Classify each to-do item by the kind of work: coding, writing, research, ops, data or other. Reply with JSON."
KIND_EX = [
    ("Add pagination to the users table component", {"kind": "coding"}),
    ("Fix the crash when uploading an empty file", {"kind": "coding"}),
    ("Write a FAQ page about subscription billing", {"kind": "writing"}),
    ("Draft a cover letter for the backend role", {"kind": "writing"}),
    ("Find out which payment providers support SEPA and compare their fees", {"kind": "research"}),
    ("Investigate why login is slow on Safari", {"kind": "research"}),
    ("Set up staging environment variables on the server", {"kind": "ops"}),
    ("Tag and publish version 2.3.0 of the package", {"kind": "ops"}),
    ("Make a chart of weekly signups from the analytics export", {"kind": "data"}),
    ("Merge the two customer spreadsheets and remove duplicate rows", {"kind": "data"}),
    ("Book a call with the accountant for Friday", {"kind": "other"}),
    ("Send the invoice reminder email to Globex", {"kind": "other"}),
]

RATING_SYS = (
    "You rate a task from a project to-do list so Ergo can pick AI models for it. "
    'Reply with JSON {"kind": "coding" | "writing" | "research" | "ops" | "data" | "other", "complexity": 1-5, "reasoning": 1-5}. '
    "complexity: 1=trivial single edit, 2=small routine, 3=moderate multi-part, 4=large subsystem, 5=major architecture. "
    "reasoning: 1=mechanical, 2=straightforward, 3=some debugging/design, 4=hard tradeoff/root-cause, 5=deep algorithmic/security."
)
RATING_CASES = [
    ("Fix typo in README.md", "coding", 1, 1),
    ("Change primary button border radius to 6px", "coding", 1, 1),
    ("Add dark/light theme toggle persisted in settings", "coding", 2, 2),
    ("Refactor storage manager into read/write modules with unit tests | Subtasks: Split modules; Add unit tests; Update imports; Migrate callers", "coding", 4, 3),
    ("Investigate race condition causing PTY bridge memory leak and fix lock ordering | Subtasks: Reproduce; Profile heap; Fix race; Regression test", "coding", 4, 5),
    ("Design multi-tenant database schema with row-level security policies and migration scripts | Subtasks: Tables; RLS Policies; Migrations; Audit tests", "coding", 5, 5),
    ("Write a short release announcement blog post", "writing", 2, 2),
    ("Compare 5 vector databases for local-first desktop apps and recommend one | Subtasks: Benchmark latency; Summarize tradeoffs", "research", 3, 3),
    ("Configure nightly cron backups of ~/.ergo with 14-day retention", "ops", 2, 2),
    ("Clean exported customer CSV: dedupe emails and normalize phone numbers", "data", 2, 2),
    ("Calculate retention cohorts from events table and export CSV | Subtasks: Query events; Compute cohorts", "data", 3, 3),
    ("Post weekly progress update to #ergo-dev Slack channel", "other", 1, 1),
]

STEER_SYS = """You read one message a user sent to an AI coding agent while it worked on their task, and decide whether it says anything about how capable the AI model was.
- "too_weak": the user is unhappy with the quality of the work or asks for a stronger model (e.g. "this is wrong, try again", "that's not what I asked for", "use a smarter model").
- "too_strong": the user says the model is more than needed or asks for a cheaper one (e.g. "switch to a cheaper model", "this is overkill").
- "none": anything else — ordinary instructions, extra requirements, clarifications, questions, approvals (e.g. "also update the README", "use the existing helper", "looks good").
Reply with JSON: {"signal": "too_weak" | "too_strong" | "none"}"""

STEER_CASES = [
    ("this is completely broken, stop and try again with a smarter model", "too_weak"),
    ("that's not what I asked for at all, redo it", "too_weak"),
    ("upgrade to opus, this one keeps failing the tests", "too_weak"),
    ("wrong file again, use a better model", "too_weak"),
    ("this is way overkill for a typo fix, switch to a cheaper model", "too_strong"),
    ("downgrade to haiku next time, too expensive for a simple rename", "too_strong"),
    ("use a smaller model for this formatting pass", "too_strong"),
    ("also update the README with the new flag", "none"),
    ("use the existing helper in src/lib/parser.ts instead of writing a new one", "none"),
    ("looks good so far, keep going", "none"),
    ("make sure tests run with npm test before finishing", "none"),
    ("don't touch package.json, only edit src/components/StatusBar.tsx", "none"),
]

SUMMARY_SYS = (
    'Write a concise working brief for a task as ONLY valid JSON (no fences) with keys: '
    '"brief" (Markdown with ## Goal and ## Done when), '
    '"taskKind" ("coding"|"writing"|"research"|"ops"|"data"|"other"), '
    '"requiresVerifier" (boolean), '
    '"taskRating" ({"complexity": 1-5, "reasoning": 1-5}).'
)
SUMMARY_CASES = [
    ("Fix tasks with a code line not toggling their checkbox", [], "coding", False),
    ("Refactor storage manager into read/write modules with tests | Subtasks: Split modules; Add tests; Migrate callers", ["Split modules", "Add tests", "Migrate callers"], "coding", True),
    ("Draft onboarding email sequence for new beta users | Subtasks: Welcome email; Day 3 tips", ["Welcome email", "Day 3 tips"], "writing", False),
    ("Clean exported customer CSV and dedupe emails", [], "data", False),
    ("Design database schema with row-level permissions and migrations | Subtasks: Tables; Policies; Migrations", ["Tables", "Policies", "Migrations"], "coding", True),
    ("Configure nightly backup cron job for ~/.ergo", [], "ops", False),
]

AC_CTX = (
    "- Hovering over text that has markdown formatting over it should pop up the markdown characters around it\n"
    "- Draggable task cards\n"
    "- Built-in search (so users don't have to use Ctrl+F)\n"
)
AC_CASES = [
    ("a right-click context menu should show up in the task list, with options for", "Collapsed tasks that have 1 or more subtasks completed should show a little muted (n/n) hint"),
    ("Tasks that are completely checked should", "Draggable task cards"),
    ("the last-used project needs to be the one that restores when", "the AI profile and project need to be synced"),
    ("Execution cards in the AI workspace need to be archived if the user", "Clicking Tab inside a task should indent it"),
    ("support for codeblocks (not just", "copy/cut/delete for tasks needs to be better"),
    ("Add reminders for tasks, which should ping the user at a specific time with", "Visual Storytelling"),
    ("allowed folders should be grouped into either", "a right-click context menu should show up"),
    ("Add a dark/light theme toggle persisted in", "Settings modal should save changes automatically"),
]


def post_json(port, path, body, timeout=25):
    req = urllib.request.Request(
        f"http://127.0.0.1:{port}{path}",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return data, (time.time() - t0) * 1000.0


def shots(system, examples, query):
    msgs = [{"role": "system", "content": system}]
    for q, a in examples:
        msgs.append({"role": "user", "content": q})
        msgs.append({"role": "assistant", "content": json.dumps(a)})
    msgs.append({"role": "user", "content": query})
    return msgs


def ask_schema(port, messages, schema, max_tokens=64, timeout=25):
    body = {
        "messages": messages,
        "temperature": 0,
        "max_tokens": max_tokens,
        "cache_prompt": True,
        "chat_template_kwargs": {"enable_thinking": False},
        "response_format": {"type": "json_schema", "json_schema": {"name": "a", "schema": schema}},
    }
    out, ms = post_json(port, "/v1/chat/completions", body, timeout=timeout)
    content = out["choices"][0]["message"].get("content") or ""
    return json.loads(content), ms


def tt(title, subs):
    return title + (" | Subtasks: " + "; ".join(subs) if subs else "")


def run_evals(port, fast=False):
    tasks = T[:16] if fast else T
    shape_lat = []
    single_ok = 0
    qa_cod_total = 0
    qa_cod_ok = 0
    kind_ok = 0

    for title, subs, kind, simple, _mcps, hard in tasks:
        q = tt(title, subs)
        try:
            sm, ms1 = ask_schema(
                port,
                shots(SIMPLE_SYS, SIMPLE_EX, q),
                {"type": "object", "properties": {"single": {"type": "boolean"}}, "required": ["single"]},
            )
            shape_lat.append(ms1)
            if bool(sm.get("single")) == simple:
                single_ok += 1
        except Exception:
            pass

        if kind == "coding":
            qa_cod_total += 1
            try:
                qa, ms2 = ask_schema(
                    port,
                    shots(QA_SYS, QA_EX, q),
                    {"type": "object", "properties": {"needs_qa": {"type": "boolean"}}, "required": ["needs_qa"]},
                )
                shape_lat.append(ms2)
                if bool(qa.get("needs_qa")) == hard:
                    qa_cod_ok += 1
            except Exception:
                pass

        try:
            kd, ms3 = ask_schema(
                port,
                shots(KIND_SYS, KIND_EX, q),
                {"type": "object", "properties": {"kind": {"type": "string", "enum": KINDS}}, "required": ["kind"]},
            )
            shape_lat.append(ms3)
            if kd.get("kind") == kind:
                kind_ok += 1
        except Exception:
            pass

    # Task rating
    rating_kind_ok = 0
    comp_err = []
    reas_err = []
    rating_lat = []
    for text, g_kind, g_comp, g_reas in RATING_CASES:
        try:
            r, ms = ask_schema(
                port,
                [{"role": "system", "content": RATING_SYS}, {"role": "user", "content": f"Task: {text}"}],
                {
                    "type": "object",
                    "properties": {
                        "kind": {"type": "string", "enum": KINDS},
                        "complexity": {"type": "integer", "minimum": 1, "maximum": 5},
                        "reasoning": {"type": "integer", "minimum": 1, "maximum": 5},
                    },
                    "required": ["kind", "complexity", "reasoning"],
                },
                max_tokens=64,
            )
            rating_lat.append(ms)
            if r.get("kind") == g_kind:
                rating_kind_ok += 1
            comp_err.append(abs(int(r["complexity"]) - g_comp))
            reas_err.append(abs(int(r["reasoning"]) - g_reas))
        except Exception:
            pass

    # Steering classifier
    steer_ok = 0
    steer_lat = []
    for msg, gold in STEER_CASES:
        try:
            s, ms = ask_schema(
                port,
                [{"role": "system", "content": STEER_SYS}, {"role": "user", "content": f"Message: {msg}"}],
                {"type": "object", "properties": {"signal": {"type": "string", "enum": ["too_weak", "too_strong", "none"]}}, "required": ["signal"]},
                max_tokens=32,
            )
            steer_lat.append(ms)
            if s.get("signal") == gold:
                steer_ok += 1
        except Exception:
            pass

    # Summary JSON
    sum_valid = 0
    sum_kind_ok = 0
    sum_ver_ok = 0
    sum_lat = []
    for title, subs, g_kind, g_ver in SUMMARY_CASES:
        try:
            q = tt(title, subs)
            s, ms = ask_schema(
                port,
                [{"role": "system", "content": SUMMARY_SYS}, {"role": "user", "content": f"Task: {q}"}],
                {
                    "type": "object",
                    "properties": {
                        "brief": {"type": "string"},
                        "taskKind": {"type": "string", "enum": KINDS},
                        "requiresVerifier": {"type": "boolean"},
                        "taskRating": {
                            "type": "object",
                            "properties": {
                                "complexity": {"type": "integer", "minimum": 1, "maximum": 5},
                                "reasoning": {"type": "integer", "minimum": 1, "maximum": 5},
                            },
                            "required": ["complexity", "reasoning"],
                        },
                    },
                    "required": ["brief", "taskKind", "requiresVerifier", "taskRating"],
                },
                max_tokens=220,
                timeout=35,
            )
            sum_lat.append(ms)
            brief = str(s.get("brief") or "").strip()
            if len(brief) >= 40 and ("##" in brief or "Goal" in brief or "Done" in brief):
                sum_valid += 1
            if s.get("taskKind") == g_kind:
                sum_kind_ok += 1
            if bool(s.get("requiresVerifier")) == g_ver:
                sum_ver_ok += 1
        except Exception:
            pass

    # Autocomplete FIM (/infill first, fallback to qwen35 tokens via /completion if empty)
    fim_nonempty = 0
    fim_lat = []
    fim_samples = []
    fim_mode = "infill"
    for prefix, nxt in AC_CASES:
        in_p = AC_CTX + "- " + prefix
        in_s = "\n- " + nxt + "\n"
        text = ""
        ms = 0.0
        try:
            out, ms = post_json(port, "/infill", {"input_prefix": in_p, "input_suffix": in_s, "n_predict": 20, "temperature": 0, "stop": ["\n"]}, timeout=20)
            text = (out.get("content") or "").strip()
        except Exception:
            pass
        if not text:
            try:
                prompt = f"<|fim_suffix|>{in_s}<|fim_prefix|>{in_p}<|fim_middle|>"
                out2, ms2 = post_json(port, "/completion", {"prompt": prompt, "n_predict": 20, "temperature": 0, "stop": ["\n", "<|endoftext|>", "<|fim_pad|>"]}, timeout=20)
                t2 = (out2.get("content") or "").strip()
                if t2:
                    text = t2
                    ms = ms2
                    fim_mode = "qwen35_tokens"
            except Exception:
                pass
        fim_lat.append(ms)
        if text and len(text.split()) <= 15:
            fim_nonempty += 1
        if len(fim_samples) < 3:
            fim_samples.append(f"{prefix[-28:]} -> {text!r}")

    def med(xs):
        if not xs:
            return 0
        s = sorted(xs)
        return round(s[len(s) // 2])

    return {
        "tasks_n": len(tasks),
        "single_acc": round(100 * single_ok / max(len(tasks), 1), 1),
        "qa_acc": round(100 * qa_cod_ok / max(qa_cod_total, 1), 1),
        "kind_acc": round(100 * kind_ok / max(len(tasks), 1), 1),
        "shape_med_ms": med(shape_lat),
        "rating_kind_acc": round(100 * rating_kind_ok / len(RATING_CASES), 1),
        "rating_comp_mae": round(sum(comp_err) / max(len(comp_err), 1), 2) if comp_err else None,
        "rating_reas_mae": round(sum(reas_err) / max(len(reas_err), 1), 2) if reas_err else None,
        "rating_med_ms": med(rating_lat),
        "steer_acc": round(100 * steer_ok / len(STEER_CASES), 1),
        "steer_med_ms": med(steer_lat),
        "summary_valid_acc": round(100 * sum_valid / len(SUMMARY_CASES), 1),
        "summary_kind_acc": round(100 * sum_kind_ok / len(SUMMARY_CASES), 1),
        "summary_ver_acc": round(100 * sum_ver_ok / len(SUMMARY_CASES), 1),
        "summary_med_ms": med(sum_lat),
        "fim_usable": f"{fim_nonempty}/{len(AC_CASES)}",
        "fim_mode": fim_mode,
        "fim_med_ms": med(fim_lat),
        "fim_samples": fim_samples,
    }


def wait_ready(port, proc, timeout_s=45):
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        if proc.poll() is not None:
            raise RuntimeError(f"llama-server exited early with code {proc.returncode}")
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=2) as r:
                if r.status == 200:
                    return
        except Exception:
            pass
        time.sleep(0.25)
    raise RuntimeError("llama-server health timeout")


def pick_free_port(start=11500, end=11599):
    import socket
    for port in range(start, end + 1):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--server", required=True)
    p.add_argument("--model", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--port", type=int, default=0)
    p.add_argument("--threads", type=int, default=4)
    p.add_argument("--fast", action="store_true")
    args = p.parse_args()
    if args.port == 0:
        args.port = pick_free_port()

    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("LLAMA_")}
    bin_dir = os.path.dirname(os.path.abspath(args.server))
    env["LD_LIBRARY_PATH"] = f"{bin_dir}:{env.get('LD_LIBRARY_PATH', '')}".rstrip(":")

    cmd = [
        "nice", "-n", "10",
        args.server,
        "-m", args.model,
        "--host", "127.0.0.1",
        "--port", str(args.port),
        "-c", "4096",
        "-t", str(args.threads),
        "--reasoning", "off",
        "--no-webui",
        "--no-slots",
    ]
    proc = subprocess.Popen(cmd, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        wait_ready(args.port, proc, timeout_s=45)
        res = run_evals(args.port, fast=args.fast)
        res["model"] = args.name
        print(json.dumps(res, indent=2))
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


if __name__ == "__main__":
    main()
