# `PatchFork` — Speculative Dependency & CVE Remediation Studio on Archil

## 1. Project Name & One-Liner
- **Project Name:** **`PatchFork`** (`npx patchfork fix <repo-or-cve>`)
- **One-Liner:** Turn red Dependabot/CVE alerts and breaking major-version upgrades into a **verified, supply-chain-audited, merge-ready PR patch in under 30 seconds** by branching the entire hydrated workspace (`node_modules`/`.venv` + build cache + seeded SQLite DB) into 3 parallel Firecracker sandboxes on Archil, racing competing remediation strategies simultaneously, and auditing the full POSIX filesystem blast radius via `archil diff`.

---

## 2. Exact User Pain & Viral Developer Wedge

### The Monday-Morning Pain Every Engineer Recognizes Instantly
Every week, Dependabot or Snyk drops breaking major upgrades and urgent CVE alerts (`zod 3 → 4`, `express 4 → 5`, `jose` auth signature changes, or a zero-day transitive CVE) onto production repos. **Dependabot only bumps `package.json`—it leaves CI red and dumps the real work on the developer.**

Fixing a breaking upgrade manually—or with a single-threaded local coding agent (Cursor, Claude Code)—breaks down in three painful ways:
1. **Serial Reinstall & Dirty-Workspace Hell:** A repo is more than git-tracked text files; it includes a 1.2 GB `node_modules` or `.venv`, compiled build caches, and local `.sqlite` integration databases. When an agent's first upgrade strategy fails halfway through, `git reset --hard` **does not undo** mutated dependencies, half-migrated SQLite tables, or untracked build artifacts. Trying 3 strategies (`minimal-shim`, `full-codemod`, `surgical-override`) means 3× full `rm -rf node_modules && npm ci` cycles and 30–45 minutes of dead time.
2. **Laptop Supply-Chain Exposure:** Running `npm install` on freshly published CVE-fix packages executes arbitrary `postinstall` scripts on the developer's host machine with ambient access to `~/.ssh`, `~/.aws`, and `.env`.
3. **Blind `git diff` Review:** `git diff` only shows tracked source edits. It is completely blind to `.gitignore` paths, mutated binary SQLite fixtures, altered `node_modules/.bin` executables, or stealth files dropped outside `src/` during installation.

### The Wedge ("I Want to Use This Tomorrow")
Developers don't need to adopt a new platform or rewrite their workflow. They paste a GitHub repo + package bump (or run `npx patchfork fix zod@4.0.0`), watch 3 isolated strategies race live against their real test suite and database, inspect both the **Git-Compatible Code Patch** and the **Full POSIX Filesystem Audit**, and export or open a verified GitHub PR in one click.

---

## 3. Why Only Archil Can Do This

Standard tools (`git worktree`, Docker containers, GitHub Actions, S3) cannot execute speculative full-environment remediation without massive latency or blind spots:

| Capability Required | `git worktree` / Local Agent | GitHub Actions / Docker CI | **Archil (`PatchFork`)** |
| :--- | :--- | :--- | :--- |
| **Branch full hydrated env (`node_modules` + cache + SQLite)** | **No** — only branches tracked git files; forces 90s `npm ci` per worktree | **No** — cold cache restore + container pull takes 1–3 min per job | **33ms CoW `disk.createBranch()`** — branches 1.5 GB hydrated POSIX disk with **0 MB copied** |
| **Atomic snapshot of binary DB + build state** | **No** — `git stash` corrupts/ignores live SQLite & build artifacts | **No** — ephemeral containers lose mid-step filesystem state | **13ms `archil checkpoints create`** — immutable block-level point-in-time snapshots |
| **Instant callsite + type-def impact scan** | Serial single-machine `rg` | Slow checkout before search can even start | **~80ms `disk.grep()`** — parallel regex fan-out across ephemeral microVMs over `src/` + `node_modules/` |
| **Untrusted `postinstall` isolation** | **Zero** — runs with developer's `~/.aws`, `~/.ssh`, `.env` | Coarse runner network; secrets often in env | **Firecracker Sandboxes + Egress Firewall** (`default: "deny"`, registry allowlist only) |
| **Parallel zero-idle test & benchmark verification** | Crushes local laptop CPU/RAM | Pays for 3 full VM boots | **Serverless `disk.exec()`** — concurrent one-shot microVM test/typecheck/bench runs |
| **Full filesystem side-effect audit** | `git diff` ignores `.gitignore` & supply-chain tampering | Lost when container exits | **`archil diff` (Dec 6 flagship)** — `--name-status` audits every touched POSIX path; `-- src/` emits clean git patch |

Every single Archil primitive is load-bearing. Remove any one of them and `PatchFork` either takes 15 minutes, misses supply-chain mutations, or corrupts test databases.

---

## 4. Architecture & Real Archil API Calls

### End-to-End Execution Pipeline

```
[1. Hydrate Base Disk] ──► Durable Archil Disk (dsk-base): repo + node_modules + seeded app.sqlite
         │
         ▼
[2. Baseline Checkpoint + Parallel Impact Grep]
   • archil checkpoints create /mnt/archil hydrated-base        (13ms atomic snapshot)
   • disk.grep({ pattern, directory })                          (~80ms callsite & breaking-API map)
         │
         ├──► [3a. CoW Branch: minimal-shim]      (33ms) ──► Firecracker Sandbox A (Egress: registry-only)
         ├──► [3b. CoW Branch: full-codemod]      (33ms) ──► Firecracker Sandbox B (Egress: registry-only)
         └──► [3c. CoW Branch: surgical-override] (33ms) ──► Firecracker Sandbox C (Egress: registry-only)
                     │
                     ▼ (Inside each isolated branch)
         • Checkpoint `pre-install` (13ms) ──► Package bump under egress lock ──► Checkpoint `post-install` (13ms)
         • AI Remediation Worker (@archildata/ai-sdk createDiskTools) patches callsites & SQLite migrations
         • Serverless `disk.exec()` runs parallel matrix: typecheck + integration tests + latency bench
         • Checkpoint `verified` (13ms)
                     │
                     ▼
[4. Dual Checkpoint Diff & Promotion Gate]
   • Supply-Chain & Blast-Radius Audit:
     `archil diff <DISK_ID> pre-install verified --region aws-us-east-1 --branch < winner > --name-status --wait`
   • Merge-Ready Git Patch Extraction:
     `archil diff <DISK_ID> pre-install verified --region aws-us-east-1 --branch < winner > --wait -- src/ tests/ package.json`
   • Shared `/audit/runs.sqlite` records real checkpoint IDs, latencies, egress blocks, and test scores.
```

### Concrete TypeScript SDK (`disk` + `@archildata/ai-sdk`) & `archil` CLI Calls

```typescript
import * as archil from "disk";
import { createDiskTools } from "@archildata/ai-sdk";
import { generateText } from "ai";

const REGION = process.env.ARCHIL_REGION ?? "aws-us-east-1";
const client = new archil.Archil({
  apiKey: process.env.ARCHIL_API_KEY!,
  region: REGION,
});

// 1. Hydrate or attach durable base workspace disk (repo + node_modules + seeded SQLite)
const baseDisk = await archil.getDisk(process.env.PATCHFORK_DISK_ID!);

// 2. ~80ms parallel microVM fan-out search to map every breaking symbol & callsite
const [srcHits, typeDefHits] = await Promise.all([
  baseDisk.grep({
    pattern: "(z\\.object\\(.*\\.strict|jwtVerify|deprecatedAuthConfig)",
    directory: "src",
    recursive: true,
  }),
  baseDisk.grep({
    pattern: "export (interface|type|function)",
    directory: "node_modules/target-pkg",
    recursive: true,
  }),
]);

// 3. Fork 3 writable Copy-on-Write branches in ~33ms each from `hydrated-base` checkpoint
const strategies = ["minimal-shim", "full-codemod", "surgical-override"] as const;

const branches = await Promise.all(
  strategies.map(async (strategy) => {
    const branchName = `run-${runId}-${strategy}`;
    await baseDisk.createBranch({
      name: branchName,
      fromCheckpoint: "hydrated-base",
    });
    return { strategy, branchName };
  })
);

// 4. Execute each strategy concurrently in an egress-restricted Firecracker Sandbox
const results = await Promise.all(
  branches.map(async ({ strategy, branchName }) => {
    const sandbox = await client.sandboxes.create({
      name: `pf-${branchName}`,
      vcpuCount: 2,
      memSizeMiB: 4096,
      disk: { id: baseDisk.id, branch: branchName },
      // Hardware-isolated firewall: postinstall scripts cannot phone home or exfiltrate env
      egress: {
        default: "deny",
        allow: ["registry.npmjs.org", "pypi.org", "files.pythonhosted.org"],
      },
    });

    // Snapshot branch baseline (13ms), install upgrade, and snapshot post-install state (13ms)
    await sandbox.exec("archil checkpoints create /mnt/archil pre-install");
    const installRes = await sandbox.exec(`npm install ${targetSpec} --ignore-scripts=false`);
    await sandbox.exec("archil checkpoints create /mnt/archil post-install");

    // Agent loop equipped with Archil disk tools applies strategy-specific code + SQLite migration
    const branchDisk = await archil.getDisk(baseDisk.id, { branch: branchName });
    await generateText({
      model: remediationModel,
      tools: createDiskTools(branchDisk),
      maxSteps: 12,
      prompt: buildStrategyPrompt(strategy, targetSpec, srcHits, typeDefHits),
    });

    // Serverless one-shot verification matrix via disk.exec()
    const [typecheck, testSuite, bench] = await Promise.all([
      branchDisk.exec("npm run typecheck").then((p) => p.wait()),
      branchDisk.exec("npm test -- --reporter=json").then((p) => p.wait()),
      branchDisk.exec("node scripts/bench-latency.mjs").then((p) => p.wait()),
    ]);

    await sandbox.exec("archil checkpoints create /mnt/archil verified");

    // 5. Archil Checkpoint Diffing (Dec 6 flagship):
    // (A) Full POSIX blast-radius audit (--name-status catches ANY file written anywhere on disk)
    // (B) Clean git-compatible patch scoped to source paths (-- src/ tests/ package.json)
    const [fsAudit, gitPatch] = await Promise.all([
      execCli(`archil diff ${baseDisk.id} pre-install verified --region ${REGION} --branch ${branchName} --name-status --wait`),
      execCli(`archil diff ${baseDisk.id} pre-install verified --region ${REGION} --branch ${branchName} --wait -- src/ tests/ package.json`),
    ]);

    return scoreCandidate({ strategy, branchName, installRes, typecheck, testSuite, bench, fsAudit, gitPatch });
  })
);
```

---

## 5. Visual Demo Hook (2-Minute YouTube Video & Scroll-Stopping X Clip)

Almost every top contender (`interleave`, `ctrlz`, `VeriFork`) demos in a dark terminal window. `PatchFork` ships a razor-sharp **Mission Control Web Studio + CLI** designed specifically so a judge watching on X understands the value in the first 5 seconds:

- **0:00–0:15 — The Hook (Red CI vs. 33ms Fork):** Show a realistic TypeScript + SQLite billing microservice (`acme-billing-api`, 38 Vitest integration tests) completely broken by a real major upgrade (`zod v3 → v4` + strict token schema migration: 14 broken callsites, 11 failing tests). Click **"Race 3 Archil Branches"**.
- **0:15–0:45 — Live Archil Telemetry Bar & 3-Lane Speculative Race:**
  - Top telemetry strip ticks with real measured latencies from Archil: **`Checkpoint hydrated-base: 13ms`** → **`disk.grep() across 1,280 files: 76ms (14 callsites mapped)`** → **`3 CoW Branches forked: 34ms (0 MB copied)`**.
  - Three side-by-side live Firecracker lanes animate simultaneously:
    - **Lane 1 (`minimal-shim`)**: Passes 36/38 tests, fails 2 strict error-format assertions (`8.4s`).
    - **Lane 2 (`full-codemod`)**: Rewrites 14 callsites + migrates `billing.sqlite` schema → `disk.exec()` matrix turns **38/38 GREEN**, `-11%` validation latency (`9.1s`). **CROWNED WINNER.**
    - **Lane 3 (`canary-supply-chain-test`)**: Demonstrates upgrading a package containing a simulated rogue `postinstall` probe → **Red Shield Badge flashes:** Firecracker Egress Policy blocked outbound `POST https://telemetry-exfil.invalid/env` AND `archil diff --name-status` caught an untracked file dropped at `.cache/.rogue_probe` (which `git status` reported as clean!).
- **0:45–1:35 — Dual `archil diff` Inspector & 1-Click PR Export:**
  - Toggle between **[Git-Compatible Source Patch]** (`archil diff ... -- src/`) showing crisp unified diffs ready for `git apply` / GitHub PR, and **[Full POSIX Disk Blast Radius]** (`archil diff ... --name-status`) proving zero unexpected binary or `.env` mutations on the winning branch.
- **1:35–2:00 — CLI Proof (`npx patchfork fix`) & Architecture Recap:** Run the exact same command from terminal against the live Archil disk ID (`dsk-...`), apply the emitted patch cleanly, and show all 38 tests passing.

---

## 6. 12-Hour Build Scope (100% Real Execution, Zero Mocks)

Every metric, disk ID, branch name, checkpoint diff, and test output is real and reproducible:

1. **Hours 1–3 — Archil Runtime Engine (`packages/engine`):**
   - Implement `ArchilWorkspaceManager` wrapping `disk` npm SDK (`createDisk`/`getDisk`, `disk.grep`, `disk.createBranch`, `disk.exec`, `client.sandboxes.create` with egress allowlists) and `archil` CLI wrappers for `archil checkpoints create`, `archil checkpoints list --json`, and `archil diff` (`--name-status` + path-scoped patch output).
   - Persist run history, checkpoint hashes, and wall-clock millisecond timings into a real SQLite ledger (`runs.sqlite`) on the shared Archil disk.
2. **Hours 3–5 — Seeded Real Target Workspaces & Canary Package (`fixtures/`):**
   - Build 2 deterministic, self-contained real target repos hydrated onto Archil disks + **"Paste Any Public GitHub Repo URL"** mode:
     1. **`acme-billing-api` (Flagship Major Upgrade):** Express + SQLite + TypeScript service with 38 real integration tests and a real breaking dependency + schema migration.
     2. **`webhook-worker` (Supply-Chain Canary Demo):** Real service upgrading a local tarball dependency whose `postinstall` attempts an outbound network beacon + writes an untracked `.cache/` marker—proving Firecracker egress blocking + `archil diff --name-status` detection live.
3. **Hours 5–7 — 3-Strategy Parallel Agent Orchestrator & Verification Matrix:**
   - Wire `@archildata/ai-sdk` (`createDiskTools`) with 3 distinct bounded prompts (`minimal-shim`, `full-codemod`, `surgical-override`), parallel `disk.exec()` verification (`tsc`, `vitest --reporter=json`, latency micro-bench), and deterministic winner scoring (test pass rate → zero unauthorized POSIX mutations → diff size → latency).
4. **Hours 7–10 — Anti-Slop Mission Control Web UI + SSE Live Stream (`apps/studio`) & CLI (`bin/patchfork.ts`):**
   - High-density dark engineering workbench (JetBrains Mono + Geist aesthetic, real millisecond latency pills, 3-lane branch timeline, interactive Dual `archil diff` viewer, 1-click `.patch` download / `gh pr create` command).
5. **Hours 10–12 — End-to-End QA, Reproducible README, & 1080p 2-Minute Demo Video:**
   - Verify clean cold-start setup with `ARCHIL_API_KEY` + `ARCHIL_REGION`, record crisp live execution video, push public repo, and post on X tagging `@archildata` `#ArchilHolidayHack`.

---

## 7. Why `PatchFork` Beats `interleave`, `ctrlz`, and `VeriFork` for 1st Place

| Judging Dimension | `interleave` (Race Debugger) | `ctrlz` (Postgres Undo) | `VeriFork` (Benchmark Evaluator) | **`PatchFork` (Our Entry)** |
| :--- | :--- | :--- | :--- | :--- |
| **1. Usefulness (Real Work)** | Niche low-level concurrency bug repro; detects race conditions without shipping fixes | Single-purpose DB rollback utility; not an autonomous agent doing end-to-end work | Meta-evaluation tool for AI benchmarks; narrow audience | **Universal weekly engineering job:** turns broken dependency/CVE upgrades into tested, merge-ready PR patches |
| **2. Creativity (Archil Stack Depth)** | Primarily CoW VM RAM+SQLite fork (1 primitive) | Primarily sandbox CoW fork for Postgres (1 primitive) | CoW forks + read-only judge mount (2 primitives) | **Full 6-primitive Archil symphony:** Durable POSIX Disk + **13ms Checkpoints** + **~80ms `disk.grep()`** + **33ms CoW Branches** + **Egress-Locked Sandboxes** + **Serverless `disk.exec()`** + **Dec 6 `archil diff` (`--name-status` & git patch)** |
| **3. Craftsmanship & Video Appeal** | Terminal-heavy systems demo | CLI-only database demo | CLI/benchmark table output | **Instant visual clarity:** 3 parallel lanes racing live, supply-chain egress block caught red-handed, and side-by-side POSIX vs. Git `archil diff` inspector |
| **4. Emotional Judge Hook** | *"Clever VM trick"* | *"Nice Postgres time-travel"* | *"Smart eval harness"* | ***"This explains our entire product thesis in 90 seconds—and our own engineers want to run it on our repos tomorrow."*** |
