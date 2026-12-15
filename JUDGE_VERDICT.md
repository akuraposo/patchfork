# Archil Holiday Hackathon — Adversarial Judge Verdict (`JUDGE_VERDICT.md`)

**Judge:** `judge` (Adversarial Hackathon Judge)  
**Inputs Evaluated:** `RUBRIC.md`, `COMPETITOR_MAP.md`, `PITCH_PROTO.md` (**ForkPatch**), `PITCH_PRODUCT.md` (**PatchFork**), `PITCH_CREATIVE.md` (**RedBranch**)  
**Target:** 1st Place — Mac mini (`#ArchilHolidayHack`)

---

## 1. Executive Decision

**DECISIVE WINNER: `PatchFork`** (`PITCH_PRODUCT.md`) — *Speculative Dependency & CVE Remediation Studio on Archil*

**Score Summary (50-Point Scale, 1–10 per Axis):**

| Criterion | `PatchFork` (Product) | `RedBranch` (Creative) | `ForkPatch` (Proto) |
| :--- | :---: | :---: | :---: |
| **1. Usefulness (Real Work)** | **9.5** | 7.5 | 8.0 |
| **2. Creativity & Archil-Native Depth** | **9.2** | **9.5** | 8.5 |
| **3. Competitive Differentiation** | **9.2** | 9.0 | 8.0 |
| **4. Demo Video & Visual Wow Factor** | **8.8** *(9.5 w/ upgrades)* | **9.5** | 7.5 |
| **5. 12-Hour Execution & Real-Proof Feasibility** | **9.0** | 6.0 | 7.5 |
| **TOTAL SCORE** | **45.7 / 50 (9.14)** | **41.5 / 50 (8.30)** | **39.5 / 50 (7.90)** |
| **VERDICT** | **WINNER (LOCKED)** | **KILLED (2nd — Cherry-Picked)** | **KILLED (3rd — Absorbed)** |

---

## 2. Ruthless Scoring & Kill Reasons

### Winner: `PatchFork` (`PITCH_PRODUCT.md`) — 45.7 / 50
- **Why It Wins:**
  1. **Universal Weekly Developer Wedge:** Every developer and Archil engineer immediately recognizes the Monday-morning pain of Dependabot/CVE bumps leaving CI red, dirty `node_modules` / `.sqlite` fixtures surviving `git reset`, and untrusted `postinstall` scripts running on laptops with `~/.ssh` and `~/.aws`. `npx patchfork fix` + Web Studio produces a concrete, merge-ready `.patch`.
  2. **Most Coherent "Why Only Archil?" Argument:** `git worktree` only branches git-tracked source files; it cannot branch a 1.5 GB hydrated workspace (`node_modules` + build cache + seeded `.sqlite`), forcing repeated slow installs. Archil's **33ms CoW branches** clone the entire POSIX workspace with **0 MB copied**, **13ms checkpoints** snapshot binary DBs & build state atomically, **~80ms `disk.grep()`** maps callsites across `src/` and `node_modules/`, **Firecracker egress isolation** quarantines untrusted `postinstall` scripts, **serverless `disk.exec()`** races checks in parallel, and **Dec 6 `archil diff`** does double duty (`--name-status` catches hidden POSIX side effects while `-- src/` emits a clean `git apply` patch).
  3. **Highest Real-Proof Feasibility in 6–8 Hours:** Running `tsc`, `vitest`/`pytest`, and `archil diff` inside ephemeral `disk.exec()` microVMs is deterministic and stateless-friendly, avoiding brittle background-server lifecycle orchestration or zero-shot exploit generation.
- **Spec Bugs Caught During Judging (Fixed in Section 4):**
  1. **Lane 3 Contradiction:** Section 4 defined strategies `minimal-shim`, `full-codemod`, and `surgical-override`, while Section 5 abruptly replaced Lane 3 with `canary-supply-chain-test`. Fixed below by separating **Scenario 1 (3-Strategy Speculative Upgrade Race)** and **Scenario 2 (CVE Supply-Chain Quarantine)**.
  2. **Unverified SDK Pseudo-Code:** `PITCH_PRODUCT.md` wrote `baseDisk.createBranch()`, `archil.getDisk(id, { branch })`, `branchDisk.exec()`, and `sandboxes.create({ egress })`. Archil docs confirm CLI/API commands (`archil branches create`, `archil checkpoints create`, `archil diff`, `sandboxes.create` with `networkPolicy`, `disk.exec`, `disk.grep`), so Hour 0–1 must verify exact installed `disk` npm / REST / CLI signatures against live Archil Cloud before locking implementation calls.
  3. **Windows Host + Plan Tier Risks:** Our workspace host is Windows (`archil mount` FUSE is Linux/macOS only), and Archil docs note custom egress policies (`networkPolicy`) apply to paid plans (need live verification on `$100 HOLIDAYHACK` credits). Spec below resolves both cleanly.

### Killed #1: `RedBranch` (`PITCH_CREATIVE.md`) — 41.5 / 50
- **Strengths:** Brilliant asymmetric hook (*"Prove It, Don't Lint It"*), strongest pure Archil creative loop (Red detonation branches -> Checkpoint Diff breach proof -> clean `pre-attack` Blue patch race), and sharpest visual identity (Obsidian `#09090B`, Signal Red `#FF3B30`, Phosphor Green `#10B981` Tactical Branch Graph).
- **Fatal Kill Reasons:**
  1. **6–8 Hour Execution & Demo-Fragility Risk (6.0/10):** A single run requires up to **13 CoW branches** (4 Red + up to 9 Blue) and **13+ microVM executions**. Every Red branch must boot a live HTTP server inside a stateless microVM, wait for readiness, execute an LLM-synthesized live exploit without payload/header hallucinations, shut down cleanly before taking a 13ms checkpoint (avoiding SQLite WAL corruption), and then launch 3 Blue branches per breach. Under a 6–8h build window, one flaky exploit generation turns a real vulnerability into a false "Safe Decoy" on camera.
  2. **Narrower Generalization (7.5/10):** Auto-remediating test-backed dependency/CVE upgrades works across ordinary repos with `npm test` / `pytest`, whereas zero-shot live exploit generation against arbitrary app auth/DB schemas is brittle outside handcrafted demos.

### Killed #2: `ForkPatch` (`PITCH_PROTO.md`) — 39.5 / 50
- **Strengths:** Clean systems framing, strong focus on the native SQLite audit ledger on the Archil disk, and clean 3-strategy parallel execution pipeline.
- **Fatal Kill Reasons:**
  1. **Redundant with `PatchFork`, Less Sharp Wedge:** Attacks the exact same problem space as `PatchFork` but stays abstract (*"breaking dependency upgrades, CVEs, and regressions"*) with no `npx` CLI wedge, no Firecracker egress supply-chain isolation story, and no concrete named target scenarios.
  2. **Same-Branch `archil diff` Error:** `PITCH_PROTO.md` proposed `diff(ckpt-base, ckpt-a)` across `main` and a branch. Archil's `archil diff` requires both checkpoints to reside on the **same branch**—a bug `PatchFork` avoided by taking `pre-install` and `verified` checkpoints on the branch itself.

---

## 3. Concrete Upgrades Cherry-Picked into `PatchFork`

To maximize 1st-Place odds without adding fragile scope, `PatchFork` absorbs 3 specific upgrades from the runner-ups:

1. **From `RedBranch` — Tactical Branch Graph Aesthetic & Visual Drama:**
   - Replace generic dashboard panes with `RedBranch`'s high-contrast **Obsidian (`#09090B`) / Signal Red (`#FF3B30`) / Phosphor Green (`#10B981`) / JetBrains Mono** Tactical Branch Graph: visually animate `hydrated-base` splitting into parallel 33ms CoW branch nodes, highlight **Signal Red** disqualifications/supply-chain catches, and crown the **Phosphor Green** verified winner.
2. **From `RedBranch` — Clean Two-Scenario Storyboard (Fixing the Lane 3 Mismatch):**
   - **Scenario 1 (`Speculative Upgrade Race` on `acme-billing-api`):** Races `minimal-shim`, `surgical-override`, and `full-codemod` in parallel against 38 real Vitest + SQLite integration tests. `minimal-shim` fails regression checks (`35/38`); `surgical-override` passes `38/38` tests **but** fails/penalizes on the `archil diff --name-status` blast-radius gate (bloated `node_modules`/build cache/SQLite churn); `full-codemod` passes `38/38` with the tightest verified `archil diff` (`5` files) and wins.
   - **Scenario 2 (`CVE Supply-Chain Quarantine` on `webhook-worker`):** Upgrades an untrusted CVE-fix local tarball inside a Firecracker sandbox. `git status` reports only `package.json` + lockfile touched, while **Firecracker Egress Policy** blocks the `postinstall` exfiltration probe AND **`archil diff --name-status`** exposes stealth untracked writes (`.cache/.exfil-beacon` + tampered `node_modules/.bin/`) in Signal Red.
3. **From `ForkPatch` — Durable Native SQLite Audit Ledger on the Archil Disk:**
   - Persist every run's real Archil disk ID, branch names, checkpoint IDs, measured latencies (`grep_ms`, `ckpt_ms`, `branch_ms`, `exec_ms`, `diff_ms`), test counts, and POSIX mutation counts inside `/mnt/archil/.patchfork/runs.sqlite` on the durable Archil disk, displayed in an **Audit Ledger** drawer in the UI and CLI.

---

## 4. Final Locked Product Spec: `PatchFork`

### Identity & Positioning
- **Name:** `PatchFork`
- **Tagline:** *Speculative Dependency & CVE Remediation Studio on Archil — Fork the full workspace in 33ms, race 3 fixes in isolated Firecracker microVMs, and audit every byte via `archil diff`.*
- **Entry Points:**
  1. **Web Mission Control Studio** (Next.js / React + Tailwind + SSE live stream)
  2. **CLI** (`npx patchfork fix ...` / `node bin/patchfork.js ...`) sharing the exact same TypeScript runtime engine.

### Architecture (Windows-Compatible Host + 100% Cloud Archil Execution)
Because the build/demo host is Windows (where Linux/macOS FUSE `archil mount` does not run natively), **all filesystem mutations, checkpoints, builds, tests, and diffs execute inside Archil's Linux Firecracker cloud**:
1. **Hydrated Base Disk (`dsk-...`):** Provisioned once via `disk` SDK (`createDisk` / `getDisk`), seeded with target repo + pre-installed `node_modules` + seeded `.sqlite` test DB + local offline package tarball store (`.patchfork-registry/`) + `.patchfork/runs.sqlite`.
2. **Baseline Snapshot & Instant Recon:**
   - Capture `hydrated-base` checkpoint inside an Archil sandbox (`archil checkpoints create /mnt/archil hydrated-base`, ~13ms) or via Archil Control Plane API.
   - Run `disk.grep()` (~80ms) over `src/` and `node_modules/` to map affected callsites and exported type signatures.
3. **33ms CoW Branch Fan-Out:**
   - Create 3 writable branches from `hydrated-base` (`archil branches create <diskId> <branch> --from-checkpoint hydrated-base --region <region>` or SDK/REST equivalent).
4. **Parallel Isolated Execution (`disk.exec()` / Firecracker Sandboxes):**
   - On each branch: capture `pre-install` checkpoint -> install target/local upgrade -> invoke AI remediation worker (`@archildata/ai-sdk` `createDiskTools` or bounded tool-calling loop over branch files) -> run parallel verification commands (`tsc --noEmit`, `vitest run --reporter=json`, deterministic CVE/regression check) -> capture `verified` checkpoint.
   - For **Scenario 2 (Supply-Chain Quarantine)**, execute inside an egress-restricted Firecracker Sandbox (`sandboxes.create` with `networkPolicy` / default-deny egress) so any outbound network probe from `postinstall` is blocked at the microVM boundary.
5. **Dual-Mode Dec 6 `archil diff` Gate (Same-Branch Checkpoints):**
   - **Audit Gate:** `archil diff <diskId> pre-install verified --region <region> --branch <branch> --name-status --wait` -> enumerates *every* POSIX path added/modified/deleted (including `.gitignore` paths, `node_modules`, `.cache`, `.sqlite`).
   - **PR Patch Export:** `archil diff <diskId> pre-install verified --region <region> --branch <branch> --wait -- src/ tests/ package.json` -> emits a clean `git apply`-compatible unified diff.
6. **Deterministic Arbiter & Native SQLite Ledger:**
   - Score branches strictly: `(1) test_pass_rate == 100%` -> `(2) zero unauthorized POSIX mutations outside allowlist + zero egress blocks` -> `(3) minimal diff footprint` -> `(4) benchmark/exec latency`.
   - Record all real IDs, timings, and diff stats into `/mnt/archil/.patchfork/runs.sqlite`.

---

## 5. Exact Feature Scope (6–8 Hour Execution Lock)

### MUST SHIP (Core Path — Non-Negotiable)
1. **Hour 0–1 Platform Verification Spike (`scripts/verify-archil.ts`):** Verify `ARCHIL_API_KEY` + `ARCHIL_REGION`, installed `disk`, `@archildata/ai-sdk`, and `archil` CLI/REST API exact signatures for: `createDisk`, `grep`, `exec`, `checkpoints`, `branches`, `diff --name-status`, `diff -- <path>`, and `sandboxes.create` egress policy (`networkPolicy`).
2. **Real Target Fixtures (`fixtures/`):**
   - **`acme-billing-api` (Scenario 1):** Realistic TypeScript + Express + SQLite billing service with ~20–38 real Vitest integration tests, broken by a major schema/API upgrade (seeded with a local upgrade tarball so installs are fast, deterministic, and offline-safe). Ensure `minimal-shim` demonstrably misses strict schema/CVE edge tests, `surgical-override` passes tests with noisy/excessive POSIX footprint, and `full-codemod` wins cleanly.
   - **`webhook-worker` (Scenario 2):** Realistic service upgrading a local tarball CVE patch whose `postinstall` script attempts outbound exfiltration (e.g., reading `.env` and hitting a blocked endpoint) and drops an untracked binary/marker in `.cache/` & `node_modules/.bin/`—cleanly caught by Firecracker egress block + `archil diff --name-status` while `git status` sees nothing.
3. **Engine + Parallel Orchestrator (`packages/engine`):**
   - Real Archil client wrapper capturing wall-clock `ms` timings for every Archil primitive.
   - 3-strategy parallel remediation runner using `@archildata/ai-sdk` (`createDiskTools` / Gemini model) + deterministic `disk.exec()` test/typecheck verification + dual `archil diff` parser + SQLite ledger persistence on the Archil disk.
   - Bonus **Custom GitHub Repo Mode** (paste public repo URL + target package/command, hydrates onto a fresh/branched Archil disk and runs the exact same pipeline).
4. **Anti-Slop Mission Control Web UI (`apps/studio`) + CLI (`bin/patchfork`):**
   - Dark tactical workbench (`#09090B`, `#FF3B30`, `#10B981`, JetBrains Mono) with SSE live streaming:
     - Top real-ms telemetry strip (`Checkpoint`, `disk.grep`, `3x CoW Fork`, `disk.exec`, `archil diff`).
     - Interactive Tactical Branch Graph + 3 side-by-side branch execution lanes.
     - Dual `archil diff` Inspector toggling **[Git-Compatible Patch (`-- src/`)]** vs. **[Full POSIX Blast Radius (`--name-status`)]** with Signal Red unauthorized-write highlights.
     - SQLite Audit Ledger view + 1-click `.patch` download.
   - Working CLI command printing live branch progress, table of latencies/diff counts, and emitting the `.patch` file locally.
5. **Reproducible Docs, Verification, & Submission Package:**
   - Crisp `README.md` with architecture diagram, exact Archil primitives breakdown, and zero-friction setup instructions.
   - 1080p 2-minute YouTube demo showing **real** Archil disk IDs, real latencies, real `archil diff` outputs, and CLI parity, plus `#ArchilHolidayHack` X post tagging `@archildata`.

### EXPLICITLY CUT (Do Not Build — Scope Traps)
- Do **NOT** implement automatic live `gh pr create` OAuth flows (emit `.patch` + copyable `git apply` / `gh pr create` CLI command instead).
- Do **NOT** implement multi-tenant user auth, billing, or SaaS login.
- Do **NOT** attempt FUSE `archil mount` on the Windows host—run disk commands via `disk` SDK / `disk.exec()` / `sandboxes` / Control Plane API.
- Do **NOT** rely on fragile public `npm install` network latency for the core demo fixtures; vendor local `.tgz` packages onto the Archil disk while still allowing real registry installs in Custom Repo mode if network policy permits.

---

## 6. Real-Proof & Anti-Fake Requirements (Zero Exceptions)

1. **Zero Mocked Metrics or Canned Diffs:** Every displayed `diskId` (`dsk-...`), `branchName`, `checkpointName`, millisecond timing (`grepMs`, `ckptMs`, `branchMs`, `execMs`, `diffMs`), test output, and `archil diff` payload in UI, CLI, and video MUST originate from a live Archil API/CLI call executed against real Archil infrastructure.
2. **Pre-Flight Check on Egress Policy Tier:** In Hour 0–1, test `sandboxes.create` with a restrictive `networkPolicy` on the active account. If custom `networkPolicy` allowlists are blocked by free-tier restrictions, document the exact capability observed and use default-deny egress (or OS-level sandbox isolation + real outbound connection failure verification) without ever faking a firewall log.
3. **Humanized Repo Artifacts:** Run `humanizer` review across `README.md`, UI copy, and X/YouTube descriptions before shipping so there is zero AI-slop phrasing.
4. **End-to-End Clean-Room Verification:** Run both the Web UI flow and `patchfork` CLI end-to-end after final edits, capture real output logs/screenshots, and verify `git apply` on the exported `.patch` turns a fresh broken checkout green.
