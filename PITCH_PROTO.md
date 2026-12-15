# ForkPatch — Archil Holiday Hackathon Pitch (`concept-proto`)

## Project Name
**ForkPatch** — *Speculative Multi-Branch Remediation & Verification Engine*

## One-Liner
An autonomous systems remediation agent that maps blast radius in ~80ms with `disk.grep()`, forks a broken repository into 3 isolated 33ms Archil CoW disk branches, races competing fixes inside Firecracker `disk.exec()` microVMs, and promotes the cleanest verified winner using Archil's filesystem-level checkpoint diffing.

---

## Exact Problem
Engineering teams face a recurring, high-stakes bottleneck: **remediating breaking dependency upgrades, CVEs, and production regressions** across complex repositories.

Current coding agents fail at this in two structural ways:
1. **Sequential Guess-and-Pollute:** An agent edits a single mutable workspace, runs `npm install` or `pytest`, breaks something else, and tries to undo its own mess. Spinning up 3 separate Docker containers or copying gigabytes of `node_modules`/`.venv` fixtures for parallel attempts takes minutes and blows up disk I/O.
2. **The `git diff` Blind Spot:** `git diff` only inspects tracked source files. When an agent runs package managers, build scripts, or untrusted tests, hidden side effects—mutated lockfiles, rogue `postinstall` writes inside `node_modules`, stray artifacts in `/tmp`, or corrupted local databases—go completely unnoticed.

Teams need an agent that can **speculatively race multiple remediation strategies in parallel**, **prove exact filesystem integrity** (not just `git diff`), and **promote only a deterministically verified fix** without risking the main workspace.

---

## Why Only Archil Can Do This
`ForkPatch` is built around the exact intersection of Archil's primitives—making it painful or impossible to replicate on S3, Docker, Lambda, or Git worktrees:

| Step | Archil Primitive Used | Why S3 / Docker / Lambda / Git Fails |
| :--- | :--- | :--- |
| **1. Persistent Workspace + Audit State** | **Durable POSIX Shared Disk + Native SQLite** | S3 lacks POSIX semantics and cannot run native SQLite/build toolchains without slow sync. |
| **2. Blast-Radius Discovery** | **Parallel `disk.grep()` (~80ms)** | Fans out regex search across ephemeral microVMs directly next to the data—no local clone or slow container boot. |
| **3. Immutable Base Snapshot** | **13ms Checkpoints** | Captures the full 5GB+ workspace (including `node_modules`, `.venv`, fixtures) in ~13ms regardless of disk size. |
| **4. Speculative Parallelism** | **33ms CoW Disk Branches** | Forks 3 independent, writable POSIX filesystems from `ckpt-base` in ~33ms each with zero data duplication (vs. minutes copying Docker volumes/worktrees). |
| **5. Zero-Trust Execution** | **Serverless `disk.exec()` / Firecracker Sandboxes** | Runs each agent's patch + test suite in isolated Firecracker microVMs concurrently. Broken builds or rogue scripts cannot corrupt `main` or sibling branches. |
| **6. Unforgeable Side-Effect Audit** | **Git-Compatible Checkpoint Diffing (Dec 6 Flagship)** | Diffs the *entire* POSIX disk (`ckpt-base` → `ckpt-final`) per branch—catching untracked mutations in `node_modules` or build caches that `git diff` misses. |

---

## Architecture & Real Archil API Calls

`ForkPatch` consists of two tightly coupled layers:
1. **Archil Orchestrator & Speculative Agent Runtime (Node.js ≥ 22.19 + TypeScript)** using the `disk` SDK (`npm install disk`) and `@archildata/ai-sdk`.
2. **Mission Control Web UI (Next.js + Tailwind)** streaming real-time execution events, latencies, and checkpoint diffs over Server-Sent Events (SSE).

### Execution Pipeline

```text
[Target Repo on Archil Disk: main]
        │
        ├─► 1. disk.grep() (~80ms) ──► Maps all broken callsites & imports
        │
        ├─► 2. Checkpoint: ckpt-base (~13ms)
        │
        ├───┬──────────────────┬──────────────────┐
        ▼   ▼                  ▼                  ▼
  [Branch A: Shim]    [Branch B: Refactor]  [Branch C: Pin/Downgrade]
  (33ms CoW fork)     (33ms CoW fork)       (33ms CoW fork)
        │                  │                  │
        ▼                  ▼                  ▼
  disk.exec()         disk.exec()           disk.exec()
  Apply patch +       Apply patch +         Apply patch +
  run test suite      run test suite        run test suite
        │                  │                  │
        ▼                  ▼                  ▼
  ckpt-a (~13ms)      ckpt-b (~13ms)        ckpt-c (~13ms)
  diff(base, a)       diff(base, b)         diff(base, c)
        │                  │                  │
        └──────────────────┴──────────────────┘
                           │
                           ▼
        [Deterministic Arbiter + SQLite Ledger on Disk]
        Scores: Test Exit Code + Build Pass + Checkpoint Diff Blast Radius
        Promotes cleanest verified branch & records audit trail
```

### Real Archil SDK / CLI Integration Surface
*(Exact `disk` SDK method signatures to be verified against the installed `disk` npm package in Hour 0–1)*:
1. **Workspace Setup:** `createDisk({ name: "forkpatch-workspace" })` + seed target repository & pre-warmed dependencies onto the POSIX disk.
2. **Fast Triage:** `disk.grep()` (or `npx disk grep`) to locate all affected imports, deprecated APIs, and test targets in <100ms.
3. **Base Snapshot:** Create immutable checkpoint `ckpt-base` on the main disk.
4. **Parallel CoW Forking:** Branch `ckpt-base` into 3 independent writable branches:
   - `fix/minimal-shim` (adds backward-compatible adapter layer)
   - `fix/api-refactor` (migrates callsites to new v2 API cleanly)
   - `fix/dependency-pin` (pins/patches dependency + lockfile)
5. **Isolated MicroVM Execution:** Dispatch 3 concurrent `disk.exec()` runs—one per branch—executing the LLM-generated patch and running the real deterministic test suite (`npm test` / `pytest`) + static checks inside Firecracker isolation.
6. **Filesystem-Level Checkpoint Diffing:** Capture `ckpt-final` on each branch and invoke Archil's **Checkpoint Diff** API/CLI (`ckpt-base` → `ckpt-final`) to retrieve every modified, added, or deleted path on the disk.
7. **Deterministic Arbitration & Promotion:**
   - **Hard Gate:** Test suite exit code === `0` and build/lint === `0`.
   - **Blast-Radius Score:** Ranks passing branches by minimal filesystem footprint from the Archil Checkpoint Diff (e.g., penalizing a branch that passed tests but mutated 300+ files in `node_modules` or `/tmp`).
   - **Audit Ledger:** Persists run metadata, real Archil operation latencies (`grep_ms`, `ckpt_ms`, `branch_ms`, `exec_ms`), and checkpoint diff manifests into a native **SQLite** database stored directly on the Archil disk.

---

## Visual Demo Hook (2-Minute YouTube Video)
Unlike terminal-only entries, `ForkPatch` is built for immediate visual clarity in a 2-minute demo:

- **0:00 – 0:20 (The Hook):** Show a real failing repository (e.g., a Node/TypeScript service broken by a major dependency upgrade + a hidden `postinstall`/side-effect trap). Explain why sequential agents fail and why `git diff` misses filesystem side effects.
- **0:20 – 0:45 (Blast Radius in 80ms + 13ms Checkpoint):** Hit **"Run Speculative Remediation"** in the Mission Control UI. Judges watch real `disk.grep()` return all affected callsites in ~80ms, followed by `ckpt-base` snapping in ~13ms.
- **0:45 – 1:25 (The 3-Branch MicroVM Race):** Live topology graph splits into 3 parallel **33ms CoW branches** (`Shim`, `Refactor`, `Pin`). Three side-by-side terminal panes stream live `disk.exec()` stdout/stderr from Firecracker microVMs as each strategy patches and runs `npm test` concurrently.
- **1:25 – 1:45 (The "Aha!" Checkpoint Diff Moment):** Two branches pass `npm test`, **but** Archil's **Checkpoint Diff Viewer** exposes that Branch C mutated 180+ files in `node_modules` / cache, whereas Branch B (`API Refactor`) modified only **4 source files** with zero side effects.
- **1:45 – 2:00 (Promotion & Audit):** `ForkPatch` promotes Branch B as the verified winner, displays the native SQLite audit ledger on the Archil disk, and shows real Archil latency metrics (`grep`, `checkpoint`, `3x CoW fork`, `exec`).

---

## 12-Hour Build Scope (Shippable & Zero-Fake)

| Window | Milestone | Concrete Deliverable |
| :--- | :--- | :--- |
| **Hours 0–2** | **Archil Primitives Harness** | Install `disk` + `@archildata/ai-sdk`, authenticate `ARCHIL_API_KEY`, verify real `createDisk`, `grep`, `checkpoint`, `branch`, `exec`, and `checkpoint diff` calls end-to-end. |
| **Hours 2–4** | **Target Repo & Trap Design** | Create a clean, realistic TypeScript/Node (or Python) service repo with real breaking API tests and a realistic noisy-side-effect vs. surgical-fix contrast. Seed it onto an Archil disk. |
| **Hours 4–7** | **Speculative Agent + Arbiter** | Build the 3-strategy parallel orchestrator (`Shim`, `Refactor`, `Pin`), concurrent `disk.exec()` test runner, Checkpoint Diff parser, and native SQLite audit ledger on disk. |
| **Hours 7–10** | **Mission Control UI** | Build crisp Next.js + Tailwind dashboard with SSE live stream: DAG/Branch topology, 3-lane live `disk.exec()` logs, Archil latency telemetry bar, and interactive Checkpoint Diff inspector. |
| **Hours 10–11** | **E2E Verification & Hardening** | Run full end-to-end flows against live Archil cloud, verify zero mocked outputs, and write crisp `README.md` with architecture diagram and setup instructions. |
| **Hours 11–12** | **Demo Video & Submission** | Record tight 2-minute 1080p YouTube demo showing real execution, publish repo, and post `#ArchilHolidayHack` on X tagging `@archildata`. |

---

## Why It Beats `interleave` / `ctrlz` / `VeriFork`

1. **Real End-to-End Work vs. Narrow Dev Utilities:**
   - `ctrlz` only does Postgres DB undo; `interleave` only debugs race conditions; `VeriFork` only evaluates/optimizes benchmarks.
   - `ForkPatch` performs **complete end-to-end software remediation**—discovering blast radius, generating competing patches, running isolated tests, auditing filesystem integrity, and promoting a verified fix.
2. **Full Multi-Primitive Archil Showcase (5+ Primitives Together):**
   - Top competitors rely on 1–2 primitives (mainly CoW forks). `ForkPatch` weaves together **Durable POSIX Disk + SQLite**, **Parallel `disk.grep()`**, **13ms Checkpoints**, **33ms CoW Branches**, **Serverless `disk.exec()`**, AND **Archil's brand-new Dec 6 Checkpoint Diffing** into a single cohesive workflow.
3. **Visual Mission Control vs. Terminal-Only Demos:**
   - Judges explicitly emphasized *"A clear demo video goes a long way."* While `interleave`, `ctrlz`, and `VeriFork` are terminal-heavy, `ForkPatch` delivers a live, high-craft visual race of 3 parallel Firecracker branches + an interactive Checkpoint Diff side-effect detector that makes Archil's speed and differentiation unmistakable in 10 seconds.
