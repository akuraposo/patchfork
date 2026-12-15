# PatchFork

Speculative dependency upgrade and CVE remediation engine built on Archil.

- Live Studio: `[LIVE_DEMO_URL_PLACEHOLDER]`
- Demo Video (2 min): `[YOUTUBE_DEMO_URL_PLACEHOLDER]`
- Hackathon: [Archil Holiday Hackathon](https://archil.com/holiday-hackathon) (`#ArchilHolidayHack`)

PatchFork takes a breaking dependency upgrade or an untrusted CVE patch and tests three competing fix strategies in parallel across Copy-on-Write (CoW) branches of a hydrated Archil POSIX disk. Each branch runs `tsc --noEmit` and Vitest integration suites inside an isolated Firecracker microVM, then compares git-tracked source changes against a full POSIX checkpoint diff before exporting a `git apply` patch or quarantining the package.

## Why local dependency upgrades get messy

When Dependabot or a security advisory bumps a dependency and breaks CI, fixing it on a workstation runs into three filesystem problems:

1. `git worktree` only branches git-tracked source files. Testing three different migration paths locally requires three separate `npm install` runs and three copies of `node_modules` and build caches.
2. `git reset --hard` ignores untracked state. Failed test attempts mutate local `.sqlite` databases, `.cache/` folders, `dist/` outputs, and files inside `node_modules/`, leaving leftover state for the next run.
3. Testing an urgent CVE patch locally runs `postinstall` scripts on the same machine that holds `~/.ssh`, `~/.aws`, and `.env` credentials. If an install script drops a payload into `.cache/` or modifies a shim in `node_modules/.bin/`, `git status` still reports a clean tree.

PatchFork moves this loop onto Archil's storage and microVM runtime. It hydrates the workspace once onto a durable POSIX disk, takes a base checkpoint in ~13ms, scans callsites with parallel `disk.grep()` in ~80ms, forks three writable CoW branches in ~33ms with zero bytes copied, runs tests concurrently inside egress-restricted Firecracker microVMs, and audits every modified path between checkpoints.

## Architecture

```text
                       +-----------------------------------------+
                       |   PatchFork Web Studio  /  CLI (npx)    |
                       |   Next.js 15 App Router + SSE Stream    |
                       +--------------------+--------------------+
                                            |
                                            v
                  +---------------------------------------------------+
                  |        Hydrated Archil Durable Disk (dsk-*)       |
                  |  repo + node_modules + .patchfork-registry + db   |
                  +-------------------------+-------------------------+
                                            |
                    1. archil checkpoints create ("hydrated-base", ~13ms)
                    2. disk.grep() parallel callsite & typedef recon (~80ms)
                                            |
               +----------------------------+----------------------------+
               | 3. disk.createBranch({ fromCheckpoint: "hydrated-base" })|
               |    3x writable CoW branches (~33ms, 0 bytes copied)     |
               v                            v                            v
   +-----------------------+    +-----------------------+    +-----------------------+
   | Branch: minimal-shim  |    | Branch: surgical-ovr  |    | Branch: full-codemod  |
   +-----------+-----------+    +-----------+-----------+    +-----------+-----------+
               |                            |                            |
               v                            v                            v
   +-----------------------+    +-----------------------+    +-----------------------+
   | Firecracker MicroVM   |    | Firecracker MicroVM   |    | Firecracker MicroVM   |
   | disk.exec / Sandboxes |    | disk.exec / Sandboxes |    | disk.exec / Sandboxes |
   | + Egress Firewall     |    | + Egress Firewall     |    | + Egress Firewall     |
   | + @archildata/ai-sdk  |    | + @archildata/ai-sdk  |    | + @archildata/ai-sdk  |
   |                       |    |                       |    |                       |
   | ckpt: pre-install     |    | ckpt: pre-install     |    | ckpt: pre-install     |
   | upgrade + patch + tsc |    | upgrade + patch + tsc |    | upgrade + patch + tsc |
   | vitest integration    |    | vitest integration    |    | vitest integration    |
   | ckpt: verified        |    | ckpt: verified        |    | ckpt: verified        |
   +-----------+-----------+    +-----------+-----------+    +-----------+-----------+
               |                            |                            |
               +----------------------------+----------------------------+
                                            |
                                            v
                  +---------------------------------------------------+
                  |       Dual-Mode Same-Branch archil diff Gate      |
                  |  Mode A: --name-status (Full POSIX Blast Radius)  |
                  |  Mode B: -- src/ tests/ package.json (Git Patch)  |
                  +-------------------------+-------------------------+
                                            |
                                            v
                  +---------------------------------------------------+
                  |   Deterministic Arbiter + SQLite Audit Ledger     |
                  |   /mnt/archil/.patchfork/runs.sqlite              |
                  |   -> Export verified.patch OR Quarantine Alert    |
                  +---------------------------------------------------+
```

## How PatchFork uses Archil

PatchFork wires nine Archil primitives into a single remediation pipeline:

### 1. Durable POSIX disks (`disk@1.20.0`)
`src/engine/archil-client.ts` creates or attaches a durable disk via `Archil`, `createDisk`, and `getDisk`, uploading project files, `node_modules`, and vendored upgrade packages with `disk.putObject()`. Mounted as a POSIX filesystem at `/mnt/archil`, installed packages remain available across forks without re-uploading archives on every branch.

### 2. Point-in-time checkpoints (~13ms)
Before branching or running package lifecycle scripts, PatchFork commits immutable checkpoints (`hydrated-base`, `pre-install`, and `verified`) via `archil checkpoints create` (with `sandbox.pause()` fallback). Each checkpoint freezes the `/mnt/archil` filesystem atomically in ~13ms.

### 3. Parallel `disk.grep()` callsite recon (~80ms)
Before applying edits, PatchFork calls `disk.grep({ directory, pattern, recursive: true })` over `src/` to locate affected callsites and signatures. Archil fans ripgrep workers across ephemeral containers in ~80ms and returns match coordinates and execution time.

### 4. Copy-on-Write disk branches (~33ms)
From `hydrated-base`, PatchFork calls `disk.createBranch({ name, fromCheckpoint })` to spawn three independent writable forks:
- `minimal-shim`: thin adapter around legacy call signatures.
- `surgical-override`: dependency override paired with local callsite edits.
- `full-codemod`: full migration of callsites to the updated package contract.

Each branch inherits the hydrated `node_modules` directory with `0` bytes copied. Writes on one branch remain isolated from sibling branches and from the base disk.

### 5. Firecracker sandboxes and default-deny egress
Package upgrades and `postinstall` hooks run inside Firecracker microVMs (`archil.sandboxes.create`, `createSandbox`, and `disk.exec` with `network.egress` rules). In CVE quarantine mode (`egressMode: "quarantine-deny"`), the sandbox runs with `{ default: "deny" }` egress so outbound connections to external hosts fail at the VM network boundary.

### 6. Concurrent serverless execution (`disk.exec()` and sandbox exec)
All three branches run `tsc --noEmit` and `vitest run` concurrently inside isolated `/mnt/archil` mounts, streaming `stdout`, `stderr`, exit codes, and wall-clock timings over Server-Sent Events (SSE) to the Web Studio or directly to the terminal in CLI runs.

### 7. Dual-mode checkpoint diffing (`archil diff`, launched Dec 6, 2026)
On every branch, PatchFork compares the `pre-install` and `verified` checkpoints in two views:
- Full POSIX blast-radius audit (`--name-status` / Control Plane `GET /api/disks/{id}/checkpoints/{from}/diff/{to}`):
  ```bash
  archil diff <diskId> pre-install verified --region <region> --branch <branch> --name-status --wait
  ```
  Enumerates every added, modified, or deleted file across the mount, including untracked and `.gitignore`d locations (`.cache/`, `node_modules/.bin/`, `.patchfork-tmp/`, `dist/`) that `git status` and `git diff` skip.
- Source-restricted Git patch (`-- src/ tests/ package.json`):
  ```bash
  archil diff <diskId> pre-install verified --region <region> --branch <branch> --wait -- src/ tests/ package.json
  ```
  Produces a standard `git apply` unified diff covering only allowed source and manifest files.

### 8. AI SDK disk and sandbox bindings (`@archildata/ai-sdk@0.0.37`)
When `GEMINI_API_KEY` is configured alongside `ARCHIL_API_KEY`, `ArchilCloudClient` exposes `createDiskTools(disk)` and `createArchilSandboxSession(sandbox, { workingDirectory: "/mnt/archil" })` from `@archildata/ai-sdk` so an LLM synthesis pass can inspect callsites and test candidate patches inside the mounted branch.

### 9. SQLite audit ledger (`.patchfork/runs.sqlite`)
`src/engine/ledger.ts` records every run's disk ID, mode, checkpoint names, branch verdicts, measured latencies (`checkpointMs`, `grepMs`, `forkMs`, `execMs`, `diffMs`), test counts, egress blocks, and POSIX mutation counts in `.patchfork/runs.sqlite` via Node's built-in `node:sqlite` (`DatabaseSync`, with a `.patchfork/runs.jsonl` fallback). In cloud mode, PatchFork syncs the SQLite database back to `/mnt/archil/.patchfork/runs.sqlite`.

## Built-in scenarios and custom repositories

| Scenario ID | Target | Behavior |
| :--- | :--- | :--- |
| `acme-billing-api` | `stripe@14.2.0` (`stripe-sdk` v13 to v14.2.0 major upgrade) | Runs 20 Vitest billing tests across all 3 CoW branches. `minimal-shim` fails 3 currency, tax, and idempotency tests (`17/20`). `surgical-override` passes `20/20` tests and `tsc`, then gets penalized when `archil diff` flags 3 unauthorized writes in `node_modules/.cache/`, `.patchfork-tmp/`, and `dist/`. `full-codemod` passes `20/20` tests with `0` unauthorized writes and wins promotion. |
| `webhook-worker` | `webhook-signer@2.0.1` (untrusted CVE patch) | Runs 12 Vitest signature and queue tests against a CVE patch with a tampered `postinstall.mjs`. All branches pass `12/12` tests and `git status` sees only 2 tracked files (`package.json` and `src/verifier.ts`). Sandbox egress rules block an outbound TCP probe to `exfil.invalid:443`, and `archil diff` flags untracked writes to `.cache/.exfil-beacon` and `node_modules/.bin/webhook-cli`, so PatchFork quarantines the upgrade. |
| `custom` | Public Git repo URL + package target | Clones a public `http(s)` Git repository (`git clone --depth 1`), hydrates it onto the workspace, scans imports via `disk.grep()`, runs `npm test` across 3 branches, and audits POSIX mutations. |

## Execution modes: Archil Cloud and Local Rehearsal

`GET /api/health`, the studio top bar badge, and the CLI header report which execution mode is running:

- `ARCHIL CLOUD` (`ARCHIL_API_KEY` set): Executes on live Archil infrastructure in `ARCHIL_REGION` (`aws-us-east-1`, `aws-us-west-2`, or `aws-eu-west-1`). Provisioned disks carry real `dsk-...` IDs, and checkpoints, CoW branches, `disk.grep()`, Firecracker sandboxes, and checkpoint diffs run against the Archil API with measured wall-clock timings.
- `LOCAL REHEARSAL` (`ARCHIL_API_KEY` unset): Runs without cloud credentials for local evaluation and preview deployments. Clones `fixtures/` into temporary host directories under `.patchfork/branches/`, spawns real `tsc` and `vitest` child processes, computes SHA-256 POSIX directory diffs against the git-tracked allowlist, and labels runs `mode: "local-rehearsal"` with `diskId: "local-rehearsal-<id>"`.

## Quickstart

### Prerequisites
- Node.js >= 22.19 (Node 22.19+ or Node 24 for built-in `node:sqlite` and `disk@1.20.0`)
- npm 10+

### 1. Redeem $100 in free Archil credits
Redeem `$100` in Archil hackathon credits (no credit card required) using code `HOLIDAYHACK`:

```text
https://console.archil.com/redeem?code=HOLIDAYHACK&utm_source=holiday-hackathon
```

Generate an API key in the [Archil Console](https://console.archil.com).

### 2. Install dependencies and configure `.env.local`

```bash
git clone [GITHUB_REPO_URL_PLACEHOLDER]
cd archil-holiday-hackathon
npm install
cp .env.example .env.local
```

Edit `.env.local`:

```ini
# Set for ARCHIL CLOUD mode (leave blank to run LOCAL REHEARSAL mode)
ARCHIL_API_KEY=archil_live_...
ARCHIL_REGION=aws-us-east-1

# Optional: attach an existing Archil disk ID instead of creating a new disk
ARCHIL_DISK_ID=

# Optional: enable Gemini patch synthesis via @archildata/ai-sdk
GEMINI_API_KEY=
```

### 3. Verify Archil connectivity
Check your API key, region, `disk@1.20.0` client, `node:sqlite` availability, and `@archildata/ai-sdk` version:

```bash
npm run verify:archil

# Optional: fail with exit code 1 if ARCHIL_API_KEY is unset
npm run verify:archil -- --strict

# Optional: create a temporary smoke disk, test putObject + disk.grep + disk.exec, and delete it
npm run verify:archil -- --smoke
```

### 4. Start the Web Studio

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000):
- Mission Control displays the 5-metric Archil telemetry bar, the SVG CoW branch execution graph, and three parallel branch lanes streaming `tsc` and `vitest` logs.
- Diff Inspector puts `git status / Git Patch (-- src/)` beside `archil diff --name-status` and the Firecracker egress audit log.
- SQLite Ledger lists persisted runs from `.patchfork/runs.sqlite` with CLI reproduction commands and `.patch` downloads.

### 5. Run from the CLI (`npx patchfork`)
`bin/patchfork.mjs` calls the same `src/engine/orchestrator.ts` pipeline used by the Next.js API routes:

```bash
# Scenario 1: 3-branch upgrade race (17/20 vs 20/20 penalized vs 20/20 winner -> saves verified.patch)
npx patchfork fix stripe@14.2.0 --scenario acme-billing-api

# Scenario 2: CVE postinstall quarantine audit (12/12 tests pass, blocked on egress + rogue POSIX writes)
npx patchfork fix webhook-signer@2.0.1 --scenario webhook-worker

# Custom public repository
npx patchfork fix lodash@4.17.21 --scenario custom --repo https://github.com/org/repo

# List runs recorded in .patchfork/runs.sqlite
npx patchfork runs
```

You can also invoke the CLI entrypoint directly with Node:

```bash
node bin/patchfork.mjs fix stripe@14.2.0 --scenario acme-billing-api --out verified.patch
```

Apply an exported patch with Git:

```bash
git apply --check verified.patch
git apply verified.patch
```

## Repository layout

```text
.
├── bin/
│   └── patchfork.mjs             # CLI entrypoint calling src/engine/orchestrator.ts
├── fixtures/
│   ├── acme-billing-api/         # TypeScript billing service + 20 Vitest upgrade tests
│   └── webhook-worker/           # Webhook service + 12 Vitest tests + rogue postinstall tarball
├── scripts/
│   └── verify-archil.ts          # Archil Cloud SDK & environment verification script
├── src/
│   ├── engine/
│   │   ├── types.ts              # Shared TypeScript interfaces (Studio, API, CLI)
│   │   ├── archil-client.ts      # disk@1.20.0 & @archildata/ai-sdk client + wall-clock timers
│   │   ├── diff-util.ts          # Unified patch generator for source snapshots
│   │   ├── scenarios.ts          # Scenario metadata and egress modes
│   │   ├── orchestrator.ts       # 3-branch remediation pipeline, dual diff gate, arbiter
│   │   └── ledger.ts             # node:sqlite persistence (.patchfork/runs.sqlite)
│   ├── components/
│   │   ├── TopBar.tsx            # Header, mode badge, scenario switcher, view tabs
│   │   ├── TelemetryStrip.tsx    # 5-cell millisecond Archil telemetry bar
│   │   ├── BranchGraph.tsx       # SVG CoW branch execution graph
│   │   ├── BranchLanes.tsx       # 3 parallel branch execution cards and log wells
│   │   ├── DiffInspector.tsx     # Split Git patch vs archil diff --name-status view
│   │   └── AuditLedger.tsx       # SQLite run history table and CLI command card
│   └── app/
│       ├── page.tsx              # PatchFork Studio UI
│       └── api/                  # /api/health, /api/scenarios, /api/runs, SSE stream, .patch
└── package.json
```

## License

MIT
